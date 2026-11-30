import { getLanguageInfo, VALID_LANGUAGE_CODES } from '../utils/languages.js';

/**
 * Centralized Server-Side AI Extraction & Validation Layer.
 * - Never exposes API credentials to clients.
 * - Uses bounded timeouts and controlled exponential-backoff retries on 429/503/network errors.
 * - Strictly validates & sanitizes extracted JSON structures.
 * - Gracefully degrades to rule-based NLU on failure without crashing requests.
 */

const ALLOWED_UNITS = new Set(['Quintal', 'Kg', 'Ton', 'Bag']);
const ALLOWED_STATUSES = new Set(['Fully Paid', 'Partially Paid', 'Pending']);
const TRANSIENT_STATUS_CODES = new Set([408, 429, 500, 502, 503, 504]);

const MAX_TRANSCRIPT_CHARS = 800;
const REQUEST_TIMEOUT_MS = 6500;
const OVERALL_AI_BUDGET_MS = 9500;
const MAX_RETRIES = 1;

export function parseAIJson(rawText) {
  const cleaned = String(rawText || '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  if (!cleaned) return null;
  const parsed = JSON.parse(cleaned);
  return Array.isArray(parsed) ? parsed[0] || null : parsed;
}

export function sanitizeAIExtraction(rawObj) {
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return null;
  }

  const nonNegativeOrNull = (val) => {
    if (val === null || val === undefined || val === '') return null;
    const num = Number(val);
    return Number.isFinite(num) && num >= 0 && num <= 10000000 ? num : null;
  };

  const positiveOrNull = (val) => {
    const num = nonNegativeOrNull(val);
    return num !== null && num > 0 ? num : null;
  };

  const cropName =
    typeof rawObj.cropName === 'string' && rawObj.cropName.trim()
      ? rawObj.cropName.trim().slice(0, 50)
      : null;

  const unit =
    typeof rawObj.unit === 'string' && ALLOWED_UNITS.has(rawObj.unit.trim())
      ? rawObj.unit.trim()
      : null;

  const paymentStatus =
    typeof rawObj.paymentStatus === 'string' && ALLOWED_STATUSES.has(rawObj.paymentStatus.trim())
      ? rawObj.paymentStatus.trim()
      : null;

  const ambiguousNumbers = Array.isArray(rawObj.ambiguousNumbers)
    ? rawObj.ambiguousNumbers
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n > 0)
        .slice(0, 4)
    : null;

  return {
    cropName,
    quantity: positiveOrNull(rawObj.quantity),
    unit,
    pricePerUnit: positiveOrNull(rawObj.pricePerUnit),
    transportCharge: nonNegativeOrNull(rawObj.transportCharge),
    mandiFee: nonNegativeOrNull(rawObj.mandiFee),
    hammaliCharge: nonNegativeOrNull(rawObj.hammaliCharge),
    otherDeduction: nonNegativeOrNull(rawObj.otherDeduction),
    paymentStatus,
    amountReceived: nonNegativeOrNull(rawObj.amountReceived),
    ambiguousNumbers: ambiguousNumbers && ambiguousNumbers.length > 0 ? ambiguousNumbers : null,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(
  url,
  options,
  { retries = MAX_RETRIES, timeoutMs = REQUEST_TIMEOUT_MS, deadline = Date.now() + OVERALL_AI_BUDGET_MS, fetchImpl = fetch } = {}
) {
  let lastError = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 300) {
      throw new Error('AI budget exceeded');
    }
    const controller = new AbortController();
    const effectiveTimeout = Math.min(timeoutMs, remainingMs);
    const timer = setTimeout(() => controller.abort(), effectiveTimeout);
    try {
      const res = await fetchImpl(url, { ...options, signal: controller.signal });
      clearTimeout(timer);
      if (res.ok || !TRANSIENT_STATUS_CODES.has(res.status) || attempt === retries) {
        return res;
      }
      const delayMs = Math.min(300 * 2 ** attempt + Math.floor(Math.random() * 80), Math.max(0, deadline - Date.now() - 400));
      if (delayMs > 0) await sleep(delayMs);
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt === retries || deadline - Date.now() < 600) {
        throw err;
      }
      const delayMs = Math.min(300 * 2 ** attempt + Math.floor(Math.random() * 80), Math.max(0, deadline - Date.now() - 400));
      if (delayMs > 0) await sleep(delayMs);
    }
  }
  throw lastError || new Error('AI request failed.');
}

