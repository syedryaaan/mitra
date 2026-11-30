import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { sendAssistantUtterance } from '../services/assistantService';
import { useSpeechRecognition } from './useSpeechRecognition';
import { useSpeechSynthesis } from './useSpeechSynthesis';
import { useAudioAnalyser } from './useAudioAnalyser';
import { extractWakePhrase } from '../../../server/src/utils/assistantEngine';
import { say12 } from '../../../server/src/utils/i18nReplies';

export const BOT_STATES = Object.freeze({
  IDLE: 'IDLE',
  WAKE_WORD_LISTENING: 'WAKE_WORD_LISTENING',
  LISTENING: 'LISTENING',
  PROCESSING: 'PROCESSING',
  SPEAKING: 'SPEAKING',
  ERROR: 'ERROR',
  CANCELLED: 'CANCELLED',
  UNSUPPORTED: 'UNSUPPORTED',
});

function createInitialDraft(defaultUnit = 'Quintal', defaultMandi = 'Local Mandi') {
  return {
    active: false,
    cropName: null,
    quantity: null,
    unit: defaultUnit,
    pricePerUnit: null,
    transportCharge: 0,
    mandiFee: 0,
    hammaliCharge: 0,
    otherDeduction: 0,
    deductionsAsked: false,
    paymentAnswered: false,
    paymentStatus: 'Pending',
    amountReceived: 0,
    manualAmountOverride: false,
    mandiName: defaultMandi,
  };
}

function voiceReducer(state, action) {
  switch (action.type) {
    case 'SET_UNSUPPORTED':
      return {
        ...state,
        botState: BOT_STATES.UNSUPPORTED,
        wakePhase: 'off',
      };
    case 'SET_IDLE':
      return {
        ...state,
        botState: action.wakeWordEnabled ? BOT_STATES.WAKE_WORD_LISTENING : BOT_STATES.IDLE,
        wakePhase: action.wakeWordEnabled ? 'waiting_wake' : 'off',
      };
    case 'START_WAKE_WAIT':
      return {
        ...state,
        botState: BOT_STATES.WAKE_WORD_LISTENING,
        wakePhase: 'waiting_wake',
        errorMessage: '',
      };
    case 'WAKE_DETECTED_AWAITING_COMMAND':
      return {
        ...state,
        botState: action.speakingAck ? BOT_STATES.SPEAKING : BOT_STATES.LISTENING,
        wakePhase: 'awaiting_command',
        errorMessage: '',
      };
    case 'START_LISTENING':
      return {
        ...state,
        botState:
          action.wakeWordEnabled && state.wakePhase === 'waiting_wake'
            ? BOT_STATES.WAKE_WORD_LISTENING
            : BOT_STATES.LISTENING,
        errorMessage: '',
      };
    case 'START_PROCESSING':
      return {
        ...state,
        botState: BOT_STATES.PROCESSING,
        errorMessage: '',
      };
    case 'START_SPEAKING':
      return {
        ...state,
        botState: BOT_STATES.SPEAKING,
        errorMessage: '',
      };
    case 'FINISH_SPEAKING':
      if (action.wakeWordEnabled && state.wakePhase === 'awaiting_command') {
        return {
          ...state,
          botState: BOT_STATES.LISTENING,
          wakePhase: 'awaiting_command',
        };
      }
      return {
        ...state,
        botState: action.wakeWordEnabled ? BOT_STATES.WAKE_WORD_LISTENING : BOT_STATES.IDLE,
        wakePhase: action.wakeWordEnabled ? 'waiting_wake' : 'off',
      };
    case 'SET_CANCELLED':
      return {
        ...state,
        botState: BOT_STATES.CANCELLED,
        wakePhase: action.keepWake ? state.wakePhase : 'off',
      };
    case 'SET_ERROR':
      return {
        ...state,
        botState: BOT_STATES.ERROR,
        errorMessage: action.message || '',
      };
    case 'DISABLE_WAKE':
      return {
        ...state,
        wakePhase: 'off',
        botState:
          state.botState === BOT_STATES.WAKE_WORD_LISTENING ? BOT_STATES.IDLE : state.botState,
      };
    default:
      return state;
  }
}

