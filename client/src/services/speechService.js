import { LANGUAGES } from '../i18n/translations';
import { apiUrl } from '../utils/apiConfig';

export function getSpeechLangCode(lang) {
  return LANGUAGES.find((l) => l.code === lang)?.speechCode || 'en-IN';
}

export function isTTSSupported() {
  return (
    typeof window !== 'undefined' &&
    (('speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function') ||
      typeof window.Audio === 'function')
  );
}

export function isWebSpeechSynthesisSupported() {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function'
  );
}

export function getAvailableVoices() {
  if (!isWebSpeechSynthesisSupported()) return [];
  try {
    return window.speechSynthesis.getVoices() || [];
  } catch (err) {
    console.warn('Unable to read speechSynthesis voices:', err);
    return [];
  }
}

export function subscribeVoicesChanged(callback) {
  if (!isWebSpeechSynthesisSupported()) return () => {};
  const synth = window.speechSynthesis;
  const handler = () => callback(getAvailableVoices());

  if (typeof synth.addEventListener === 'function') {
    synth.addEventListener('voiceschanged', handler);
    return () => synth.removeEventListener('voiceschanged', handler);
  }
  const prev = synth.onvoiceschanged;
  synth.onvoiceschanged = handler;
  return () => {
    if (synth.onvoiceschanged === handler) {
      synth.onvoiceschanged = prev || null;
    }
  };
}

export function selectBestVoice(lang = 'en', preferredVoiceURI = '') {
  const voices = getAvailableVoices();
  if (voices.length === 0) return null;

  const targetCode = getSpeechLangCode(lang).toLowerCase();
  const baseLang = lang.toLowerCase();

  if (preferredVoiceURI) {
    const chosen = voices.find((v) => v.voiceURI === preferredVoiceURI);
    if (chosen && chosen.lang.toLowerCase().startsWith(baseLang)) {
      return chosen;
    }
  }

  // Prefer cloud/Google voices first because local macOS voices often emit silence in Chromium
  const exactMatches = voices.filter((v) => v.lang.toLowerCase() === targetCode);
  if (exactMatches.length > 0) {
    return (
      exactMatches.find((v) => !v.localService || /google/i.test(v.name)) ||
      exactMatches.find((v) => /natural|enhanced|lekha|vani|neerja/i.test(v.name)) ||
      exactMatches[0]
    );
  }

  const baseMatches = voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
  if (baseMatches.length > 0) {
    return (
      baseMatches.find((v) => !v.localService || /google/i.test(v.name)) ||
      baseMatches.find((v) => /natural|enhanced/i.test(v.name)) ||
      baseMatches[0]
    );
  }

  return null;
}

export function hasVoiceForLanguage(lang = 'en') {
  return Boolean(selectBestVoice(lang));
}

function isDevEnv() {
  try {
    return Boolean(typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV);
  } catch {
    return false;
  }
}

function ttsLog(event, details = {}) {
  if (!isDevEnv()) return;
  try {
    console.debug(`[MandiMitra TTS] ${event}`, details);
  } catch {
    // ignore console errors
  }
}

export function sanitizeTextForSpeech(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';

  // Never speak raw JSON payloads
  if ((raw.startsWith('{') && raw.endsWith('}')) || (raw.startsWith('[') && raw.endsWith(']'))) {
    try {
      JSON.parse(raw);
      return '';
    } catch {
      // not valid JSON; continue
    }
  }

  // Never speak internal JS/HTTP stack traces or error codes
  if (/(\bat\s+\S+\s+\(.*:\d+:\d+\)|^(SyntaxError|TypeError|ReferenceError|RangeError):)/m.test(raw)) {
    return '';
  }

  // Strip simple markdown formatting so responses sound natural
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isJsdomEnv() {
  return typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
}

function isDevDiagnosticsEnabled() {
  return (
    typeof import.meta !== 'undefined' &&
    Boolean(import.meta.env?.DEV) &&
    !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || ''))
  );
}

function logTTS(level, event, details = {}) {
  if (!isDevDiagnosticsEnabled()) return;
  const fn = console[level] || console.debug;
  fn(`[MandiMitra TTS] ${event}`, details);
}

/**
 * Ensures text passed to TTS is non-empty and not raw JSON/internal payload.
 */