export async function extractWithConfiguredAI({
  transcript,
  language = 'en',
  step = 'assistant',
  fetchImpl = fetch,
}) {
  const geminiKey = process.env.GEMINI_API_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;
  if (!geminiKey && !openAiKey) {
    return { mode: 'rule-fallback', extracted: null, status: 'not-configured' };
  }

  const safeTranscript = String(transcript || '').trim().slice(0, MAX_TRANSCRIPT_CHARS);
  if (!safeTranscript) {
    return { mode: 'rule-fallback', extracted: null, status: 'empty-input' };
  }

  const systemPrompt = `You extract Indian mandi agricultural crop-sale details from farmer speech in Hindi, Telugu, English, or mixed Hinglish/Tenglish.
Current step: ${step}. Language: ${language}.
Return ONLY a single valid JSON object (not an array) with applicable keys from:
{
  "cropName": string|null (standard English crop name like "Wheat", "Rice", "Tomatoes", "Onion", "Potato", "Maize", "Cotton", "Soybean", "Mustard", "Chickpea", "Chilli", "Groundnut", "Sugarcane"),
  "quantity": number|null,
  "unit": "Quintal"|"Kg"|"Ton"|"Bag"|null,
  "pricePerUnit": number|null,
  "transportCharge": number|null,
  "mandiFee": number|null,
  "hammaliCharge": number|null,
  "otherDeduction": number|null,
  "paymentStatus": "Fully Paid"|"Partially Paid"|"Pending"|null,
  "amountReceived": number|null,
  "ambiguousNumbers": number[]|null
}
Never invent negative numbers or guess unmentioned amounts. If the sentence is a question about past earnings or not a crop sale, return all nulls.`;

  let failureReason = null;

  const deadline = Date.now() + OVERALL_AI_BUDGET_MS;

  if (geminiKey) {
    const models = [
      'gemini-3.5-flash-lite',
      'gemini-flash-lite-latest',
      'gemini-flash-latest',
      'gemini-3.1-flash-lite',
    ];
    for (const model of models) {
      if (deadline - Date.now() < 800) break;
      try {
        const response = await fetchWithRetry(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-goog-api-key': geminiKey,
            },
            body: JSON.stringify({
              contents: [
                {
                  role: 'user',
                  parts: [{ text: `${systemPrompt}\n\nFarmer speech: "${safeTranscript}"` }],
                },
              ],
              generationConfig: {
                temperature: 0.1,
                maxOutputTokens: 256,
                responseMimeType: 'application/json',
              },
            }),
          },
          { deadline, fetchImpl }
        );

        if (response.ok) {
          const payload = await response.json();
          const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
          const sanitized = sanitizeAIExtraction(parseAIJson(rawText));
          if (sanitized) {
            return { mode: 'gemini-ai', extracted: sanitized, model, status: 'ok' };
          }
        } else {
          failureReason = `http-${response.status}`;
        }
      } catch (err) {
        failureReason = err?.name === 'AbortError' ? 'timeout' : 'network-error';
      }
    }
  }

  if (openAiKey && deadline - Date.now() >= 800) {
    try {
      const response = await fetchWithRetry(
        'https://api.openai.com/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openAiKey}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            temperature: 0.1,
            max_tokens: 256,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: safeTranscript },
            ],
          }),
        },
        { deadline, fetchImpl }
      );

      if (response.ok) {
        const payload = await response.json();
        const rawText = payload?.choices?.[0]?.message?.content;
        const sanitized = sanitizeAIExtraction(parseAIJson(rawText));
        if (sanitized) {
          return { mode: 'openai-ai', extracted: sanitized, status: 'ok' };
        }
      } else {
        failureReason = `http-${response.status}`;
      }
    } catch (err) {
      failureReason = err?.name === 'AbortError' ? 'timeout' : 'network-error';
    }
  }

  return {
    mode: 'rule-fallback',
    extracted: null,
    status: failureReason || 'fallback',
  };
}

