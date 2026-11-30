import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  connectDatabase,
  disconnectDatabase,
  getDatabaseStatus,
} from './config/db.js';
import transactionsRouter from './routes/transactions.js';
import analyticsRouter from './routes/analytics.js';
import voiceRouter from './routes/voice.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Lightweight in-memory sliding-window rate limiter without external dependencies.
 */
function createRateLimiter({ windowMs, max, skip = () => false }) {
  const hits = new Map();
  const cleanupInterval = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of hits.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) hits.delete(key);
      else hits.set(key, fresh);
    }
  }, Math.max(windowMs, 30000));
  cleanupInterval.unref?.();

  return (req, res, next) => {
    if (skip(req)) return next();
    const key = `${req.ip || 'unknown'}:${req.baseUrl}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = (hits.get(key) || []).filter((t) => t > cutoff);
    if (timestamps.length >= max) {
      return res.status(429).json({
        success: false,
        message: 'Too many requests. Please wait a moment before trying again.',
      });
    }
    timestamps.push(now);
    hits.set(key, timestamps);
    return next();
  };
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');

  // Security headers (allow cross-origin audio/API consumption from Vercel frontend)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  });

  // Scoped CORS policy supporting local Vite, Render, and Vercel deployments
  const rawAllowedOrigins = process.env.ALLOWED_ORIGINS;
  const allowedOrigins = (
    rawAllowedOrigins ||
    'http://localhost:5173,http://127.0.0.1:5173,https://mitra-weld.vercel.app,https://*.vercel.app'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const isOriginAllowed = (origin) => {
    if (!origin) return true;
    if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) return true;
    for (const pattern of allowedOrigins) {
      if (pattern.includes('*')) {
        const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+');
        if (new RegExp(`^${escaped}$`, 'i').test(origin)) {
          return true;
        }
      }
    }
    return false;
  };

  app.use(
    cors({
      origin(origin, callback) {
        return callback(null, isOriginAllowed(origin));
      },
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
    })
  );

  app.use('/api/voice/transcribe', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '512kb' }));

  // Request timeout guard (sized for Render + AI turnaround)
  app.use((req, res, next) => {
    res.setTimeout(22000, () => {
      if (!res.headersSent) {
        res.status(504).json({
          success: false,
          message: 'Request timed out. Please try again.',
        });
      }
    });
    next();
  });

  const isTestEnv = process.env.NODE_ENV === 'test';
  const voiceLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 60,
    skip: () => isTestEnv,
  });
  const txLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 150,
    skip: () => isTestEnv,
  });

  app.get('/api/health', (_req, res) => {
    const dbStatus = getDatabaseStatus();
    return res.status(dbStatus.healthy ? 200 : 503).json({
      status: dbStatus.healthy ? 'ok' : 'degraded',
      service: 'MandiMitra API',
      database: dbStatus.mode,
      dbHealthy: dbStatus.healthy,
      aiConfigured: Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY),
      ttsConfigured: process.platform === 'darwin' || Boolean(process.env.GEMINI_API_KEY),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/transactions', txLimiter, transactionsRouter);
  app.use('/api/analytics', analyticsRouter);
  app.use('/api/voice', voiceLimiter, voiceRouter);

  // Explicit JSON 404 for unknown API paths
  app.use('/api', (_req, res) => {
    return res.status(404).json({
      success: false,
      message: 'API endpoint not found.',
    });
  });

  // Root route: returns a JSON service card so `GET /` on Render is never an HTML 404.
  app.get('/', (_req, res) => {
    return res.json({
      service: 'MandiMitra API',
      status: 'ok',
      docs: 'https://github.com/syedryaaan/mandimitra#api',
      health: '/api/health',
      version: '1.0.0',
    });
  });

  // Serve built client in production if dist exists
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // Centralized error handling middleware (never exposes stack traces)
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({
        success: false,
        message: 'Invalid JSON request body.',
      });
    }
    if (err?.name === 'ValidationError' || err?.name === 'CastError') {
      return res.status(400).json({
        success: false,
        message: 'Invalid data provided.',
      });
    }

    const status = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
    const safeMessage =
      status < 500 || status === 503
        ? err.message || 'Service unavailable.'
        : 'An internal server error occurred.';

    if (status >= 500) {
      console.error(`[API ${status}]`, err?.message || err);
    }

    return res.status(status).json({
      success: false,
      message: safeMessage,
    });
  });

  return app;
}

const isEntrypoint =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const PORT = process.env.PORT || 5001;
  const app = createApp();
  let server = null;

  const shutdown = async (signal) => {
    console.log(`\n${signal} received. Closing MandiMitra server gracefully...`);
    try {
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
      await disconnectDatabase();
    } catch (err) {
      console.error('Error during shutdown:', err?.message);
    } finally {
      process.exit(0);
    }
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled Promise Rejection:', reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('Uncaught Exception:', err);
  });

  connectDatabase().then((dbInfo) => {
    const HOST = process.env.HOST || '0.0.0.0';
    server = app.listen(PORT, HOST, () => {
      console.log(`🌾 MandiMitra server running at http://${HOST}:${PORT} (${dbInfo.mode})`);
    });
  });
}