export function sanitizeSpeakableText(text) {
  const clean = String(text || '').trim();
  if (!clean) return '';
  if (
    (clean.startsWith('{') && clean.endsWith('}')) ||
    (clean.startsWith('[') && clean.endsWith(']'))
  ) {
    try {
      JSON.parse(clean);
      return '';
    } catch {
      // Not valid JSON; allow natural text containing brackets
    }
  }
  return clean.replace(/\s+/g, ' ').trim();
}

function splitSpeechChunks(text, maxLen = 220) {
  const clean = String(text || '').trim();
  if (clean.length <= maxLen) return [clean];
  const sentences = clean.split(/(?<=[.!?।\u0964\u06D4])\s+/);
  const chunks = [];
  let buf = '';
  for (const s of sentences) {
    if ((buf + ' ' + s).trim().length <= maxLen) {
      buf = (buf ? `${buf} ${s}` : s).trim();
    } else {
      if (buf) chunks.push(buf);
      buf = s.slice(0, maxLen);
    }
  }
  if (buf) chunks.push(buf);
  return chunks.length > 0 ? chunks : [clean];
}

class SpeechServiceManager {
  constructor() {
    this.pendingTimer = null;
    this.keepAliveTimer = null;
    this.activeUtterance = null;
    this.activeAudio = null;
    this.unlocked = false;
    this.speechGeneration = 0;
  }

  /**
   * Unlock browser speech synthesis from a genuine user gesture (click/tap/submit)
   * so async AI responses arriving after network fetch are allowed to speak in Chrome.
   */
  unlock() {
    if (!isWebSpeechSynthesisSupported()) return;
    const synth = window.speechSynthesis;
    try {
      getAvailableVoices();
      if (synth.paused) {
        synth.resume();
      }
      if (!this.unlocked && !isJsdomEnv() && !synth.speaking && !synth.pending) {
        const primer = new window.SpeechSynthesisUtterance('');
        primer.volume = 0;
        primer.rate = 1;
        synth.speak(primer);
        this.unlocked = true;
        ttsLog('unlocked', { voicesCount: getAvailableVoices().length });
      }
    } catch (err) {
      ttsLog('unlock-warning', { message: err?.message });
    }
  }

  clearPending() {
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    if (this.keepAliveTimer) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
  }

  stopAudioElement() {
    if (this.activeAudio) {
      try {
        this.activeAudio.onplay = null;
        this.activeAudio.onpause = null;
        this.activeAudio.onended = null;
        this.activeAudio.onerror = null;
        this.activeAudio.pause();
        this.activeAudio.currentTime = 0;
        this.activeAudio.src = '';
      } catch {
        // ignore audio cleanup error
      }
      this.activeAudio = null;
    }
  }

  stop() {
    this.speechGeneration += 1;
    this.clearPending();
    this.stopAudioElement();

    if (!isWebSpeechSynthesisSupported()) return;
    if (this.activeUtterance) {
      this.activeUtterance.onstart = null;
      this.activeUtterance.onend = null;
      this.activeUtterance.onpause = null;
      this.activeUtterance.onresume = null;
      this.activeUtterance.onerror = null;
      this.activeUtterance = null;
    }
    try {
      window.speechSynthesis.cancel();
    } catch (err) {
      console.warn('speechSynthesis.cancel failed:', err);
    }
  }

