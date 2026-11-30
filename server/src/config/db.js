import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Transaction } from '../models/Transaction.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../../data');
const DATA_FILE = path.join(DATA_DIR, 'transactions.json');

let mongoConfigured = false;
let mongoRequiredMissing = false;
let listenersAttached = false;
let lastDbError = null;

export class DatabaseUnavailableError extends Error {
  constructor(message = 'Database connection is currently unavailable. Please retry shortly.') {
    super(message);
    this.name = 'DatabaseUnavailableError';
    this.statusCode = 503;
  }
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on('connected', () => {
    lastDbError = null;
    console.log('✅ MongoDB connection established.');
  });

  mongoose.connection.on('reconnected', () => {
    lastDbError = null;
    console.log('🔄 MongoDB reconnected.');
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('⚠️  MongoDB disconnected.');
  });

  mongoose.connection.on('error', (err) => {
    lastDbError = err?.message || 'MongoDB connection error';
    console.error('❌ MongoDB connection error:', lastDbError);
  });
}

export async function connectDatabase() {
  const mongoUri = process.env.MONGODB_URI;
  const isProd = process.env.NODE_ENV === 'production';
  if (!mongoUri) {
    mongoConfigured = false;
    if (isProd) {
      mongoRequiredMissing = true;
      lastDbError = 'MONGODB_URI is not configured in production environment.';
      console.error('❌ MONGODB_URI is missing in production. Persistent storage is disabled.');
      return { mode: 'mongodb-not-configured', connected: false, error: lastDbError };
    }
    mongoRequiredMissing = false;
    console.log('ℹ️  MONGODB_URI not set. Using local JSON file persistence (development only).');
    await ensureLocalStore();
    return { mode: 'file', connected: true };
  }

  mongoRequiredMissing = false;
  mongoConfigured = true;
  attachConnectionListeners();

  try {
    await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 8000,
    });
    lastDbError = null;
    return { mode: 'mongodb', connected: true };
  } catch (err) {
    lastDbError = err.message;
    console.error(`❌ MongoDB connection failed: ${err.message}`);
    return { mode: 'mongodb-disconnected', connected: false, error: err.message };
  }
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}

export function isMongoConnected() {
  return mongoConfigured && mongoose.connection.readyState === 1;
}

export function isMongoConfigured() {
  return mongoConfigured;
}

export function getDatabaseStatus() {
  if (mongoRequiredMissing) {
    return {
      mode: 'mongodb-not-configured',
      healthy: false,
      readyState: 0,
      error: 'MONGODB_URI is not configured for production persistence.',
    };
  }
  if (!mongoConfigured) {
    return {
      mode: 'local-json-fallback',
      healthy: true,
      readyState: 0,
    };
  }
  const connected = mongoose.connection.readyState === 1;
  return {
    mode: connected ? 'mongodb' : 'mongodb-disconnected',
    healthy: connected,
    readyState: mongoose.connection.readyState,
    ...(lastDbError && !connected ? { error: 'MongoDB temporarily unavailable' } : {}),
  };
}

function assertStorageAvailable() {
  if (mongoRequiredMissing) {
    throw new DatabaseUnavailableError(
      'Production database (MONGODB_URI) is not configured. Your record was not saved.'
    );
  }
  if (mongoConfigured && mongoose.connection.readyState !== 1) {
    throw new DatabaseUnavailableError(
      'Database is temporarily unavailable. Your record was not saved—please retry.'
    );
  }
}

async function ensureLocalStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, JSON.stringify([], null, 2), 'utf8');
  }
}

