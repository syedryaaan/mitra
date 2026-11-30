import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/index.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { extractWithConfiguredAI, sanitizeAIExtraction } from '../src/services/aiService.js';

test('sanitizeAIExtraction rejects negative amounts and coerces valid units only', () => {
  const cleaned = sanitizeAIExtraction({
    cropName: 'Wheat',
    quantity: 20,
    unit: 'InvalidUnit',
    pricePerUnit: -500,
    transportCharge: 500,
    mandiFee: -10,
    paymentStatus: 'Unknown',
  });

  assert.equal(cleaned.cropName, 'Wheat');
  assert.equal(cleaned.quantity, 20);
  assert.equal(cleaned.unit, null);
  assert.equal(cleaned.pricePerUnit, null);
  assert.equal(cleaned.transportCharge, 500);
  assert.equal(cleaned.mandiFee, null);
  assert.equal(cleaned.paymentStatus, null);
});

test('extractWithConfiguredAI retries transient 503 and recovers cleanly', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  let calls = 0;

  const mockFetch = async () => {
    calls += 1;
    if (calls === 1) {
      return { ok: false, status: 503, json: async () => ({}) };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [{ text: JSON.stringify({ cropName: 'Onion', quantity: 10, unit: 'Quintal', pricePerUnit: 1800 }) }],
            },
          },
        ],
      }),
    };
  };

  try {
    const res = await extractWithConfiguredAI({
      transcript: '10 quintal pyaz 1800 bhav',
      language: 'hi',
      fetchImpl: mockFetch,
    });
    assert.equal(res.mode, 'gemini-ai');
    assert.equal(res.extracted.cropName, 'Onion');
    assert.equal(calls, 2);
  } finally {
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
  }
});

test('extractWithConfiguredAI falls back gracefully on repeated rate limit or invalid JSON', async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevOpenAi = process.env.OPENAI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  delete process.env.OPENAI_API_KEY;

  const mockFetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text: 'NOT_VALID_JSON{{{' }] } }],
    }),
  });

  try {
    const res = await extractWithConfiguredAI({
      transcript: '20 quintal wheat',
      language: 'en',
      fetchImpl: mockFetch,
    });
    assert.equal(res.mode, 'rule-fallback');
    assert.equal(res.extracted, null);
  } finally {
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
    if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi;
  }
});

