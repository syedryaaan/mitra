import { LANGUAGES } from '../i18n/translations';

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

function isMacOSBrowser() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/jsdom/i.test(ua)) return false;
  return /mac/i.test(navigator.platform || ua);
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
    this.activeUtterance = null;
    this.activeAudio = null;
  }

  clearPending() {
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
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

  speakWithBackendAudio(text, { lang, rate, onStart, onEnd, onPause, onResume, onError }) {
    if (typeof window === 'undefined' || typeof window.Audio !== 'function') {
      return false;
    }
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) {
      return false;
    }

    const url = `/api/voice/tts?lang=${encodeURIComponent(lang)}&rate=${encodeURIComponent(
      rate
    )}&text=${encodeURIComponent(text)}`;

    try {
      const audio = new window.Audio(url);
      this.activeAudio = audio;
      let startedOnce = false;

      audio.onplay = () => {
        if (this.activeAudio !== audio) return;
        if (!startedOnce) {
          startedOnce = true;
          onStart?.();
        } else {
          onResume?.();
        }
      };

      audio.onpause = () => {
        if (this.activeAudio === audio && !audio.ended) {
          onPause?.();
        }
      };

      audio.onended = () => {
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        onEnd?.();
      };

      audio.onerror = () => {
        if (this.activeAudio === audio) {
          this.activeAudio = null;
        }
        // Fall back to Web Speech API if backend audio route is unavailable
        this.speakWithWebSpeech(text, { lang, rate, onStart, onEnd, onPause, onResume, onError });
      };

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch((err) => {
          if (this.activeAudio === audio) {
            this.activeAudio = null;
          }
          if (err?.name === 'NotAllowedError') {
            onError?.('not-allowed');
          } else {
            this.speakWithWebSpeech(text, {
              lang,
              rate,
              onStart,
              onEnd,
              onPause,
              onResume,
              onError,
            });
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
    { lang = 'en', rate = 0.95, pitch = 1, voiceURI = '', onStart, onEnd, onPause, onResume, onError }
  ) {
    if (!isWebSpeechSynthesisSupported()) {
      onError?.('unsupported');
      return false;
    }

    const synth = window.speechSynthesis;
    const needsCancelDelay = Boolean(synth.speaking || synth.pending);

    if (this.activeUtterance) {
      this.activeUtterance.onstart = null;
      this.activeUtterance.onend = null;
      this.activeUtterance.onpause = null;
      this.activeUtterance.onresume = null;
      this.activeUtterance.onerror = null;
      this.activeUtterance = null;
    }
    try {
      synth.cancel();
      if (synth.paused) synth.resume();
    } catch {
      // ignore
    }

    const startUtterance = () => {
      try {
        const chunks = splitSpeechChunks(String(text));
        const targetLang = getSpeechLangCode(lang);
        const matchedVoice = selectBestVoice(lang, voiceURI);
        let idx = 0;

        const speakChunk = () => {
          const utterance = new window.SpeechSynthesisUtterance(chunks[idx]);
          utterance.lang = targetLang;
          utterance.rate = Number.isFinite(Number(rate)) ? Number(rate) : 0.95;
          utterance.pitch = Number.isFinite(Number(pitch)) ? Number(pitch) : 1;

          if (matchedVoice) {
            utterance.voice = matchedVoice;
            utterance.lang = matchedVoice.lang || targetLang;
          }

          utterance.onstart = () => {
            if (idx === 0) onStart?.();
          };
          utterance.onpause = () => onPause?.();
          utterance.onresume = () => onResume?.();
          utterance.onend = () => {
            if (this.activeUtterance !== utterance) return;
            idx += 1;
            if (idx < chunks.length) {
              speakChunk();
            } else {
              this.activeUtterance = null;
              onEnd?.();
            }
          };
          utterance.onerror = (event) => {
            if (this.activeUtterance === utterance) {
              this.activeUtterance = null;
            }
            const code = event?.error || 'synthesis-failed';
            if (code === 'canceled' || code === 'interrupted') {
              return;
            }
            onError?.(code);
          };

          this.activeUtterance = utterance;
          synth.speak(utterance);
        };

        speakChunk();
      } catch (err) {
        console.warn('speechSynthesis.speak error:', err);
        onError?.('synthesis-failed');
      }
    };

    if (needsCancelDelay) {
      this.pendingTimer = setTimeout(() => {
        this.pendingTimer = null;
        startUtterance();
      }, 45);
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
    if (!text || !String(text).trim()) return false;

    this.stop();

    const matchedVoice = selectBestVoice(lang, voiceURI);
    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    const isJsdom = typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '');
    const shouldUseBackendTTS =
      !isJsdom &&
      online &&
      (!matchedVoice || (isMacOSBrowser() && matchedVoice.localService === true));

    if (shouldUseBackendTTS) {
      const startedBackend = this.speakWithBackendAudio(String(text), {
        lang,
        rate,
        onStart,
        onEnd,
        onPause,
        onResume,
        onError,
      });
      if (startedBackend) return true;
    }

    return this.speakWithWebSpeech(String(text), {
      lang,
      rate,
      pitch,
      voiceURI,
      onStart,
      onEnd,
      onPause,
      onResume,
      onError,
    });
  }
}

export const speechService = new SpeechServiceManager();
