import { processAssistantTurn } from '../../../server/src/utils/assistantEngine';
import { apiUrl } from '../utils/apiConfig';

function isNetworkUnavailable(err) {
  if (err?.name === 'AbortError' && err?.isUserCancel) return false;
  return (
    err instanceof TypeError ||
    err?.name === 'AbortError' ||
    /failed to fetch|networkerror|network request failed|load failed|fetch|parse url/i.test(
      err?.message || ''
    )
  );
}

/**
 * Sends a farmer's natural utterance to the backend AI/NLU assistant endpoint,
 * supporting external AbortSignal cancellation and clean offline fallback.
 */
export async function sendAssistantUtterance({
  utterance,
  language,
  autoDetect = false,
  farmerId,
  conversationState,
  conversationHistory = [],
  transactions = [],
  defaultUnit = 'Quintal',
  defaultMandi = 'Local Mandi',
  clientRequestId,
  signal,
}) {
  const demoTransactions = transactions.filter((t) => Boolean(t.isDemo));
  const boundedHistory = Array.isArray(conversationHistory)
    ? conversationHistory
        .slice(-8)
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string')
        .map((m) => ({ role: m.role, text: m.text.slice(0, 260) }))
    : [];

  try {
    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      if (signal?.aborted) {
        const abortErr = new Error('Request cancelled');
        abortErr.name = 'AbortError';
        abortErr.isUserCancel = true;
        throw abortErr;
      }
      const controller = new AbortController();
      const onExternalAbort = () => controller.abort();
      signal?.addEventListener?.('abort', onExternalAbort, { once: true });
      const timer = setTimeout(() => controller.abort(), 16000);
      try {
        const res = await fetch(apiUrl('/api/voice/assistant'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            utterance,
            language,
            autoDetect,
            farmerId,
            conversationState,
            conversationHistory: boundedHistory,
            defaultUnit,
            defaultMandi,
            demoTransactions,
            ...(clientRequestId ? { clientRequestId } : {}),
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          return {
            ...data,
            source: 'api',
          };
        }
        const errData = await res.json().catch(() => ({}));
        throw new Error(
          errData.message ||
            (res.status >= 500
              ? 'Service is temporarily unavailable. Please try again.'
              : 'Unable to process request.')
        );
      } catch (innerErr) {
        if (signal?.aborted) {
          const cancelErr = new Error('Request cancelled');
          cancelErr.name = 'AbortError';
          cancelErr.isUserCancel = true;
          throw cancelErr;
        }
        throw innerErr;
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener?.('abort', onExternalAbort);
      }
    }
  } catch (err) {
    if (!isNetworkUnavailable(err)) {
      throw err;
    }
  }

  // Offline / test fallback
  const localResult = processAssistantTurn({
    utterance,
    language,
    autoDetect,
    conversationState,
    conversationHistory: boundedHistory,
    transactions,
    defaultUnit,
    defaultMandi,
  });

  return {
    success: true,
    mode: 'offline-nlu',
    source: 'local',
    ...localResult,
    executedResult: null,
  };
}

export async function transcribeRecordedAudio({ blob, language = 'en', autoDetect = true, signal }) {
  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  signal?.addEventListener?.('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), 16000);
  try {
    const res = await fetch(apiUrl('/api/voice/transcribe'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: base64,
        mimeType: blob.type || 'audio/webm',
        language,
        autoDetect,
      }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Speech transcription failed.');
    }
    return data;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.('abort', onExternalAbort);
  }
}
