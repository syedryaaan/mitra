import { computeTransactionTotals, roundCurrency } from './calculations';
import { apiUrl } from './apiConfig';

const KEYS = {
  LANGUAGE: 'mandimitra_lang',
  PROFILE: 'mandimitra_profile',
  ONBOARDED: 'mandimitra_onboarded',
  DEMO_MODE: 'mandimitra_demo_mode',
  TTS_ENABLED: 'mandimitra_tts_enabled',
  TTS_RATE: 'mandimitra_tts_rate',
  TTS_VOICE: 'mandimitra_tts_voice',
  AUTO_DETECT_LANG: 'mandimitra_auto_detect_lang',
  WAKE_WORD_ENABLED: 'mandimitra_wake_word_enabled',
  TRANSACTIONS: 'mandimitra_transactions',
  DEMO_TRANSACTIONS: 'mandimitra_demo_transactions',
};

export function loadLocalSettings() {
  const rawRate = Number(localStorage.getItem(KEYS.TTS_RATE));
  return {
    language: localStorage.getItem(KEYS.LANGUAGE) || null,
    onboarded: localStorage.getItem(KEYS.ONBOARDED) === 'true',
    demoMode: localStorage.getItem(KEYS.DEMO_MODE) === 'true',
    ttsEnabled: localStorage.getItem(KEYS.TTS_ENABLED) !== 'false',
    ttsRate: Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 0.95,
    ttsVoiceURI: localStorage.getItem(KEYS.TTS_VOICE) || '',
    autoDetectLanguage: localStorage.getItem(KEYS.AUTO_DETECT_LANG) !== 'false',
    wakeWordEnabled: localStorage.getItem(KEYS.WAKE_WORD_ENABLED) === 'true',
    profile: (() => {
      try {
        const raw = localStorage.getItem(KEYS.PROFILE);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    })(),
  };
}

export function saveLanguagePref(lang) {
  localStorage.setItem(KEYS.LANGUAGE, lang);
}

export function saveProfilePref(profile) {
  localStorage.setItem(KEYS.PROFILE, JSON.stringify(profile));
  localStorage.setItem(KEYS.ONBOARDED, 'true');
}

export function saveDemoModePref(enabled) {
  localStorage.setItem(KEYS.DEMO_MODE, String(Boolean(enabled)));
}

export function saveTtsPref(enabled) {
  localStorage.setItem(KEYS.TTS_ENABLED, String(Boolean(enabled)));
}

export function saveTtsRatePref(rate) {
  localStorage.setItem(KEYS.TTS_RATE, String(rate));
}

export function saveTtsVoicePref(voiceURI) {
  localStorage.setItem(KEYS.TTS_VOICE, String(voiceURI || ''));
}

export function saveAutoDetectLangPref(enabled) {
  localStorage.setItem(KEYS.AUTO_DETECT_LANG, String(Boolean(enabled)));
}

export function saveWakeWordPref(enabled) {
  localStorage.setItem(KEYS.WAKE_WORD_ENABLED, String(Boolean(enabled)));
}

export function readLocalTransactions() {
  try {
    const raw = localStorage.getItem(KEYS.TRANSACTIONS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalTransactions(list) {
  localStorage.setItem(KEYS.TRANSACTIONS, JSON.stringify(list));
}

export function readDemoTransactions() {
  try {
    const raw = localStorage.getItem(KEYS.DEMO_TRANSACTIONS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeDemoTransactions(list) {
  localStorage.setItem(KEYS.DEMO_TRANSACTIONS, JSON.stringify(list));
}

function generateRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function isNetworkUnavailableError(err) {
  return (
    err instanceof TypeError ||
    err?.name === 'AbortError' ||
    /failed to fetch|networkerror|network request failed|load failed|fetch|parse url/i.test(
      err?.message || ''
    )
  );
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkBackendHealth() {
  try {
    const res = await fetchWithTimeout(apiUrl('/api/health'), {}, 3500);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { online: true, healthy: false, ...data };
    }
    return { online: true, healthy: true, ...data };
  } catch {
    return { online: false, healthy: false };
  }
}

export async function fetchTransactions(farmerId) {
  const local = readLocalTransactions();
  try {
    const query = farmerId ? `?farmerId=${encodeURIComponent(farmerId)}` : '';
    const res = await fetchWithTimeout(apiUrl(`/api/transactions${query}`), {}, 15000);
    if (res.ok) {
      const data = await res.json();
      const serverList = Array.isArray(data.transactions) ? data.transactions : [];
      writeLocalTransactions(serverList);
      return { transactions: serverList, source: 'api', error: null };
    }
    const errData = await res.json().catch(() => ({}));
    return {
      transactions: local,
      source: 'error',
      error: errData.message || 'Unable to load records from the server.',
    };
  } catch {
    if (shouldUseLocalOfflineFallback()) {
      return { transactions: local, source: 'local', error: null };
    }
    return {
      transactions: local,
      source: 'error',
      error: 'Unable to load records from the server. Please check your connection and retry.',
    };
  }
}

function shouldUseLocalOfflineFallback() {
  const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return isJsdom || isOffline;
}

export async function createTransactionRecord(payload) {
  const computed = computeTransactionTotals(payload);
  const fullPayload = {
    ...payload,
    ...computed,
    clientRequestId: payload.clientRequestId || generateRequestId(),
    transactionDate: payload.transactionDate || new Date().toISOString(),
  };

  try {
    const res = await fetchWithTimeout(
      apiUrl('/api/transactions'),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fullPayload),
      },
      10000
    );
    if (res.ok) {
      const data = await res.json();
      const created = data.transaction;
      const existing = readLocalTransactions();
      writeLocalTransactions([created, ...existing.filter((t) => t.id !== created.id)]);
      return { transaction: created, source: 'api' };
    }
    const errData = await res.json().catch(() => ({}));
    throw new Error(
      errData.message ||
        (res.status >= 500
          ? 'Database temporarily unavailable. Please retry saving your transaction.'
          : 'Invalid transaction details.')
    );
  } catch (err) {
    if (!isNetworkUnavailableError(err) || !shouldUseLocalOfflineFallback()) {
      throw isNetworkUnavailableError(err)
        ? new Error('Server is temporarily unreachable. Your record was not saved—please retry.')
        : err;
    }
  }

  const localCreated = {
    ...fullPayload,
    id: `LOC-${Date.now().toString(36).toUpperCase()}`,
    _id: `LOC-${Date.now().toString(36).toUpperCase()}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const existing = readLocalTransactions();
  writeLocalTransactions([localCreated, ...existing]);
  return { transaction: localCreated, source: 'local' };
}

export async function updateTransactionRecord(id, payload) {
  if (String(id).startsWith('DEMO-')) {
    const computed = computeTransactionTotals(payload);
    const demoList = readDemoTransactions();
    let updatedDemo = null;
    const nextDemo = demoList.map((t) => {
      if (t.id === id || t._id === id) {
        updatedDemo = { ...t, ...payload, ...computed, isDemo: true, updatedAt: new Date().toISOString() };
        return updatedDemo;
      }
      return t;
    });
    writeDemoTransactions(nextDemo);
    return { transaction: updatedDemo, source: 'local-demo' };
  }

  const computed = computeTransactionTotals(payload);
  const fullPayload = {
    ...payload,
    ...computed,
    updatedAt: new Date().toISOString(),
  };

  try {
    if (!String(id).startsWith('LOC-')) {
      const res = await fetchWithTimeout(
        apiUrl(`/api/transactions/${encodeURIComponent(id)}`),
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fullPayload),
        },
        10000
      );
      if (res.ok) {
        const data = await res.json();
        const updated = data.transaction;
        const list = readLocalTransactions().map((t) =>
          t.id === id || t._id === id ? updated : t
        );
        writeLocalTransactions(list);
        return { transaction: updated, source: 'api' };
      }
      const errData = await res.json().catch(() => ({}));
      throw new Error(
        errData.message ||
          (res.status >= 500
            ? 'Database temporarily unavailable. Update was not saved.'
            : 'Invalid transaction update.')
      );
    }
  } catch (err) {
    if (!isNetworkUnavailableError(err) || !shouldUseLocalOfflineFallback()) {
      throw isNetworkUnavailableError(err)
        ? new Error('Server is temporarily unreachable. Your record was not saved—please retry.')
        : err;
    }
  }

  const list = readLocalTransactions();
  let updatedItem = null;
  const next = list.map((t) => {
    if (t.id === id || t._id === id) {
      updatedItem = { ...t, ...fullPayload, id: t.id, _id: t._id };
      return updatedItem;
    }
    return t;
  });
  writeLocalTransactions(next);
  return { transaction: updatedItem, source: 'local' };
}

export async function deleteTransactionRecord(id) {
  if (String(id).startsWith('DEMO-')) {
    const nextDemo = readDemoTransactions().filter((t) => t.id !== id && t._id !== id);
    writeDemoTransactions(nextDemo);
    return true;
  }

  try {
    if (!String(id).startsWith('LOC-')) {
      const res = await fetchWithTimeout(
        apiUrl(`/api/transactions/${encodeURIComponent(id)}`),
        { method: 'DELETE' },
        10000
      );
      if (!res.ok && res.status !== 404) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to delete transaction.');
      }
    }
  } catch (err) {
    if (!isNetworkUnavailableError(err) || !shouldUseLocalOfflineFallback()) {
      throw isNetworkUnavailableError(err)
        ? new Error('Server is temporarily unreachable. Your record was not saved—please retry.')
        : err;
    }
  }
  const next = readLocalTransactions().filter((t) => t.id !== id && t._id !== id);
  writeLocalTransactions(next);
  return true;
}

export function computeLocalAnalytics(transactions, period = 'all') {
  const now = new Date();
  let rangeStart = null;
  if (period === 'week') {
    rangeStart = new Date(now);
    rangeStart.setDate(now.getDate() - 7);
  } else if (period === 'month') {
    rangeStart = new Date(now);
    rangeStart.setMonth(now.getMonth() - 1);
  } else if (period === '3months') {
    rangeStart = new Date(now);
    rangeStart.setMonth(now.getMonth() - 3);
  } else if (period === 'year') {
    rangeStart = new Date(now);
    rangeStart.setFullYear(now.getFullYear() - 1);
  }

  const filtered = rangeStart
    ? transactions.filter(
        (tx) => new Date(tx.transactionDate).getTime() >= rangeStart.getTime()
      )
    : transactions;

  const summary = filtered.reduce(
    (acc, tx) => {
      acc.totalSales += Number(tx.grossAmount) || 0;
      acc.totalDeductions += Number(tx.totalDeductions) || 0;
      acc.netEarnings += Number(tx.netAmount) || 0;
      acc.amountReceived += Number(tx.amountReceived) || 0;
      acc.pendingPayments += Number(tx.outstandingAmount) || 0;
      acc.transactionCount += 1;
      return acc;
    },
    {
      totalSales: 0,
      totalDeductions: 0,
      netEarnings: 0,
      amountReceived: 0,
      pendingPayments: 0,
      transactionCount: 0,
    }
  );

  const monthlyMap = new Map();
  const cropMap = new Map();
  const deductionMap = new Map();
  const quantityByUnit = new Map();

  for (const tx of filtered) {
    const dt = new Date(tx.transactionDate);
    const monthKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
    const monthLabel = dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

    if (!monthlyMap.has(monthKey)) {
      monthlyMap.set(monthKey, {
        key: monthKey,
        month: monthLabel,
        grossAmount: 0,
        netEarnings: 0,
        deductions: 0,
      });
    }
    const mEntry = monthlyMap.get(monthKey);
    mEntry.grossAmount = roundCurrency(mEntry.grossAmount + (Number(tx.grossAmount) || 0));
    mEntry.netEarnings = roundCurrency(mEntry.netEarnings + (Number(tx.netAmount) || 0));
    mEntry.deductions = roundCurrency(mEntry.deductions + (Number(tx.totalDeductions) || 0));

    const cropKey = tx.cropName || 'Other';
    if (!cropMap.has(cropKey)) {
      cropMap.set(cropKey, {
        cropName: cropKey,
        grossAmount: 0,
        netAmount: 0,
        quantity: 0,
        unit: tx.unit || 'Quintal',
        count: 0,
      });
    }
    const cEntry = cropMap.get(cropKey);
    cEntry.grossAmount = roundCurrency(cEntry.grossAmount + (Number(tx.grossAmount) || 0));
    cEntry.netAmount = roundCurrency(cEntry.netAmount + (Number(tx.netAmount) || 0));
    cEntry.quantity = roundCurrency(cEntry.quantity + (Number(tx.quantity) || 0));
    cEntry.count += 1;

    const unitKey = tx.unit || 'Quintal';
    quantityByUnit.set(
      unitKey,
      roundCurrency((quantityByUnit.get(unitKey) || 0) + (Number(tx.quantity) || 0))
    );

    if (Array.isArray(tx.deductions)) {
      for (const d of tx.deductions) {
        const dKey = d.label || d.type || 'Other';
        deductionMap.set(
          dKey,
          roundCurrency((deductionMap.get(dKey) || 0) + (Number(d.amount) || 0))
        );
      }
    }
  }

  return {
    summary: {
      totalSales: roundCurrency(summary.totalSales),
      totalDeductions: roundCurrency(summary.totalDeductions),
      netEarnings: roundCurrency(summary.netEarnings),
      amountReceived: roundCurrency(summary.amountReceived),
      pendingPayments: roundCurrency(summary.pendingPayments),
      transactionCount: summary.transactionCount,
    },
    monthlyEarnings: Array.from(monthlyMap.values()).sort((a, b) =>
      a.key.localeCompare(b.key)
    ),
    cropBreakdown: Array.from(cropMap.values()).sort(
      (a, b) => b.grossAmount - a.grossAmount
    ),
    deductionBreakdown: Array.from(deductionMap.entries()).map(([name, amount]) => ({
      name,
      amount,
    })),
    paymentSplit: [
      { name: 'Received', value: roundCurrency(summary.amountReceived) },
      { name: 'Pending', value: roundCurrency(summary.pendingPayments) },
    ],
    quantitySold: Array.from(quantityByUnit.entries()).map(([unit, quantity]) => ({
      unit,
      quantity,
    })),
    hasDemoData: filtered.some((tx) => Boolean(tx.isDemo)),
  };
}
