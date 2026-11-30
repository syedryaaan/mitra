import { getLanguageInfo, normalizeLanguageCode } from '../utils/languages.js';
import { detectLanguageFromText } from '../utils/languageDetector.js';

const ALLOWED_AUDIO_MIMES = new Set([
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
]);

/**
 * Transcribes captured browser audio via Gemini Multimodal Audio STT (gemini-3.1-flash-lite).
 * Keeps API keys on the backend and supports all 12 Indian/English languages + code-switching.
 */
export async function transcribeAudioWithAI({
  audioBase64,
  mimeType = 'audio/webm',
  language = 'en',
  autoDetect = true,
  fetchImpl = fetch,
}) {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) {
    return { ok: false, status: 'not-configured', transcript: '', detectedLanguage: language };
  }

  const cleanMime = String(mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (!ALLOWED_AUDIO_MIMES.has(cleanMime)) {
    return { ok: false, status: 'unsupported-mime', transcript: '', detectedLanguage: language };
  }

  const b64 = String(audioBase64 || '').trim();
  if (!b64 || b64.length > 5_500_000) {
    return { ok: false, status: 'invalid-audio-size', transcript: '', detectedLanguage: language };
  }

  const normLang = normalizeLanguageCode(language);
  const langInfo = getLanguageInfo(normLang);

  const instruction = autoDetect
    ? 'Transcribe the spoken audio accurately in its original language (Indian English, Hindi, Telugu, Urdu, Bengali, Tamil, Marathi, Gujarati, Kannada, Malayalam, Punjabi, or Odia, or Hinglish/Tenglish). Preserve numbers and currency accurately. Return ONLY the plain transcript text with nothing else.'
    : `Transcribe the spoken audio accurately in ${langInfo.name} (${langInfo.nativeName}). Preserve numbers accurately. Return ONLY the plain transcript text.`;

  const models = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.1-flash-lite'];
  const deadline = Date.now() + 14000;

  try {
    let lastStatus = 'unknown';
    for (const model of models) {
      const remaining = deadline - Date.now();
      if (remaining < 1000) break;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.min(8000, remaining));
      let res;
      try {
        res = await fetchImpl(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
            geminiKey
          )}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: instruction },
                    { inlineData: { mimeType: cleanMime, data: b64 } },
                  ],
                },
              ],
              generationConfig: { temperature: 0.1, maxOutputTokens: 200 },
            }),
          }
        );
      } finally {
        clearTimeout(timer);
      }

      if (!res.ok) {
        lastStatus = `http-${res.status}`;
        continue;
      }

      const payload = await res.json();
      const transcript = String(payload?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
      if (!transcript) {
        lastStatus = 'empty-transcript';
        continue;
      }

      const detection = detectLanguageFromText(transcript, normLang);
      return {
        ok: true,
        provider: 'gemini-audio-stt',
        model,
        transcript,
        detectedLanguage: detection.detectedLang,
      };
    }

    return { ok: false, status: lastStatus, transcript: '', detectedLanguage: normLang };
  } catch (err) {
    return {
      ok: false,
      status: err?.name === 'AbortError' ? 'timeout' : 'network-error',
      transcript: '',
      detectedLanguage: normLang,
    };
  }
}