  pause() {
    if (this.activeAudio && !this.activeAudio.paused) {
      try {
        this.activeAudio.pause();
        return true;
      } catch (err) {
        console.warn('audio.pause failed:', err);
      }
    }
    if (!isWebSpeechSynthesisSupported()) return false;
    try {
      if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        window.speechSynthesis.pause();
        return true;
      }
    } catch (err) {
      console.warn('speechSynthesis.pause failed:', err);
    }
    return false;
  }

  resume() {
    if (this.activeAudio && this.activeAudio.paused) {
      try {
        this.activeAudio.play().catch(() => {});
        return true;
      } catch (err) {
        console.warn('audio.resume failed:', err);
      }
    }
    if (!isWebSpeechSynthesisSupported()) return false;
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        return true;
      }
    } catch (err) {
      console.warn('speechSynthesis.resume failed:', err);
    }
    return false;
  }

  speakWithBackendAudio(
    text,
    { lang, rate, voiceURI = '', generation = this.speechGeneration, onStart, onEnd, onPause, onResume, onError }
  ) {
    if (generation !== this.speechGeneration) return false;
    if (typeof window === 'undefined' || typeof window.Audio !== 'function') {
      return false;
    }
    if (isJsdomEnv()) {
      return false;
    }

    const url = apiUrl(
      `/api/voice/tts?lang=${encodeURIComponent(lang)}&rate=${encodeURIComponent(
        rate
      )}&text=${encodeURIComponent(text)}`
    );

    ttsLog('backend-tts-attempt', { lang, textLength: text.length });

    try {
      const audio = new window.Audio(url);
      this.activeAudio = audio;
      let startedOnce = false;
      let fallbackTriggered = false;

      const fallbackOnce = (reason) => {
        if (fallbackTriggered || generation !== this.speechGeneration) return;
        fallbackTriggered = true;
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        ttsLog('backend-tts-fallback-to-webspeech', { lang, reason });
        this.speakWithWebSpeech(text, {
          lang,
          rate,
          voiceURI,
          generation,
          onStart,
          onEnd,
          onPause,
          onResume,
          onError,
        });
      };

      audio.onplay = () => {
        if (this.activeAudio !== audio || fallbackTriggered || generation !== this.speechGeneration) return;
        if (!startedOnce) {
          startedOnce = true;
          ttsLog('speech-started', { provider: 'backend-audio', lang });
          onStart?.();
        } else {
          onResume?.();
        }
      };

      audio.onpause = () => {
        if (generation !== this.speechGeneration) return;
        if (this.activeAudio === audio && !audio.ended) {
          onPause?.();
        }
      };

      audio.onended = () => {
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        if (!fallbackTriggered && generation === this.speechGeneration) {
          ttsLog('speech-completed', { provider: 'backend-audio', lang });
          onEnd?.();
        }
      };

      audio.onerror = () => {
        fallbackOnce('audio-error');
      };

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (generation !== this.speechGeneration) return;
          if (err?.name === 'NotAllowedError') {
            if (isWebSpeechSynthesisSupported()) {
              fallbackOnce('audio-not-allowed');
            } else {
              fallbackTriggered = true;
              if (this.activeAudio === audio) {
                this.activeAudio = null;
              }
              ttsLog('speech-error', { provider: 'backend-audio', error: 'not-allowed' });
              onError?.('not-allowed');
            }
          } else {
            fallbackOnce(err?.name || 'play-rejected');
          }
        });
      }
      return true;
    } catch {
      return false;
    }
  }

  speakWithWebSpeech(
    text,
    {
      lang = 'en',
      rate = 0.95,
      pitch = 1,
      voiceURI = '',
      generation = this.speechGeneration,
      onStart,
      onEnd,
      onPause,
      onResume,
      onError,
    }
  ) {
    if (generation !== this.speechGeneration) return false;
    if (!isWebSpeechSynthesisSupported()) {
      ttsLog('speech-error', { provider: 'web-speech', error: 'unsupported' });
      onError?.('unsupported');
      return false;
    }

    const synth = window.speechSynthesis;
    const needsCancelDelay = Boolean(synth.speaking || synth.pending);

    this.clearPending();
    this.stopAudioElement();

    if (this.activeUtterance) {
      this.activeUtterance.onstart = null;
      this.activeUtterance.onend = null;
      this.activeUtterance.onpause = null;
      this.activeUtterance.onresume = null;
      this.activeUtterance.onerror = null;
      this.activeUtterance = null;
    }
    try {
      if (needsCancelDelay) {
        synth.cancel();
      }
      if (synth.paused) synth.resume();
    } catch {
      // ignore
    }

    const startUtterance = () => {
      if (generation !== this.speechGeneration) return;
      try {
        const chunks = splitSpeechChunks(String(text));
        const targetLang = getSpeechLangCode(lang);
        const matchedVoice = selectBestVoice(lang, voiceURI);
        let idx = 0;

        ttsLog('voice-selected', {
          lang,
          targetLang,
          voiceName: matchedVoice?.name || 'browser-default',
          voiceLang: matchedVoice?.lang || targetLang,
          localService: matchedVoice?.localService ?? null,
          chunks: chunks.length,
        });

        const speakChunk = () => {
          if (generation !== this.speechGeneration) return;
          const utterance = new window.SpeechSynthesisUtterance(chunks[idx]);
          utterance.lang = targetLang;
          utterance.rate = Number.isFinite(Number(rate)) ? Number(rate) : 0.95;
          utterance.pitch = Number.isFinite(Number(pitch)) ? Number(pitch) : 1;

          if (matchedVoice) {
            utterance.voice = matchedVoice;
            utterance.lang = matchedVoice.lang || targetLang;
          }

          utterance.onstart = () => {
            if (generation !== this.speechGeneration || this.activeUtterance !== utterance) return;
            if (idx === 0) {
              ttsLog('speech-started', { provider: 'web-speech', lang: utterance.lang });
              onStart?.();
              if (!this.keepAliveTimer && typeof synth.pause === 'function' && typeof synth.resume === 'function') {
                this.keepAliveTimer = setInterval(() => {
                  if (generation !== this.speechGeneration) return;
                  if (synth.speaking && !synth.paused) {
                    synth.pause();
                    synth.resume();
                  }
                }, 10000);
              }
            }
          };
          utterance.onpause = () => {
            if (generation === this.speechGeneration && this.activeUtterance === utterance) onPause?.();
          };
          utterance.onresume = () => {
            if (generation === this.speechGeneration && this.activeUtterance === utterance) onResume?.();
          };
          utterance.onend = () => {
            if (generation !== this.speechGeneration || this.activeUtterance !== utterance) return;
            idx += 1;
            if (idx < chunks.length) {
              speakChunk();
            } else {
              this.clearPending();
              this.activeUtterance = null;
              ttsLog('speech-completed', { provider: 'web-speech', lang: utterance.lang });
              onEnd?.();
            }
          };
          utterance.onerror = (event) => {
            const code = event?.error || 'synthesis-failed';
            if (this.activeUtterance === utterance) {
              this.clearPending();
              this.activeUtterance = null;
            }
            if (generation !== this.speechGeneration) return;
            if (code === 'canceled' || code === 'interrupted') {
              ttsLog('speech-canceled', { code });
              return;
            }
            ttsLog('speech-error', { provider: 'web-speech', error: code, lang: utterance.lang });
            onError?.(code);
          };

          this.activeUtterance = utterance;
          synth.speak(utterance);
        };

        speakChunk();
      } catch (err) {
        ttsLog('speech-error', { provider: 'web-speech', error: err?.message || 'synthesis-failed' });
        if (generation === this.speechGeneration) {
          onError?.('synthesis-failed');
        }
      }
    };

    if (needsCancelDelay) {
      this.pendingTimer = setTimeout(() => {
        this.pendingTimer = null;
        startUtterance();
      }, 60);
    } else {
      startUtterance();
    }
    return true;
  }

  speak(
    text,
    {
      lang = 'en',
      rate = 0.95,
      pitch = 1,
      voiceURI = '',
      onStart,
      onEnd,
      onPause,
      onResume,
      onError,
    } = {}
  ) {
    const speakable = sanitizeTextForSpeech(text);
    if (!speakable) {
      ttsLog('tts-skipped-empty-or-non-speakable', { lang });
      return false;
    }

    ttsLog('tts-invoked', { lang, textLength: speakable.length });
    this.speechGeneration += 1;
    const generation = this.speechGeneration;

    const matchedVoice = selectBestVoice(lang, voiceURI);
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    const isJsdom = isJsdomEnv();

    // Use Web Speech API whenever supported and either a matching voice exists or language is English.
    // Only try backend /api/voice/tts first when Web Speech lacks a voice for a regional language or is unsupported.
    const shouldTryBackendFirst =
      !isJsdom &&
      online &&
      (!isWebSpeechSynthesisSupported() || (!matchedVoice && lang !== 'en'));

    if (shouldTryBackendFirst) {
      this.stopAudioElement();
      this.clearPending();
      const startedBackend = this.speakWithBackendAudio(speakable, {
        lang,
        rate,
        voiceURI,
        generation,
        onStart,
        onEnd,
        onPause,
        onResume,
        onError,
      });
      if (startedBackend) return true;
    }

    return this.speakWithWebSpeech(speakable, {
      lang,
      rate,
      pitch,
      voiceURI,
      generation,
      onStart,
      onEnd,
      onPause,
      onResume,
      onError,
    });
  }
}

export const speechService = new SpeechServiceManager();