const VALID_INTENTS = new Set([
  'GENERAL_CONVERSATION',
  'GENERAL_KNOWLEDGE',
  'FARMING_QUERY',
  'FINANCIAL_QUERY',
  'CREATE_TRANSACTION',
  'UPDATE_TRANSACTION',
  'DELETE_TRANSACTION',
  'LANGUAGE_CHANGE',
  'REPEAT_RESPONSE',
  'STOP_SPEAKING',
  'HELP',
  'UNKNOWN',
]);

function formatBoundedHistory(conversationHistory = []) {
  if (!Array.isArray(conversationHistory)) return [];
  return conversationHistory
    .slice(-8)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string')
    .map((m) => ({
      role: m.role,
      text: m.text.trim().slice(0, 260),
    }));
}

/**
 * Siri-like Conversational AI & Intent Router using configured Gemini / OpenAI backend.
 * Handles everyday conversation, jokes, general knowledge, agronomy questions,
 * follow-ups across recent bounded history, and fallback intent disambiguation.
 */
export async function runSiriAssistantWithAI({
  utterance,
  language = 'en',
  conversationHistory = [],
  draftActive = false,
  fetchImpl = fetch,
}) {
  const geminiKey = process.env.GEMINI_API_KEY;
  const openAiKey = process.env.OPENAI_API_KEY;
  if (!geminiKey && !openAiKey) {
    return { ok: false, mode: 'rule-fallback', status: 'not-configured' };
  }

  const safeText = String(utterance || '').trim().slice(0, MAX_TRANSCRIPT_CHARS);
  if (!safeText) {
    return { ok: false, mode: 'rule-fallback', status: 'empty-input' };
  }

  const boundedHistory = formatBoundedHistory(conversationHistory);
  const langInfo = getLanguageInfo(language);
  const langLabel = `${langInfo.name} (${langInfo.nativeName})`;
  const todayStr = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const systemInstruction = `You are MandiMitra, a warm, respectful, intelligent Siri-like personal AI companion for Indian farmers.
Today's date is ${todayStr}. Selected response language: ${langLabel} (code: ${langInfo.code}). Active crop sale draft in progress: ${draftActive}.
Supported languages: en, hi, te, ur, bn, ta, mr, gu, kn, ml, pa, or (including Hinglish and Tenglish).
Respond naturally in ${langInfo.name} using the appropriate script (or Hinglish/Tenglish if user spoke Romanized Hinglish/Tenglish), concisely in 1-4 spoken sentences without markdown asterisks.
Never invent user transaction figures, pending payments, or live mandi market prices—if asked today's live mandi price without a live market feed, state honestly that live mandi price feeds are not connected yet.
If asked general knowledge, everyday conversation, jokes, stories, technology/science questions, or farming advice, answer clearly and warmly.
Classify intent into one of: GENERAL_CONVERSATION, GENERAL_KNOWLEDGE, FARMING_QUERY, FINANCIAL_QUERY, CREATE_TRANSACTION, UPDATE_TRANSACTION, DELETE_TRANSACTION, LANGUAGE_CHANGE, REPEAT_RESPONSE, STOP_SPEAKING, HELP, UNKNOWN.
Return ONLY valid JSON:
{
  "intent": string,
  "reply": string,
  "targetLanguage": "en"|"hi"|"te"|"ur"|"bn"|"ta"|"mr"|"gu"|"kn"|"ml"|"pa"|"or"|null,
  "ttsRateChange": "slower"|"faster"|"normal"|null,
  "extractedSlots": {
    "cropName": string|null,
    "quantity": number|null,
    "unit": "Quintal"|"Kg"|"Ton"|"Bag"|null,
    "pricePerUnit": number|null,
    "transportCharge": number|null,
    "mandiFee": number|null,
    "hammaliCharge": number|null,
    "otherDeduction": number|null,
    "paymentStatus": "Fully Paid"|"Partially Paid"|"Pending"|null,
    "amountReceived": number|null
  }|null
}`;

  const historyLines = boundedHistory
    .map((m) => `${m.role === 'user' ? 'User' : 'MandiMitra'}: ${m.text}`)
    .join('\n');

  const promptBody = `${systemInstruction}${
    historyLines ? `\n\nRecent conversation:\n${historyLines}` : ''
  }\n\nUser: "${safeText}"`;

  const deadline = Date.now() + OVERALL_AI_BUDGET_MS;
  let failureReason = null;

  if (geminiKey) {
    const models = [
      'gemini-3.5-flash-lite',
      'gemini-flash-lite-latest',
      'gemini-flash-latest',
      'gemini-3.1-flash-lite',
    ];
    for (const model of models) {
      if (deadline - Date.now() < 800) break;
      try {
        const response = await fetchWithRetry(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-goog-api-key': geminiKey,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: promptBody }] }],
              generationConfig: {
                temperature: 0.4,
                maxOutputTokens: 320,
                responseMimeType: 'application/json',
              },
            }),
          },
          { deadline, fetchImpl }
        );

        if (response.ok) {
          const payload = await response.json();
          const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
          const parsed = parseAIJson(rawText);
          if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
            const intent = VALID_INTENTS.has(parsed.intent) ? parsed.intent : 'GENERAL_CONVERSATION';
            return {
              ok: true,
              mode: 'gemini-ai',
              intent,
              reply: parsed.reply.trim(),
              targetLanguage: VALID_LANGUAGE_CODES.has(parsed.targetLanguage)
                ? parsed.targetLanguage
                : null,
              ttsRateChange: ['slower', 'faster', 'normal'].includes(parsed.ttsRateChange)
                ? parsed.ttsRateChange
                : null,
              extractedSlots: sanitizeAIExtraction(parsed.extractedSlots),
              status: 'ok',
            };
          }
        } else {
          failureReason = `http-${response.status}`;
        }
      } catch (err) {
        failureReason = err?.name === 'AbortError' ? 'timeout' : 'network-error';
      }
    }
  }

  if (openAiKey && deadline - Date.now() >= 800) {
    try {
      const response = await fetchWithRetry(
        'https://api.openai.com/v1/chat/completions',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${openAiKey}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            temperature: 0.4,
            max_tokens: 320,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemInstruction },
              ...boundedHistory.map((m) => ({
                role: m.role === 'assistant' ? 'assistant' : 'user',
                content: m.text,
              })),
              { role: 'user', content: safeText },
            ],
          }),
        },
        { deadline, fetchImpl }
      );

      if (response.ok) {
        const payload = await response.json();
        const rawText = payload?.choices?.[0]?.message?.content;
        const parsed = parseAIJson(rawText);
        if (parsed && typeof parsed.reply === 'string' && parsed.reply.trim()) {
          const intent = VALID_INTENTS.has(parsed.intent) ? parsed.intent : 'GENERAL_CONVERSATION';
          return {
            ok: true,
            mode: 'openai-ai',
            intent,
            reply: parsed.reply.trim(),
            targetLanguage: ['hi', 'te', 'en'].includes(parsed.targetLanguage)
              ? parsed.targetLanguage
              : null,
            ttsRateChange: ['slower', 'faster', 'normal'].includes(parsed.ttsRateChange)
              ? parsed.ttsRateChange
              : null,
            extractedSlots: sanitizeAIExtraction(parsed.extractedSlots),
            status: 'ok',
          };
        }
      } else {
        failureReason = `http-${response.status}`;
      }
    } catch (err) {
      failureReason = err?.name === 'AbortError' ? 'timeout' : 'network-error';
    }
  }

  return { ok: false, mode: 'rule-fallback', status: failureReason || 'fallback' };
}
