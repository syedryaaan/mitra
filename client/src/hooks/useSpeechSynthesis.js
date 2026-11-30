import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getAvailableVoices,
  isTTSSupported,
  selectBestVoice,
  speechService,
  subscribeVoicesChanged,
} from '../services/speechService';

/**
 * React hook for Text-to-Speech with Play, Pause, Resume, Stop,
 * installed voice discovery, and browser autoplay detection.
 */
export function useSpeechSynthesis({
  lang = 'en',
  enabled = true,
  rate = 0.95,
  voiceURI = '',
} = {}) {
  const isSupported = isTTSSupported();
  const [voices, setVoices] = useState(() => getAvailableVoices());
  const [status, setStatus] = useState(isSupported ? 'idle' : 'unsupported');
  const [errorCode, setErrorCode] = useState(null);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const refreshVoices = () => {
      if (mountedRef.current) {
        setVoices(getAvailableVoices());
      }
    };
    refreshVoices();
    const unsub = subscribeVoicesChanged(refreshVoices);
    return () => {
      mountedRef.current = false;
      unsub();
      speechService.stop();
    };
  }, []);

  const matchedVoice = useMemo(() => {
    // Re-evaluate whenever voices array updates
    void voices.length;
    return selectBestVoice(lang, voiceURI);
  }, [voices, lang, voiceURI]);

  const hasMatchingVoice = Boolean(matchedVoice);

  const stop = useCallback(() => {
    speechService.stop();
    if (mountedRef.current && isSupported) {
      setErrorCode(null);
      setStatus('idle');
    }
  }, [isSupported]);

  const pause = useCallback(() => {
    if (speechService.pause() && mountedRef.current) {
      setStatus('paused');
    }
  }, []);

  const resume = useCallback(() => {
    if (speechService.resume() && mountedRef.current) {
      setStatus('speaking');
    }
  }, []);

  const unlock = useCallback(() => {
    speechService.unlock();
  }, []);

  const speak = useCallback(
    (text, { force = false, customLang, customRate } = {}) => {
      if (!isSupported) {
        setStatus('unsupported');
        setErrorCode('unsupported');
        return false;
      }
      if (!enabled && !force) {
        return false;
      }
      setErrorCode(null);

      const started = speechService.speak(text, {
        lang: customLang || lang,
        rate: customRate ?? rate,
        voiceURI,
        onStart: () => {
          if (!mountedRef.current) return;
          setAutoplayBlocked(false);
          setStatus('speaking');
        },
        onPause: () => {
          if (mountedRef.current) setStatus('paused');
        },
        onResume: () => {
          if (mountedRef.current) setStatus('speaking');
        },
        onEnd: () => {
          if (mountedRef.current) setStatus('idle');
        },
        onError: (code) => {
          if (!mountedRef.current) return;
          if (code === 'not-allowed') {
            setAutoplayBlocked(true);
            setStatus('idle');
          } else {
            setErrorCode(code);
            setStatus('error');
          }
        },
      });
      if (!started && mountedRef.current) {
        setStatus('idle');
      }
      return started;
    },
    [enabled, isSupported, lang, rate, voiceURI]
  );

  // Stop speaking if user disables TTS in settings
  useEffect(() => {
    if (!enabled) {
      stop();
    }
  }, [enabled, stop]);

  return {
    isSupported,
    voices,
    matchedVoice,
    hasMatchingVoice,
    status,
    errorCode,
    autoplayBlocked,
    setAutoplayBlocked,
    unlock,
    speak,
    pause,
    resume,
    stop,
  };
}
