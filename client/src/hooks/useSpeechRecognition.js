import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getSpeechLangCode,
  getSpeechRecognitionConstructor,
  isSpeechRecognitionSupported,
  mapSpeechErrorToCode,
  stopSpeaking,
} from '../utils/speech';
import { transcribeRecordedAudio } from '../services/assistantService';

function isMediaRecorderSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof window.MediaRecorder === 'function' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

/**
 * Reusable Speech-to-Text hook with reliable multi-session lifecycle:
 * idle | requesting_permission | listening | processing | success | error
 *
 * Primary: Browser Web Speech API (persistent ref instance + sessionId guard).
 * Fallback: MediaRecorder + Backend Gemini Audio STT (/api/voice/transcribe) when
 * Web Speech is unavailable or lacks support for a regional language (e.g., Odia/Punjabi/Firefox).
 */
export function useSpeechRecognition({
  lang = 'en',
  autoDetect = true,
  listeningTimeoutMs = 15000,
  permissionTimeoutMs = 12000,
} = {}) {
  const [status, setStatus] = useState('idle');
  const [interimTranscript, setInterimTranscript] = useState('');
  const [transcript, setTranscript] = useState('');
  const [errorCode, setErrorCode] = useState(null);
  const [speechProvider, setSpeechProvider] = useState(() =>
    isSpeechRecognitionSupported() ? 'web-speech' : isMediaRecorderSupported() ? 'gemini-audio' : 'none'
  );
  const [activeStream, setActiveStream] = useState(null);

  const isSupported = isSpeechRecognitionSupported() || isMediaRecorderSupported();
  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const isRecognizingRef = useRef(false);
  const sessionIdRef = useRef(0);
  const timeoutRef = useRef(null);
  const permTimeoutRef = useRef(null);
  const stopFallbackRef = useRef(null);
  const autoFinalizeRef = useRef(null);
  const processingTimerRef = useRef(null);
  const restartDelayRef = useRef(null);
  const statusRef = useRef('idle');
  const mountedRef = useRef(true);
  const finalTextRef = useRef('');
  const interimTextRef = useRef('');
  const hadErrorRef = useRef(false);
  const userCancelledRef = useRef(false);

  const updateStatus = useCallback((next) => {
    statusRef.current = next;
    if (mountedRef.current) {
      setStatus(next);
    }
  }, []);

  const clearTimers = useCallback(() => {
    const refs = [
      timeoutRef,
      permTimeoutRef,
      stopFallbackRef,
      autoFinalizeRef,
      processingTimerRef,
      restartDelayRef,
    ];
    for (const ref of refs) {
      if (ref.current) {
        clearTimeout(ref.current);
        ref.current = null;
      }
    }
  }, []);

  const detachListeners = useCallback((rec) => {
    if (!rec) return;
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    rec.onnomatch = null;
  }, []);

  const stopActiveNativeSession = useCallback(
    ({ destroyInstance = false } = {}) => {
      clearTimers();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.ondataavailable = null;
          mediaRecorderRef.current.onstop = null;
          mediaRecorderRef.current.onerror = null;
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      mediaRecorderRef.current = null;
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }
      if (mountedRef.current) {
        setActiveStream(null);
      }
      audioChunksRef.current = [];

      const rec = recognitionRef.current;
      if (!rec) {
        isRecognizingRef.current = false;
        return;
      }
      detachListeners(rec);
      if (isRecognizingRef.current) {
        try {
          rec.abort();
        } catch {
          // ignore if browser already stopped native recognition
        }
      }
      isRecognizingRef.current = false;
      if (destroyInstance) {
        recognitionRef.current = null;
      }
    },
    [clearTimers, detachListeners]
  );

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      sessionIdRef.current += 1;
      stopActiveNativeSession({ destroyInstance: true });
    };
  }, [stopActiveNativeSession]);

  // Abort active recording cleanly if language changes mid-capture
  useEffect(() => {
    if (statusRef.current === 'listening' || statusRef.current === 'requesting_permission') {
      sessionIdRef.current += 1;
      userCancelledRef.current = true;
      stopActiveNativeSession({ destroyInstance: false });
      updateStatus('idle');
      setInterimTranscript('');
    }
  }, [lang, stopActiveNativeSession, updateStatus]);

  const reset = useCallback(() => {
    sessionIdRef.current += 1;
    userCancelledRef.current = true;
    stopActiveNativeSession({ destroyInstance: false });
    finalTextRef.current = '';
    interimTextRef.current = '';
    hadErrorRef.current = false;
    setInterimTranscript('');
    setTranscript('');
    setErrorCode(null);
    updateStatus('idle');
  }, [stopActiveNativeSession, updateStatus]);

  const finalizeCapturedText = useCallback(
    (expectedSessionId) => {
      clearTimers();
      isRecognizingRef.current = false;
      if (!mountedRef.current || expectedSessionId !== sessionIdRef.current) return;

      const finalText = (finalTextRef.current || interimTextRef.current).trim();
      setInterimTranscript('');

      if (!finalText) {
        setErrorCode('no-speech');
        updateStatus('error');
        return;
      }

      updateStatus('processing');
      setTranscript(finalText);
      processingTimerRef.current = setTimeout(() => {
        processingTimerRef.current = null;
        if (
          mountedRef.current &&
          expectedSessionId === sessionIdRef.current &&
          statusRef.current === 'processing'
        ) {
          updateStatus('success');
        }
      }, 90);
    },
    [clearTimers, updateStatus]
  );

  const stopListening = useCallback(() => {
    const mySessionId = sessionIdRef.current;

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      clearTimers();
      updateStatus('processing');
      try {
        mediaRecorderRef.current.stop();
      } catch {
        stopActiveNativeSession({ destroyInstance: false });
        setErrorCode('service-unavailable');
        updateStatus('error');
      }
      return;
    }

    const rec = recognitionRef.current;
    if (!rec || !isRecognizingRef.current) {
      finalizeCapturedText(mySessionId);
      return;
    }
    clearTimers();
    updateStatus('processing');
    try {
      rec.stop();
      // Guard against browsers where stop() hangs without firing onend
      stopFallbackRef.current = setTimeout(() => {
        if (
          mountedRef.current &&
          mySessionId === sessionIdRef.current &&
          statusRef.current === 'processing'
        ) {
          detachListeners(rec);
          finalizeCapturedText(mySessionId);
        }
      }, 650);
    } catch {
      finalizeCapturedText(mySessionId);
    }
  }, [clearTimers, detachListeners, finalizeCapturedText, updateStatus]);

  const cancelListening = useCallback(() => {
    sessionIdRef.current += 1;
    userCancelledRef.current = true;
    stopActiveNativeSession({ destroyInstance: false });
    setInterimTranscript('');
    updateStatus('idle');
  }, [stopActiveNativeSession, updateStatus]);

  const armListeningTimeout = useCallback(
    (mySessionId) => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
      timeoutRef.current = setTimeout(() => {
        if (
          !mountedRef.current ||
          mySessionId !== sessionIdRef.current ||
          statusRef.current !== 'listening'
        ) {
          return;
        }
        const captured = (finalTextRef.current || interimTextRef.current).trim();
        if (captured) {
          stopListening();
        } else {
          hadErrorRef.current = true;
          stopActiveNativeSession({ destroyInstance: false });
          setErrorCode('timeout');
          updateStatus('error');
        }
      }, listeningTimeoutMs);
    },
    [listeningTimeoutMs, stopActiveNativeSession, stopListening, updateStatus]
  );

  const startMediaRecorderSession = useCallback(
    async (mySessionId) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!mountedRef.current || mySessionId !== sessionIdRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        mediaStreamRef.current = stream;
        if (mountedRef.current) setActiveStream(stream);
        setSpeechProvider('gemini-audio');
        const mimeType = window.MediaRecorder.isTypeSupported?.('audio/webm')
          ? 'audio/webm'
          : '';
        const recorder = mimeType
          ? new window.MediaRecorder(stream, { mimeType })
          : new window.MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        audioChunksRef.current = [];

        recorder.ondataavailable = (evt) => {
          if (evt.data && evt.data.size > 0) {
            audioChunksRef.current.push(evt.data);
          }
        };

        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          mediaStreamRef.current = null;
          mediaRecorderRef.current = null;
          if (mountedRef.current) setActiveStream(null);
          if (!mountedRef.current || mySessionId !== sessionIdRef.current || userCancelledRef.current) {
            return;
          }
          const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          audioChunksRef.current = [];
          if (!blob.size) {
            setErrorCode('no-speech');
            updateStatus('error');
            return;
          }
          try {
            updateStatus('processing');
            const stt = await transcribeRecordedAudio({ blob, language: lang, autoDetect });
            if (!mountedRef.current || mySessionId !== sessionIdRef.current) return;
            setTranscript(stt.transcript);
            setInterimTranscript('');
            updateStatus('success');
          } catch {
            if (!mountedRef.current || mySessionId !== sessionIdRef.current) return;
            setErrorCode('service-unavailable');
            updateStatus('error');
          }
        };

        recorder.start();
        updateStatus('listening');
        armListeningTimeout(mySessionId);
      } catch (err) {
        if (!mountedRef.current || mySessionId !== sessionIdRef.current) return;
        setErrorCode(err?.name === 'NotAllowedError' ? 'permission-denied' : 'not-found');
        updateStatus('error');
      }
    },
    [armListeningTimeout, autoDetect, lang, updateStatus]
  );

  const startListening = useCallback(() => {
    // Prevent duplicate simultaneous recognition sessions
    if (statusRef.current === 'requesting_permission' || statusRef.current === 'listening') {
      return;
    }

    const SpeechRecognition = getSpeechRecognitionConstructor();
    const canRecordFallback = isMediaRecorderSupported();
    if (!SpeechRecognition && !canRecordFallback) {
      setSpeechProvider('none');
      setErrorCode('unsupported');
      updateStatus('error');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setErrorCode('network');
      updateStatus('error');
      return;
    }

    stopSpeaking();

    const wasActive = isRecognizingRef.current;
    stopActiveNativeSession({ destroyInstance: false });

    sessionIdRef.current += 1;
    const mySessionId = sessionIdRef.current;

    finalTextRef.current = '';
    interimTextRef.current = '';
    hadErrorRef.current = false;
    userCancelledRef.current = false;
    setInterimTranscript('');
    setTranscript('');
    setErrorCode(null);
    updateStatus('requesting_permission');

    if (!SpeechRecognition && canRecordFallback) {
      startMediaRecorderSession(mySessionId);
      return;
    }
    setSpeechProvider('web-speech');

    const launchNativeSession = (forceRecreate = false, retryCount = 0) => {
      if (!mountedRef.current || mySessionId !== sessionIdRef.current) return;

      let recognition = !forceRecreate ? recognitionRef.current : null;
      if (!recognition) {
        recognition = new SpeechRecognition();
        recognitionRef.current = recognition;
      }

      detachListeners(recognition);
      recognition.lang = getSpeechLangCode(lang);
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      permTimeoutRef.current = setTimeout(() => {
        if (
          !mountedRef.current ||
          mySessionId !== sessionIdRef.current ||
          statusRef.current !== 'requesting_permission'
        ) {
          return;
        }
        hadErrorRef.current = true;
        stopActiveNativeSession({ destroyInstance: true });
        setErrorCode('timeout');
        updateStatus('error');
      }, permissionTimeoutMs);

      recognition.onstart = () => {
        if (!mountedRef.current || mySessionId !== sessionIdRef.current) return;
        isRecognizingRef.current = true;
        if (permTimeoutRef.current) {
          clearTimeout(permTimeoutRef.current);
          permTimeoutRef.current = null;
        }
        updateStatus('listening');
        armListeningTimeout(mySessionId);
      };

      recognition.onresult = (event) => {
        if (!mountedRef.current || mySessionId !== sessionIdRef.current) return;
        let builtFinal = '';
        let builtInterim = '';

        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const piece = result?.[0]?.transcript || '';
          if (result.isFinal) {
            builtFinal += `${piece} `;
          } else {
            builtInterim += `${piece} `;
          }
        }

        finalTextRef.current = builtFinal.trim();
        interimTextRef.current = builtInterim.trim();
        setInterimTranscript((builtInterim || builtFinal).trim());
        if (builtFinal.trim()) {
          setTranscript(builtFinal.trim());
        }

        if (statusRef.current === 'listening') {
          armListeningTimeout(mySessionId);
          if (builtFinal.trim()) {
            if (autoFinalizeRef.current) {
              clearTimeout(autoFinalizeRef.current);
            }
            autoFinalizeRef.current = setTimeout(() => {
              if (
                mountedRef.current &&
                mySessionId === sessionIdRef.current &&
                statusRef.current === 'listening'
              ) {
                stopListening();
              }
            }, 1400);
          }
        }
      };

      recognition.onnomatch = () => {
        if (!mountedRef.current || mySessionId !== sessionIdRef.current) return;
        clearTimers();
        hadErrorRef.current = true;
        isRecognizingRef.current = false;
        setErrorCode('no-speech');
        updateStatus('error');
      };

      recognition.onerror = (event) => {
        if (!mountedRef.current || mySessionId !== sessionIdRef.current) return;
        clearTimers();
        isRecognizingRef.current = false;
        const mapped = mapSpeechErrorToCode(event?.error);

        // Chrome occasionally emits transient 'aborted' when starting consecutive sessions back-to-back;
        // recover seamlessly with a fresh instance before surfacing an error.
        if (mapped === 'cancelled' && !userCancelledRef.current && retryCount < 2) {
          detachListeners(recognition);
          recognitionRef.current = null;
          restartDelayRef.current = setTimeout(() => {
            restartDelayRef.current = null;
            launchNativeSession(true, retryCount + 1);
          }, 160);
          return;
        }

        // Automatic fallback to Gemini Audio STT when browser Web Speech lacks support for regional language
        if (mapped === 'unsupported-language' && isMediaRecorderSupported()) {
          detachListeners(recognition);
          recognitionRef.current = null;
          startMediaRecorderSession(mySessionId);
          return;
        }

        hadErrorRef.current = true;
        if (mapped === 'cancelled' && userCancelledRef.current) {
          updateStatus('idle');
          return;
        }
        setErrorCode(mapped);
        updateStatus('error');
      };

      recognition.onend = () => {
        if (!mountedRef.current || mySessionId !== sessionIdRef.current) return;
        isRecognizingRef.current = false;
        if (userCancelledRef.current) {
          clearTimers();
          updateStatus('idle');
          return;
        }
        if (hadErrorRef.current) {
          clearTimers();
          return;
        }
        finalizeCapturedText(mySessionId);
      };

      try {
        recognition.start();
      } catch (err) {
        clearTimers();
        isRecognizingRef.current = false;
        // Recover automatically from Chrome InvalidStateError by recreating after release delay
        if (err?.name === 'InvalidStateError' && retryCount < 2) {
          detachListeners(recognition);
          recognitionRef.current = null;
          restartDelayRef.current = setTimeout(() => {
            restartDelayRef.current = null;
            launchNativeSession(true, retryCount + 1);
          }, 160);
          return;
        }
        recognitionRef.current = null;
        if (err?.name === 'NotAllowedError') {
          setErrorCode('permission-denied');
        } else {
          setErrorCode('service-unavailable');
        }
        updateStatus('error');
      }
    };

    if (wasActive) {
      restartDelayRef.current = setTimeout(() => {
        restartDelayRef.current = null;
        launchNativeSession(false, false);
      }, 120);
    } else {
      launchNativeSession(false, false);
    }
  }, [
    armListeningTimeout,
    clearTimers,
    detachListeners,
    finalizeCapturedText,
    lang,
    permissionTimeoutMs,
    stopActiveNativeSession,
    stopListening,
    startMediaRecorderSession,
    updateStatus,
  ]);

  return {
    status,
    isSupported,
    speechProvider,
    activeStream,
    speechLangCode: getSpeechLangCode(lang),
    interimTranscript,
    transcript,
    setTranscript,
    errorCode,
    startListening,
    stopListening,
    cancelListening,
    reset,
  };
}