/**
 * Centralized Voice State Machine & Assistant Controller.
 * Single source of truth coordinating microphone lifecycle, Hey Mitra wake-word
 * activation, AbortController-guarded API requests, and non-overlapping TTS playback.
 */
export function useVoiceController({
  language,
  autoDetectLanguage,
  selectLanguage,
  ttsEnabled,
  ttsRate,
  updateTtsRate,
  ttsVoiceURI,
  wakeWordEnabled,
  toggleWakeWord,
  profile,
  transactions,
  syncAssistantAction,
  t,
}) {
  const initialDefaultUnit = profile?.defaultUnit || 'Quintal';
  const initialDefaultMandi = profile?.defaultMandi || 'Local Mandi';

  const [machine, dispatch] = useReducer(voiceReducer, {
    botState: BOT_STATES.IDLE,
    wakePhase: wakeWordEnabled ? 'waiting_wake' : 'off',
    errorMessage: '',
  });

  const [messages, setMessages] = useState([]);
  const [detectedLang, setDetectedLang] = useState(null);
  const [resultCards, setResultCards] = useState([]);
  const [assistantBanner, setAssistantBanner] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [conversationState, setConversationState] = useState(() => ({
    draft: createInitialDraft(initialDefaultUnit, initialDefaultMandi),
    pendingSlot: null,
    lastModifiedField: null,
    pendingConfirmation: null,
  }));

  const speech = useSpeechRecognition({ lang: language, autoDetect: autoDetectLanguage });
  const synth = useSpeechSynthesis({
    lang: language,
    enabled: ttsEnabled,
    rate: ttsRate,
    voiceURI: ttsVoiceURI,
  });
  const analyser = useAudioAnalyser(speech.status === 'listening', {
    mediaStream: speech.activeStream,
    isSpeechActive: Boolean(speech.interimTranscript),
  });

  const mountedRef = useRef(true);
  const requestAbortRef = useRef(null);
  const requestTokenRef = useRef(0);
  const lastProcessedTranscriptRef = useRef('');
  const bareWakeSettleTimerRef = useRef(null);
  const wakeRearmTimerRef = useRef(null);
  const cancelResetTimerRef = useRef(null);
  const wakeSilenceRetriesRef = useRef(0);
  const prevTtsStatusRef = useRef(synth.status);
  const prevThinkingRef = useRef(isThinking);

  const machineRef = useRef(machine);
  const languageRef = useRef(language);
  const messagesRef = useRef(messages);
  const conversationStateRef = useRef(conversationState);
  const wakeWordEnabledRef = useRef(wakeWordEnabled);
  const ttsEnabledRef = useRef(ttsEnabled);

  useEffect(() => {
    machineRef.current = machine;
  }, [machine]);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    conversationStateRef.current = conversationState;
  }, [conversationState]);

  useEffect(() => {
    wakeWordEnabledRef.current = wakeWordEnabled;
  }, [wakeWordEnabled]);

  useEffect(() => {
    ttsEnabledRef.current = ttsEnabled;
  }, [ttsEnabled]);

  const clearControllerTimers = useCallback(() => {
    for (const ref of [bareWakeSettleTimerRef, wakeRearmTimerRef, cancelResetTimerRef]) {
      if (ref.current) {
        clearTimeout(ref.current);
        ref.current = null;
      }
    }
  }, []);

  const abortInFlightRequest = useCallback(() => {
    requestTokenRef.current += 1;
    if (requestAbortRef.current) {
      requestAbortRef.current.abort();
      requestAbortRef.current = null;
    }
    setIsThinking(false);
  }, []);

  // Cleanup everything on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearControllerTimers();
      abortInFlightRequest();
    };
  }, [abortInFlightRequest, clearControllerTimers]);

  // Reflect unsupported browser environment accurately
  useEffect(() => {
    if (!speech.isSupported) {
      dispatch({ type: 'SET_UNSUPPORTED' });
    }
  }, [speech.isSupported]);

  // Sync wakeWordEnabled external setting + re-arm on page load/refresh cleanly
  useEffect(() => {
    if (!speech.isSupported) return undefined;
    if (!wakeWordEnabled) {
      clearControllerTimers();
      wakeSilenceRetriesRef.current = 0;
      dispatch({ type: 'DISABLE_WAKE' });
      return undefined;
    }

    dispatch({ type: 'START_WAKE_WAIT' });
    if (
      speech.status === 'idle' &&
      !isThinking &&
      synth.status !== 'speaking' &&
      synth.status !== 'paused'
    ) {
      wakeRearmTimerRef.current = setTimeout(() => {
        wakeRearmTimerRef.current = null;
        if (mountedRef.current && wakeWordEnabledRef.current) {
          speech.startListening();
        }
      }, 150);
    }
    return () => {
      if (wakeRearmTimerRef.current) {
        clearTimeout(wakeRearmTimerRef.current);
        wakeRearmTimerRef.current = null;
      }
    };
    // Intentionally triggered when wakeWordEnabled changes or on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wakeWordEnabled, speech.isSupported]);

  const cancelAllVoiceActivity = useCallback(
    ({ keepWakeWord = false } = {}) => {
      clearControllerTimers();
      abortInFlightRequest();
      speech.cancelListening();
      synth.stop();
      lastProcessedTranscriptRef.current = '';
      dispatch({ type: 'SET_CANCELLED', keepWake: keepWakeWord });
      cancelResetTimerRef.current = setTimeout(() => {
        cancelResetTimerRef.current = null;
        if (!mountedRef.current) return;
        if (!speech.isSupported) {
          dispatch({ type: 'SET_UNSUPPORTED' });
        } else {
          dispatch({ type: 'SET_IDLE', wakeWordEnabled: keepWakeWord && wakeWordEnabledRef.current });
        }
      }, 60);
    },
    [abortInFlightRequest, clearControllerTimers, speech, synth]
  );

  const submitUtterance = useCallback(
    async (rawText, { fromMic = false } = {}) => {
      const clean = String(rawText || '').trim();
      if (!clean) return false;

      clearControllerTimers();
      // Cancel any superseded in-flight request instead of mutating state out of order
      abortInFlightRequest();
      synth.stop();

      const myToken = requestTokenRef.current + 1;
      requestTokenRef.current = myToken;
      const controller = new AbortController();
      requestAbortRef.current = controller;

      setAssistantBanner('');
      setIsThinking(true);
      dispatch({ type: 'START_PROCESSING' });

      const reqId = `asst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const userMsgId = `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setMessages((prev) => [...prev, { id: userMsgId, role: 'user', text: clean }]);

      const currentHistory = [...messagesRef.current, { id: userMsgId, role: 'user', text: clean }];
      const activeLanguage = languageRef.current;

      try {
        const res = await sendAssistantUtterance({
          utterance: clean,
          language: activeLanguage,
          autoDetect: autoDetectLanguage,
          farmerId:
            profile?.farmerId && profile.farmerId !== 'demo-farmer'
              ? profile.farmerId
              : 'default-farmer',
          conversationState: conversationStateRef.current,
          conversationHistory: currentHistory,
          transactions,
          defaultUnit: profile?.defaultUnit || 'Quintal',
          defaultMandi: profile?.defaultMandi || 'Local Mandi',
          clientRequestId: reqId,
          signal: controller.signal,
        });

        // Guard against stale / cancelled requests updating state later
        if (!mountedRef.current || myToken !== requestTokenRef.current || controller.signal.aborted) {
          return false;
        }

        setConversationState(res.nextState);
        setResultCards(Array.isArray(res.cards) ? res.cards : []);
        const replyLang = res.responseLanguage || activeLanguage;
        if (res.detectedLanguage) {
          setDetectedLang(res.detectedLanguage);
        }

        if (res.action) {
          await syncAssistantAction(res.action, res.executedResult);
          if (!mountedRef.current || myToken !== requestTokenRef.current) return false;
        }

        const assistantMsg = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          text: res.reply,
          cards: res.cards || [],
        };
        setMessages((prev) => [...prev, assistantMsg]);

        if (typeof import.meta !== 'undefined' && import.meta.env?.DEV) {
          console.debug('[MandiMitra Voice] AI response received', {
            intent: res.intent,
            responseLanguage: replyLang,
            replyLength: String(res.reply || '').length,
            ttsEnabled: ttsEnabledRef.current,
          });
        }

        const speakOrIdle = (speakOpts) => {
          if (!ttsEnabledRef.current) {
            dispatch({ type: 'SET_IDLE', wakeWordEnabled: wakeWordEnabledRef.current });
            return;
          }
          const started = synth.speak(res.reply, speakOpts);
          if (!started) {
            dispatch({ type: 'SET_IDLE', wakeWordEnabled: wakeWordEnabledRef.current });
          }
        };

        const cAction = res.clientAction;
        if (cAction?.type === 'STOP_SPEAKING') {
          synth.stop();
          dispatch({ type: 'SET_IDLE', wakeWordEnabled: wakeWordEnabledRef.current });
        } else if (cAction?.type === 'SET_LANGUAGE' && cAction.language) {
          selectLanguage(cAction.language);
          speakOrIdle({ force: true, customLang: cAction.language });
        } else if (cAction?.type === 'SET_TTS_RATE' && Number.isFinite(cAction.rate)) {
          updateTtsRate(cAction.rate);
          speakOrIdle({ force: true, customRate: cAction.rate, customLang: replyLang });
        } else {
          speakOrIdle({ force: fromMic, customLang: replyLang });
        }
        return true;
      } catch (err) {
        if (!mountedRef.current || myToken !== requestTokenRef.current || err?.isUserCancel) {
          return false;
        }
        const errMsg = err?.message || 'Unable to process request right now.';
        setAssistantBanner(errMsg);
        setMessages((prev) => [
          ...prev,
          { id: `e-${Date.now()}`, role: 'assistant', text: errMsg },
        ]);
        dispatch({ type: 'SET_ERROR', message: errMsg });
        return false;
      } finally {
        if (mountedRef.current && myToken === requestTokenRef.current) {
          requestAbortRef.current = null;
          setIsThinking(false);
          if (fromMic) {
            speech.reset();
            lastProcessedTranscriptRef.current = '';
          }
        }
      }
    },
    [
      abortInFlightRequest,
      autoDetectLanguage,
      clearControllerTimers,
      profile,
      selectLanguage,
      speech,
      syncAssistantAction,
      synth,
      transactions,
      updateTtsRate,
    ]
  );

  // Trigger bare-wake acknowledgement safely only after a settle debounce so full
  // single-breath commands ("Hey Mitra, how are you?") are never cut off mid-sentence
  useEffect(() => {
    if (bareWakeSettleTimerRef.current) {
      clearTimeout(bareWakeSettleTimerRef.current);
      bareWakeSettleTimerRef.current = null;
    }

    if (
      !wakeWordEnabled ||
      machine.wakePhase !== 'waiting_wake' ||
      speech.status !== 'listening'
    ) {
      return undefined;
    }

    const sample = speech.interimTranscript.trim();
    if (!sample) return undefined;

    const info = extractWakePhrase(sample);
    if (info.woken && !info.stripped) {
      bareWakeSettleTimerRef.current = setTimeout(() => {
        bareWakeSettleTimerRef.current = null;
        if (
          !mountedRef.current ||
          !wakeWordEnabledRef.current ||
          machineRef.current.wakePhase !== 'waiting_wake' ||
          speech.status !== 'listening'
        ) {
          return;
        }
        wakeSilenceRetriesRef.current = 0;
        speech.cancelListening();
        dispatch({
          type: 'WAKE_DETECTED_AWAITING_COMMAND',
          speakingAck: ttsEnabledRef.current,
        });
        if (ttsEnabledRef.current) {
          synth.speak(say12(languageRef.current, 'wakeAckShort'), { force: true });
        } else {
          wakeRearmTimerRef.current = setTimeout(() => {
            wakeRearmTimerRef.current = null;
            if (mountedRef.current) speech.startListening();
          }, 180);
        }
      }, 450);
    }

    return () => {
      if (bareWakeSettleTimerRef.current) {
        clearTimeout(bareWakeSettleTimerRef.current);
        bareWakeSettleTimerRef.current = null;
      }
    };
    // Narrow deps intentionally so unrelated synth renders never reset settle debounce
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wakeWordEnabled, machine.wakePhase, speech.status, speech.interimTranscript]);

  // Process finalized speech results from microphone
  useEffect(() => {
    if (
      speech.status === 'success' &&
      speech.transcript.trim() &&
      speech.transcript !== lastProcessedTranscriptRef.current
    ) {
      lastProcessedTranscriptRef.current = speech.transcript;
      wakeSilenceRetriesRef.current = 0;

      if (wakeWordEnabled && machine.wakePhase === 'waiting_wake') {
        const info = extractWakePhrase(speech.transcript);
        if (!info.woken) {
          // Ambient non-wake speech in wake mode -> ignore and re-arm cleanly
          speech.reset();
          lastProcessedTranscriptRef.current = '';
          wakeRearmTimerRef.current = setTimeout(() => {
            wakeRearmTimerRef.current = null;
            if (
              mountedRef.current &&
              wakeWordEnabledRef.current &&
              machineRef.current.wakePhase === 'waiting_wake'
            ) {
              speech.startListening();
            }
          }, 220);
          return;
        }
        if (!info.stripped) {
          speech.reset();
          lastProcessedTranscriptRef.current = '';
          dispatch({
            type: 'WAKE_DETECTED_AWAITING_COMMAND',
            speakingAck: ttsEnabledRef.current,
          });
          if (ttsEnabledRef.current) {
            synth.speak(say12(languageRef.current, 'wakeAckShort'), { force: true });
          } else {
            wakeRearmTimerRef.current = setTimeout(() => {
              wakeRearmTimerRef.current = null;
              if (mountedRef.current) speech.startListening();
            }, 180);
          }
          return;
        }
        dispatch({ type: 'START_WAKE_WAIT' });
        submitUtterance(info.stripped, { fromMic: true });
        return;
      }

      if (wakeWordEnabled && machine.wakePhase === 'awaiting_command') {
        dispatch({ type: 'START_WAKE_WAIT' });
      }
      submitUtterance(speech.transcript, { fromMic: true });
    }
  }, [machine.wakePhase, speech, submitUtterance, synth, wakeWordEnabled]);

  // Coordinate TTS transitions & wake-word loop without infinite spin
  useEffect(() => {
    const wasSpeaking = prevTtsStatusRef.current === 'speaking';
    const wasThinking = prevThinkingRef.current === true;
    prevTtsStatusRef.current = synth.status;
    prevThinkingRef.current = isThinking;

    if (synth.status === 'speaking' && !wasSpeaking) {
      dispatch({ type: 'START_SPEAKING' });
    } else if (wasSpeaking && synth.status === 'idle' && !isThinking) {
      dispatch({ type: 'FINISH_SPEAKING', wakeWordEnabled });
    }

    if (!wakeWordEnabled || !speech.isSupported || isThinking) return undefined;

    // 1. Bare wake ack finished -> open command listening immediately
    if (
      machine.wakePhase === 'awaiting_command' &&
      wasSpeaking &&
      synth.status === 'idle' &&
      speech.status === 'idle'
    ) {
      const tmr = setTimeout(() => {
        if (mountedRef.current && wakeWordEnabledRef.current) {
          dispatch({ type: 'START_LISTENING', wakeWordEnabled: true });
          speech.startListening();
        }
      }, 200);
      return () => clearTimeout(tmr);
    }

    // 2. Bounded recovery on benign silence/timeout while waiting for wake phrase
    if (machine.wakePhase === 'waiting_wake' && speech.status === 'error') {
      if (speech.errorCode === 'no-speech' || speech.errorCode === 'timeout') {
        if (wakeSilenceRetriesRef.current < 12) {
          wakeSilenceRetriesRef.current += 1;
          const backoffMs = wakeSilenceRetriesRef.current > 4 ? 750 : 380;
          const tmr = setTimeout(() => {
            if (mountedRef.current && wakeWordEnabledRef.current) {
              speech.startListening();
            }
          }, backoffMs);
          return () => clearTimeout(tmr);
        }
      }
      // Fatal hardware/permission/network error -> surface cleanly and stop auto-restart
      toggleWakeWord(false);
      dispatch({ type: 'SET_ERROR', message: speech.errorCode || '' });
      return undefined;
    }

    // 3. After reply finishes (TTS ended or muted request ended) -> re-arm wake listener
    const readyAfterReply =
      (ttsEnabled && wasSpeaking && synth.status === 'idle') ||
      ((!ttsEnabled || !synth.isSupported) && wasThinking && !isThinking);

    if (machine.wakePhase === 'waiting_wake' && readyAfterReply && speech.status === 'idle') {
      const tmr = setTimeout(() => {
        if (mountedRef.current && wakeWordEnabledRef.current) {
          speech.startListening();
        }
      }, 280);
      return () => clearTimeout(tmr);
    }

    return undefined;
  }, [
    isThinking,
    machine.wakePhase,
    speech,
    synth.isSupported,
    synth.status,
    toggleWakeWord,
    ttsEnabled,
    wakeWordEnabled,
  ]);

  // Synchronize mic listening / error states cleanly when not thinking or speaking
  useEffect(() => {
    if (!speech.isSupported) return;
    if (speech.status === 'error' && !wakeWordEnabled) {
      dispatch({ type: 'SET_ERROR', message: speech.errorCode || '' });
    } else if (
      (speech.status === 'listening' || speech.status === 'requesting_permission') &&
      !isThinking &&
      synth.status !== 'speaking'
    ) {
      dispatch({ type: 'START_LISTENING', wakeWordEnabled });
    } else if (speech.status === 'processing' && !isThinking) {
      dispatch({ type: 'START_PROCESSING' });
    }
  }, [speech.isSupported, speech.status, speech.errorCode, isThinking, synth.status, wakeWordEnabled]);

  const handleOrbClick = useCallback(() => {
    setAssistantBanner('');
    synth.unlock?.();
    if (!speech.isSupported) {
      dispatch({ type: 'SET_UNSUPPORTED' });
      return;
    }
    // Interrupt speaking immediately and start fresh listening
    if (synth.status === 'speaking' || synth.status === 'paused') {
      synth.stop();
      clearControllerTimers();
      abortInFlightRequest();
      if (wakeWordEnabledRef.current) {
        dispatch({ type: 'WAKE_DETECTED_AWAITING_COMMAND', speakingAck: false });
      } else {
        dispatch({ type: 'START_LISTENING', wakeWordEnabled: false });
      }
      speech.startListening();
      return;
    }
    if (speech.status === 'listening') {
      speech.stopListening();
      return;
    }
    if (isThinking) {
      // Allow clicking Orb during slow processing to cancel and retry immediately
      cancelAllVoiceActivity({ keepWakeWord: true });
      return;
    }
    if (speech.status === 'requesting_permission') {
      return;
    }
    if (wakeWordEnabledRef.current) {
      dispatch({ type: 'WAKE_DETECTED_AWAITING_COMMAND', speakingAck: false });
    } else {
      dispatch({ type: 'START_LISTENING', wakeWordEnabled: false });
    }
    speech.startListening();
  }, [abortInFlightRequest, cancelAllVoiceActivity, clearControllerTimers, isThinking, speech, synth]);

  const handleInterrupt = useCallback(() => {
    synth.unlock?.();
    clearControllerTimers();
    abortInFlightRequest();
    synth.stop();
    if (speech.status === 'listening') {
      speech.stopListening();
    } else if (speech.isSupported) {
      if (wakeWordEnabledRef.current) {
        dispatch({ type: 'WAKE_DETECTED_AWAITING_COMMAND', speakingAck: false });
      } else {
        dispatch({ type: 'START_LISTENING', wakeWordEnabled: false });
      }
      speech.startListening();
    }
  }, [abortInFlightRequest, clearControllerTimers, speech, synth]);

  const handleToggleWakeWord = useCallback(() => {
    if (wakeWordEnabledRef.current) {
      toggleWakeWord(false);
      wakeSilenceRetriesRef.current = 0;
      clearControllerTimers();
      speech.cancelListening();
      synth.stop();
      dispatch({ type: 'DISABLE_WAKE' });
    } else {
      toggleWakeWord(true);
      wakeSilenceRetriesRef.current = 0;
      dispatch({ type: 'START_WAKE_WAIT' });
      if (speech.isSupported) {
        speech.startListening();
      }
    }
  }, [clearControllerTimers, speech, synth, toggleWakeWord]);

  const resetDraft = useCallback(() => {
    setConversationState((prev) => ({
      ...prev,
      draft: createInitialDraft(profile?.defaultUnit || 'Quintal', profile?.defaultMandi || 'Local Mandi'),
      pendingSlot: null,
      lastModifiedField: null,
    }));
  }, [profile?.defaultMandi, profile?.defaultUnit]);

  const clearConversation = useCallback(() => {
    cancelAllVoiceActivity({ keepWakeWord: true });
    setMessages([]);
    setResultCards([]);
    setAssistantBanner('');
    resetDraft();
  }, [cancelAllVoiceActivity, resetDraft]);

  // Derived authoritative botState (respecting real hardware & audio playback; ERROR overrides SPEAKING)
  const botState = !speech.isSupported
    ? BOT_STATES.UNSUPPORTED
    : machine.botState === BOT_STATES.CANCELLED
    ? BOT_STATES.CANCELLED
    : isThinking || speech.status === 'processing'
    ? BOT_STATES.PROCESSING
    : speech.status === 'error' || Boolean(assistantBanner)
    ? BOT_STATES.ERROR
    : synth.status === 'speaking'
    ? BOT_STATES.SPEAKING
    : speech.status === 'listening' || speech.status === 'requesting_permission'
    ? wakeWordEnabled && machine.wakePhase === 'waiting_wake'
      ? BOT_STATES.WAKE_WORD_LISTENING
      : BOT_STATES.LISTENING
    : wakeWordEnabled && machine.wakePhase === 'awaiting_command'
    ? BOT_STATES.LISTENING
    : wakeWordEnabled && machine.wakePhase === 'waiting_wake'
    ? BOT_STATES.WAKE_WORD_LISTENING
    : BOT_STATES.IDLE;

  return {
    botState,
    wakePhase: machine.wakePhase,
    speech,
    synth,
    analyser,
    messages,
    setMessages,
    detectedLang,
    conversationState,
    resultCards,
    setResultCards,
    assistantBanner,
    isThinking,
    submitUtterance,
    handleOrbClick,
    handleInterrupt,
    handleToggleWakeWord,
    cancelAllVoiceActivity,
    resetDraft,
    clearConversation,
  };
}