async function readLocalTransactions() {
  await ensureLocalStore();
  const raw = await fs.readFile(DATA_FILE, 'utf8');
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeLocalTransactions(items) {
  await ensureLocalStore();
  const tmpFile = `${DATA_FILE}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(items, null, 2), 'utf8');
  await fs.rename(tmpFile, DATA_FILE);
}

function normalizeDoc(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  obj.id = obj._id ? String(obj._id) : String(obj.id);
  obj._id = obj.id;
  return obj;
}

export const transactionRepo = {
  async list(filters = {}) {
    assertStorageAvailable();

    const parsedLimit = Number(filters.limit);
    const parsedPage = Number(filters.page);
    const usePagination = Number.isInteger(parsedLimit) && parsedLimit > 0;
    const limit = usePagination ? Math.min(200, parsedLimit) : 0;
    const page = usePagination && Number.isInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
    const skip = usePagination ? (page - 1) * limit : 0;

    if (isMongoConnected()) {
      const query = {};
      if (filters.farmerId) query.farmerId = String(filters.farmerId).trim();
      if (filters.cropName) {
        query.cropName = new RegExp(escapeRegExp(filters.cropName), 'i');
      }
      if (filters.paymentStatus) query.paymentStatus = String(filters.paymentStatus);
      if (filters.fromDate || filters.toDate) {
        query.transactionDate = {};
        if (filters.fromDate) query.transactionDate.$gte = new Date(filters.fromDate);
        if (filters.toDate) query.transactionDate.$lte = new Date(filters.toDate);
      }
      if (filters.search) {
        const regex = new RegExp(escapeRegExp(filters.search), 'i');
        query.$or = [{ cropName: regex }, { mandiName: regex }];
      }
      const sortDir = filters.sort === 'oldest' ? 1 : -1;
      const cursor = Transaction.find(query).sort({ transactionDate: sortDir, createdAt: sortDir });
      if (usePagination) {
        cursor.skip(skip).limit(limit);
      }
      const docs = await cursor;
      return docs.map(normalizeDoc);
    }

    let items = await readLocalTransactions();
    if (filters.farmerId) {
      items = items.filter((t) => t.farmerId === filters.farmerId);
    }
    if (filters.cropName) {
      const needle = String(filters.cropName).toLowerCase();
      items = items.filter((t) => (t.cropName || '').toLowerCase().includes(needle));
    }
    if (filters.paymentStatus) {
      items = items.filter((t) => t.paymentStatus === filters.paymentStatus);
    }
    if (filters.fromDate) {
      const from = new Date(filters.fromDate).getTime();
      items = items.filter((t) => new Date(t.transactionDate).getTime() >= from);
    }
    if (filters.toDate) {
      const to = new Date(filters.toDate).getTime();
      items = items.filter((t) => new Date(t.transactionDate).getTime() <= to);
    }
    if (filters.search) {
      const q = String(filters.search).toLowerCase();
      items = items.filter(
        (t) =>
          (t.cropName || '').toLowerCase().includes(q) ||
          (t.mandiName && t.mandiName.toLowerCase().includes(q)) ||
          (t.id && String(t.id).toLowerCase().includes(q))
      );
    }

    items.sort((a, b) => {
      const diff = new Date(a.transactionDate).getTime() - new Date(b.transactionDate).getTime();
      return filters.sort === 'oldest' ? diff : -diff;
    });

    if (usePagination) {
      items = items.slice(skip, skip + limit);
    }

    return items.map(normalizeDoc);
  },

  async findById(id, farmerId) {
    assertStorageAvailable();

    if (isMongoConnected()) {
      if (!mongoose.isValidObjectId(id)) return null;
      const query = farmerId ? { _id: id, farmerId: String(farmerId).trim() } : { _id: id };
      const doc = await Transaction.findOne(query);
      return normalizeDoc(doc);
    }
    const items = await readLocalTransactions();
    const found = items.find(
      (t) => (t.id === id || t._id === id) && (!farmerId || t.farmerId === farmerId)
    );
    return normalizeDoc(found);
  },

  async create(data) {
    assertStorageAvailable();

    if (isMongoConnected()) {
      if (data.clientRequestId) {
        const existing = await Transaction.findOne({
          farmerId: data.farmerId,
          clientRequestId: data.clientRequestId,
        });
        if (existing) {
          return normalizeDoc(existing);
        }
      }
      try {
        const doc = await Transaction.create(data);
        return normalizeDoc(doc);
      } catch (err) {
        // Handle concurrent race on unique (farmerId, clientRequestId)
        if (err?.code === 11000 && data.clientRequestId) {
          const existing = await Transaction.findOne({
            farmerId: data.farmerId,
            clientRequestId: data.clientRequestId,
          });
          if (existing) return normalizeDoc(existing);
        }
        throw err;
      }
    }

    const items = await readLocalTransactions();
    if (data.clientRequestId) {
      const existing = items.find(
        (t) => t.farmerId === data.farmerId && t.clientRequestId === data.clientRequestId
      );
      if (existing) return normalizeDoc(existing);
    }

    const now = new Date().toISOString();
    const id = `MM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const created = {
      ...data,
      _id: id,
      id,
      createdAt: now,
      updatedAt: now,
    };
    items.unshift(created);
    await writeLocalTransactions(items);
    return normalizeDoc(created);
  },

  async update(id, data, farmerId) {
    assertStorageAvailable();

    if (isMongoConnected()) {
      if (!mongoose.isValidObjectId(id)) return null;
      const query = farmerId ? { _id: id, farmerId: String(farmerId).trim() } : { _id: id };
      const doc = await Transaction.findOneAndUpdate(query, data, {
        new: true,
        runValidators: true,
      });
      return normalizeDoc(doc);
    }
    const items = await readLocalTransactions();
    const idx = items.findIndex(
      (t) => (t.id === id || t._id === id) && (!farmerId || t.farmerId === farmerId)
    );
    if (idx === -1) return null;
    const updated = {
      ...items[idx],
      ...data,
      _id: items[idx]._id || id,
      id: items[idx].id || id,
      updatedAt: new Date().toISOString(),
    };
    items[idx] = updated;
    await writeLocalTransactions(items);
    return normalizeDoc(updated);
  },

  async remove(id, farmerId) {
    assertStorageAvailable();

    if (isMongoConnected()) {
      if (!mongoose.isValidObjectId(id)) return null;
      const query = farmerId ? { _id: id, farmerId: String(farmerId).trim() } : { _id: id };
      const doc = await Transaction.findOneAndDelete(query);
      return normalizeDoc(doc);
    }
    const items = await readLocalTransactions();
    const idx = items.findIndex(
      (t) => (t.id === id || t._id === id) && (!farmerId || t.farmerId === farmerId)
    );
    if (idx === -1) return null;
    const [removed] = items.splice(idx, 1);
    await writeLocalTransactions(items);
    return normalizeDoc(removed);
  },
};