test('Express API validates transactions, protects idempotency, handles malformed queries, and deletes safely', async () => {
  process.env.NODE_ENV = 'test';
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  let createdId = null;

  try {
    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 200);
    const healthBody = await health.json();
    assert.equal(healthBody.status, 'ok');

    // Invalid JSON -> 400 JSON response (no HTML stack trace)
    const badJson = await fetch(`${baseUrl}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid_json',
    });
    assert.equal(badJson.status, 400);

    // Invalid calculation payload -> 400
    const badTx = await fetch(`${baseUrl}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        cropName: 'Wheat',
        quantity: 10,
        pricePerUnit: 2000,
        amountReceived: 25000,
      }),
    });
    assert.equal(badTx.status, 400);

    // Idempotent creation of Phase 4 transaction (Wheat 20q @ 2200, deductions 700, received 30000)
    const reqId = `test-req-${Date.now()}`;
    const payload = {
      farmerId: 'test-suite-farmer',
      cropName: 'Wheat',
      quantity: 20,
      unit: 'Quintal',
      pricePerUnit: 2200,
      deductions: [
        { type: 'transport', label: 'Transport Charges', amount: 500 },
        { type: 'mandiFee', label: 'Mandi Fee', amount: 200 },
      ],
      amountReceived: 30000,
      clientRequestId: reqId,
    };

    const create1 = await fetch(`${baseUrl}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    assert.equal(create1.status, 201);
    const body1 = await create1.json();
    createdId = body1.transaction.id;
    assert.equal(body1.transaction.grossAmount, 44000);
    assert.equal(body1.transaction.totalDeductions, 700);
    assert.equal(body1.transaction.netAmount, 43300);
    assert.equal(body1.transaction.amountReceived, 30000);
    assert.equal(body1.transaction.outstandingAmount, 13300);
    assert.equal(body1.transaction.paymentStatus, 'Partially Paid');

    // Retrying same clientRequestId must return exact same ID (no duplicate record)
    const create2 = await fetch(`${baseUrl}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const body2 = await create2.json();
    assert.equal(body2.transaction.id, createdId);

    // Regex special chars in cropName must not crash server (200 OK)
    const regexSafe = await fetch(
      `${baseUrl}/api/transactions?farmerId=test-suite-farmer&cropName=${encodeURIComponent('[broken(')}`
    );
    assert.equal(regexSafe.status, 200);

    // Analytics reflects created transaction
    const analytics = await fetch(`${baseUrl}/api/analytics?farmerId=test-suite-farmer`);
    assert.equal(analytics.status, 200);
    const analyticsBody = await analytics.json();
    assert.equal(analyticsBody.summary.netEarnings, 43300);
    assert.equal(analyticsBody.summary.pendingPayments, 13300);

    // Update transaction to Fully Paid
    const updateRes = await fetch(`${baseUrl}/api/transactions/${createdId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paymentStatus: 'Fully Paid' }),
    });
    assert.equal(updateRes.status, 200);
    const updateBody = await updateRes.json();
    assert.equal(updateBody.transaction.outstandingAmount, 0);
    assert.equal(updateBody.transaction.paymentStatus, 'Fully Paid');

    // Unknown API path returns JSON 404
    const notFound = await fetch(`${baseUrl}/api/nonexistent-endpoint`);
    assert.equal(notFound.status, 404);

    // GET / must return JSON (not an HTML "Cannot GET /" Express default)
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    const rootBody = await rootRes.json();
    assert.equal(rootBody.service, 'MandiMitra API');
    assert.equal(rootBody.status, 'ok');
    assert.ok(rootBody.health, 'root JSON must include health path');

    // Production CORS & Cross-Origin-Resource-Policy check (Vercel -> Render)
    // Test with the generic *.vercel.app wildcard pattern
    const vercelCors = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://mandimitra-demo.vercel.app' },
    });
    assert.equal(vercelCors.status, 200);
    assert.equal(
      vercelCors.headers.get('access-control-allow-origin'),
      'https://mandimitra-demo.vercel.app'
    );
    assert.equal(vercelCors.headers.get('cross-origin-resource-policy'), 'cross-origin');

    // Test with hyphenated Vercel project URL (the actual deployed URL mitra-weld.vercel.app)
    const hyphenCors = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://mitra-weld.vercel.app' },
    });
    assert.equal(hyphenCors.status, 200);
    assert.equal(
      hyphenCors.headers.get('access-control-allow-origin'),
      'https://mitra-weld.vercel.app',
      'CORS must allow hyphenated Vercel subdomains like mitra-weld.vercel.app'
    );

    const blockedCors = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://evil-untrusted.example.com' },
    });
    assert.equal(blockedCors.headers.get('access-control-allow-origin'), null);
  } finally {
    if (createdId) {
      await fetch(`${baseUrl}/api/transactions/${createdId}`, { method: 'DELETE' });
    }
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Production mode refuses silent local JSON fallback when MONGODB_URI is missing while keeping casual AI chat available', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevUri = process.env.MONGODB_URI;
  process.env.NODE_ENV = 'production';
  delete process.env.MONGODB_URI;

  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    await connectDatabase();

    const health = await fetch(`${baseUrl}/api/health`);
    assert.equal(health.status, 503);
    const healthJson = await health.json();
    assert.equal(healthJson.database, 'mongodb-not-configured');
    assert.equal(healthJson.dbHealthy, false);

    // Transactions must refuse ephemeral JSON persistence with 503
    const writeRes = await fetch(`${baseUrl}/api/transactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cropName: 'Wheat', quantity: 10, pricePerUnit: 2200 }),
    });
    assert.equal(writeRes.status, 503);

    // Casual assistant chat still responds cleanly even when DB is down
    const chatRes = await fetch(`${baseUrl}/api/voice/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ utterance: 'Tell me a joke', language: 'en' }),
    });
    assert.equal(chatRes.status, 200);

    // Financial assistant query honestly returns 503 instead of fake zeros
    const finRes = await fetch(`${baseUrl}/api/voice/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ utterance: 'What is my total earning?', language: 'en' }),
    });
    assert.equal(finRes.status, 503);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevUri !== undefined) process.env.MONGODB_URI = prevUri;
    await disconnectDatabase();
    await new Promise((resolve) => server.close(resolve));
  }
});
