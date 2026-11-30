import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Mic,
  Square,
  Volume2,
  Play,
  Pause,
  FilePlus2,
  RotateCcw,
  CheckCircle2,
  Edit3,
  AlertTriangle,
  WifiOff,
  Send,
  Sparkles,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  LANGUAGES,
  getCropDisplay,
  getStatusDisplay,
  getUnitDisplay,
  t,
} from '../i18n/translations';
import { computeTransactionTotals, formatINR, formatNumberIN } from '../utils/calculations';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { parseVoiceWithBackendOrFallback } from '../utils/voiceParser';
import { ManualEntryModal } from '../components/ManualEntryModal';

const SAMPLE_PROMPTS = {
  hi: {
    crop: ['Maine 20 quintal gehun becha', '10 kilo tamatar', '20 ya 12 quintal gehun'],
    price: ['2200 rupaye', 'Do hazaar rupaye prati quintal'],
    deductions: ['500 rupaye transport ke aur 200 rupaye mandi charge', 'Koi katauti nahi'],
    payment: ['Haan poora paisa mil gaya', '15000 rupaye mile hain (half)', 'Abhi baaki hai'],
    payment_partial: ['15000 rupaye'],
    confirm: ['Haan save kar do'],
  },
  te: {
    crop: ['Nenu 20 quintal godhumalu ammanu', '10 kilo tamata', '20 leka 12 quintal vari'],
    price: ['2200 rupayalu', 'Rendu velu rendu vandalu'],
    deductions: ['500 transport mariyu 200 mandi charge', 'Emi ledu'],
    payment: ['Avunu mottham vachindi', 'Konchem 15000 vachindi', 'Inka baaki undi'],
    payment_partial: ['15000 rupayalu'],
    confirm: ['Avunu save cheyyandi'],
  },
  en: {
    crop: ['I sold 20 quintals of wheat', '100 kg tomatoes', '20 or 12 quintals wheat'],
    price: ['2200 rupees per quintal', '2500 rupees'],
    deductions: ['500 rupees transport and 200 mandi charge', 'No deductions'],
    payment: ['Yes full payment received', 'Part payment 15000 received', 'Payment is pending'],
    payment_partial: ['15000 rupees'],
    confirm: ['Yes confirm and save'],
  },
};

function getSpeechErrorMessage(language, code) {
  switch (code) {
    case 'permission-denied':
      return `${t(language, 'micDeniedTitle')}: ${t(language, 'micDeniedHelp')}`;
    case 'not-found':
      return t(language, 'micNotFound');
    case 'in-use':
      return t(language, 'micInUse');
    case 'no-speech':
      return t(language, 'micNoSpeech');
    case 'network':
      return t(language, 'offlineWarning');
    case 'unsupported':
      return t(language, 'unsupportedVoice');
    case 'unsupported-language':
      return t(language, 'micUnsupportedLang');
    case 'timeout':
      return t(language, 'micTimeout');
    case 'cancelled':
      return t(language, 'micCancelled');
    default:
      return t(language, 'micServiceUnavailable');
  }
}

export function VoiceRecordPage() {
  const {
    language,
    profile,
    ttsEnabled,
    ttsRate,
    ttsVoiceURI,
    isOnline,
    addTransaction,
    showToast,
  } = useApp();
  const navigate = useNavigate();

  const [assistantStarted, setAssistantStarted] = useState(false);
  const [step, setStep] = useState('crop'); // crop | price | deductions | payment | payment_partial | confirm | saved
  const [manualInputText, setManualInputText] = useState('');
  const [errorBanner, setErrorBanner] = useState(null); // { type, message, candidates? }
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const {
    status: micStatus,
    isSupported: speechSupported,
    speechLangCode,
    interimTranscript,
    transcript: recognizedTranscript,
    setTranscript: setRecognizedTranscript,
    errorCode: micErrorCode,
    startListening,
    stopListening,
    cancelListening,
    reset: resetSpeech,
  } = useSpeechRecognition({ lang: language });

  const {
    isSupported: ttsSupported,
    hasMatchingVoice,
    matchedVoice,
    status: ttsStatus,
    autoplayBlocked,
    setAutoplayBlocked,
    unlock: unlockTTS,
    speak,
    pause: pauseTTS,
    resume: resumeTTS,
    stop: stopTTS,
  } = useSpeechSynthesis({
    lang: language,
    enabled: ttsEnabled,
    rate: ttsRate,
    voiceURI: ttsVoiceURI,
  });

  const [draft, setDraft] = useState({
    cropName: '',
    quantity: 0,
    unit: profile?.defaultUnit || 'Quintal',
    pricePerUnit: 0,
    transportCharge: 0,
    mandiFee: 0,
    hammaliCharge: 0,
    otherDeduction: 0,
    paymentStatus: 'Fully Paid',
    amountReceived: 0,
    manualAmountOverride: false,
    mandiName: profile?.defaultMandi || 'Local Mandi',
  });

  const [savedTx, setSavedTx] = useState(null);
  const langInfo = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0];

  const computed = useMemo(() => {
    const deductions = [
      { type: 'transport', label: 'Transport Charges', amount: Number(draft.transportCharge) || 0 },
      { type: 'mandiFee', label: 'Mandi Fee', amount: Number(draft.mandiFee) || 0 },
      { type: 'hammali', label: 'Hammali / Labour', amount: Number(draft.hammaliCharge) || 0 },
      { type: 'other', label: 'Other Deductions', amount: Number(draft.otherDeduction) || 0 },
    ].filter((d) => d.amount > 0);

    return computeTransactionTotals({
      quantity: draft.quantity,
      pricePerUnit: draft.pricePerUnit,
      deductions,
      paymentStatus: draft.paymentStatus,
      amountReceived: draft.amountReceived,
      manualAmountOverride: draft.manualAmountOverride,
    });
  }, [draft]);

  const currentPrompt = useMemo(() => {
    const unitLabel = getUnitDisplay(draft.unit || 'Quintal', language);
    if (step === 'crop') return t(language, 'step1Prompt');
    if (step === 'price') return t(language, 'step2Prompt', { unit: unitLabel });
    if (step === 'deductions') return t(language, 'step3Prompt');
    if (step === 'payment') return t(language, 'step4Prompt');
    if (step === 'payment_partial') return t(language, 'step4PartialPrompt');
    if (step === 'confirm') {
      return t(language, 'step5Prompt', {
        gross: formatNumberIN(computed.grossAmount),
        deductions: formatNumberIN(computed.totalDeductions),
        net: formatNumberIN(computed.netAmount),
      });
    }
    return t(language, 'savedVoiceMsg');
  }, [step, draft.unit, language, computed]);

  const lastAutoSpokenRef = useRef('');

  // Speak step prompts aloud automatically once the assistant is active (never cancels synchronous click speech)
  useEffect(() => {
    if (!assistantStarted || !ttsEnabled) return;
    const key = `${step}:${language}:${currentPrompt}`;
    if (lastAutoSpokenRef.current === key) return;
    lastAutoSpokenRef.current = key;
    speak(currentPrompt);
  }, [assistantStarted, step, language, currentPrompt, ttsEnabled, speak]);

  useEffect(() => {
    return () => {
      stopTTS();
    };
  }, [stopTTS]);

  const handleStartAssistant = () => {
    unlockTTS();
    lastAutoSpokenRef.current = `${step}:${language}:${currentPrompt}`;
    setAssistantStarted(true);
    setAutoplayBlocked(false);
    speak(currentPrompt, { force: true });
  };

  const stepIndex =
    step === 'crop'
      ? 1
      : step === 'price'
      ? 2
      : step === 'deductions'
      ? 3
      : step === 'payment' || step === 'payment_partial'
      ? 4
      : 5;

  const speakFeedback = (msg) => {
    if (ttsEnabled) {
      speak(msg);
    }
  };

  const handleConfirmAndSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    const deductions = [
      { type: 'transport', label: 'Transport Charges', amount: Number(draft.transportCharge) || 0 },
      { type: 'mandiFee', label: 'Mandi Fee', amount: Number(draft.mandiFee) || 0 },
      { type: 'hammali', label: 'Hammali / Labour', amount: Number(draft.hammaliCharge) || 0 },
      { type: 'other', label: 'Other Deductions', amount: Number(draft.otherDeduction) || 0 },
    ].filter((d) => d.amount > 0);

    try {
      const saved = await addTransaction({
        cropName: draft.cropName,
        quantity: draft.quantity,
        unit: draft.unit,
        pricePerUnit: draft.pricePerUnit,
        deductions,
        paymentStatus: computed.paymentStatus,
        amountReceived: computed.amountReceived,
        mandiName: draft.mandiName,
        transactionDate: new Date().toISOString(),
      });
      setSavedTx(saved);
      setStep('saved');
      resetSpeech();
      showToast(t(language, 'savedVoiceMsg'));
      speakFeedback(t(language, 'savedVoiceMsg'));
    } catch (err) {
      const msg = err?.message || 'Failed to save transaction.';
      setErrorBanner({
        type: 'save_error',
        message: msg,
      });
      speakFeedback(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const processTranscript = async (text) => {
    if (isExtracting) return;
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      const msg = t(language, 'errNoise');
      setErrorBanner({ type: 'noise', message: msg });
      speakFeedback(msg);
      return;
    }

    setAssistantStarted(true);
    setErrorBanner(null);
    setIsExtracting(true);

    try {
      const parsed = await parseVoiceWithBackendOrFallback(cleanText, language, step);

      if (!parsed.ok) {
        if (parsed.reason === 'ambiguous_qty' && parsed.candidates?.length >= 2) {
          const unitLabel = getUnitDisplay(parsed.unit || draft.unit, language);
          const msg = t(language, 'errUnclearQty', {
            a: parsed.candidates[0],
            b: parsed.candidates[1],
            unit: unitLabel,
          });
          setErrorBanner({
            type: 'ambiguous_qty',
            message: msg,
            candidates: parsed.candidates,
            cropName: parsed.cropName,
            unit: parsed.unit,
          });
          speakFeedback(msg);
          return;
        }

        if (parsed.reason === 'unclear_price') {
          const msg = t(language, 'errUnclearPrice', {
            unit: getUnitDisplay(draft.unit, language),
          });
          setErrorBanner({ type: 'unclear_price', message: msg });
          speakFeedback(msg);
          return;
        }

        if (parsed.reason === 'unclear_payment') {
          const msg = t(language, 'errUnclearPayment');
          setErrorBanner({ type: 'unclear_payment', message: msg });
          speakFeedback(msg);
          return;
        }

        const noiseMsg = t(language, 'errNoise');
        setErrorBanner({ type: 'noise', message: noiseMsg });
        speakFeedback(noiseMsg);
        return;
      }

      if (step === 'crop') {
        const nextCrop = parsed.cropName || draft.cropName;
        const nextQty =
          parsed.quantity && parsed.quantity > 0 ? parsed.quantity : draft.quantity;
        const nextUnit = parsed.unit || draft.unit || 'Quintal';

        if (!nextCrop && nextQty > 0) {
          setDraft((prev) => ({ ...prev, quantity: nextQty, unit: nextUnit }));
          const msg = t(language, 'errMissingCrop');
          setErrorBanner({ type: 'missing_crop', message: msg });
          speakFeedback(msg);
          return;
        }

        if (nextCrop && (!nextQty || nextQty <= 0)) {
          setDraft((prev) => ({ ...prev, cropName: nextCrop, unit: nextUnit }));
          const msg = t(language, 'errMissingQty', {
            crop: getCropDisplay(nextCrop, language),
          });
          setErrorBanner({ type: 'missing_qty', message: msg });
          speakFeedback(msg);
          return;
        }

        if (!nextCrop || !nextQty || nextQty <= 0) {
          const msg = t(language, 'errNoise');
          setErrorBanner({ type: 'noise', message: msg });
          speakFeedback(msg);
          return;
        }

        setDraft((prev) => ({
          ...prev,
          cropName: nextCrop,
          quantity: nextQty,
          unit: nextUnit,
        }));
        resetSpeech();
        setStep('price');
        return;
      }

      if (step === 'price') {
        if (!parsed.pricePerUnit || parsed.pricePerUnit <= 0) {
          const msg = t(language, 'errUnclearPrice', {
            unit: getUnitDisplay(draft.unit, language),
          });
          setErrorBanner({ type: 'unclear_price', message: msg });
          speakFeedback(msg);
          return;
        }
        setDraft((prev) => ({
          ...prev,
          pricePerUnit: parsed.pricePerUnit,
        }));
        resetSpeech();
        setStep('deductions');
        return;
      }

      if (step === 'deductions') {
        setDraft((prev) => ({
          ...prev,
          transportCharge: Math.max(0, Number(parsed.transportCharge) || 0),
          mandiFee: Math.max(0, Number(parsed.mandiFee) || 0),
          hammaliCharge: Math.max(0, Number(parsed.hammaliCharge) || 0),
          otherDeduction: Math.max(0, Number(parsed.otherDeduction) || 0),
        }));
        resetSpeech();
        setStep('payment');
        return;
      }

      if (step === 'payment') {
        const netBeforePayment = Math.max(0, computed.grossAmount - computed.totalDeductions);
        if (parsed.paymentStatus === 'Fully Paid') {
          setDraft((prev) => ({
            ...prev,
            paymentStatus: 'Fully Paid',
            manualAmountOverride: false,
          }));
          resetSpeech();
          setStep('confirm');
        } else if (parsed.paymentStatus === 'Pending') {
          setDraft((prev) => ({
            ...prev,
            paymentStatus: 'Pending',
            amountReceived: 0,
            manualAmountOverride: false,
          }));
          resetSpeech();
          setStep('confirm');
        } else if (parsed.paymentStatus === 'Partially Paid') {
          if (parsed.amountReceived !== null && parsed.amountReceived !== undefined) {
            if (parsed.amountReceived > netBeforePayment) {
              const msg = t(language, 'validationReceivedExceeds');
              setErrorBanner({ type: 'unclear_payment', message: msg });
              speakFeedback(msg);
              return;
            }
            setDraft((prev) => ({
              ...prev,
              paymentStatus: 'Partially Paid',
              amountReceived: parsed.amountReceived,
              manualAmountOverride: true,
            }));
            resetSpeech();
            setStep('confirm');
          } else {
            setDraft((prev) => ({
              ...prev,
              paymentStatus: 'Partially Paid',
              manualAmountOverride: true,
            }));
            resetSpeech();
            setStep('payment_partial');
          }
        }
        return;
      }

      if (step === 'payment_partial') {
        const received = Math.max(0, Number(parsed.amountReceived) || 0);
        const netBeforePayment = Math.max(0, computed.grossAmount - computed.totalDeductions);
        if (received > netBeforePayment) {
          const msg = t(language, 'validationReceivedExceeds');
          setErrorBanner({ type: 'unclear_payment', message: msg });
          speakFeedback(msg);
          return;
        }
        setDraft((prev) => ({
          ...prev,
          paymentStatus: 'Partially Paid',
          amountReceived: received,
          manualAmountOverride: true,
        }));
        resetSpeech();
        setStep('confirm');
        return;
      }

      if (step === 'confirm') {
        if (parsed.action === 'confirm') {
          await handleConfirmAndSave();
        } else if (parsed.action === 'edit') {
          setManualModalOpen(true);
        }
      }
    } finally {
      setIsExtracting(false);
    }
  };

  const handleMicClick = () => {
    setErrorBanner(null);
    setAssistantStarted(true);
    stopTTS();
    if (micStatus === 'listening') {
      stopListening();
      return;
    }
    if (micStatus === 'requesting_permission' || micStatus === 'processing') {
      return;
    }
    startListening();
  };

  const handleRestart = () => {
    resetSpeech();
    stopTTS();
    lastAutoSpokenRef.current = '';
    setStep('crop');
    setManualInputText('');
    setErrorBanner(null);
    setSavedTx(null);
    setDraft({
      cropName: '',
      quantity: 0,
      unit: profile?.defaultUnit || 'Quintal',
      pricePerUnit: 0,
      transportCharge: 0,
      mandiFee: 0,
      hammaliCharge: 0,
      otherDeduction: 0,
      paymentStatus: 'Fully Paid',
      amountReceived: 0,
      manualAmountOverride: false,
      mandiName: profile?.defaultMandi || 'Local Mandi',
    });
  };

  const handleManualModalSave = async (data) => {
    const saved = await addTransaction(data);
    setManualModalOpen(false);
    setSavedTx(saved);
    setStep('saved');
    resetSpeech();
    showToast(t(language, 'savedVoiceMsg'));
    speakFeedback(t(language, 'savedVoiceMsg'));
  };

  const samples = SAMPLE_PROMPTS[language]?.[step] || SAMPLE_PROMPTS.en[step] || [];

  const isListening = micStatus === 'listening';
  const isRequestingPermission = micStatus === 'requesting_permission';
  const isProcessing = micStatus === 'processing' || isExtracting;
  const isMicSuccess = micStatus === 'success';
  const isMicError = micStatus === 'error';

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      {/* Top Progress Header */}
      <div className="bg-white rounded-3xl p-4 sm:p-5 shadow-card border border-gray-100">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-extrabold text-[#14532D]">
              {t(language, 'voiceTitle')}
            </h1>
            <p className="text-xs text-gray-500">{t(language, 'voiceSubtitle')}</p>
          </div>
          <div className="flex items-center gap-2">
            <span
              title={speechLangCode}
              className="px-3 py-1 rounded-full bg-[#F0FDF4] text-[#14532D] border border-[#22C55E]/40 text-xs font-bold"
            >
              {langInfo.nativeName} ({speechLangCode})
            </span>
            <button
              type="button"
              onClick={handleRestart}
              className="p-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700"
              title={t(language, 'restartFlow')}
              aria-label={t(language, 'restartFlow')}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 5-step progress bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs font-bold text-gray-500 mb-1.5">
            <span>
              {t(language, 'stepLabel')} {stepIndex} {t(language, 'ofLabel')} 5
            </span>
            <span className="text-[#14532D]">{Math.round((stepIndex / 5) * 100)}%</span>
          </div>
          <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#22C55E] rounded-full transition-all duration-300"
              style={{ width: `${(stepIndex / 5) * 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* Start Assistant Banner (unlocks browser SpeechSynthesis cleanly on click) */}
      {!assistantStarted && step === 'crop' && (
        <div className="bg-[#F0FDF4] border-2 border-[#22C55E] rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#14532D] text-[#FACC15] flex items-center justify-center shrink-0">
              <Volume2 className="w-6 h-6" />
            </div>
            <div>
              <p className="text-sm font-extrabold text-[#14532D]">
                {t(language, 'startAssistant')}
              </p>
              <p className="text-xs text-gray-600">{t(language, 'startAssistantDesc')}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleStartAssistant}
            className="w-full sm:w-auto px-5 py-3 rounded-2xl bg-[#14532D] hover:bg-[#166534] text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm transition shrink-0"
          >
            <Play className="w-4 h-4 text-[#FACC15]" />
            <span>{t(language, 'startAssistant')}</span>
          </button>
        </div>
      )}

      {/* TTS Compatibility / Autoplay / Settings Notices */}
      {!ttsSupported && (
        <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3.5 text-xs text-blue-900 font-medium">
          {t(language, 'ttsUnsupported')}
        </div>
      )}

      {ttsSupported && !ttsEnabled && (
        <div className="bg-gray-100 border border-gray-200 rounded-2xl p-3 text-xs text-gray-700 font-medium">
          {t(language, 'ttsDisabledNote')}
        </div>
      )}

      {ttsSupported && ttsEnabled && !hasMatchingVoice && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900 font-medium">
          {t(language, 'noVoiceForLang', { lang: langInfo.nativeName })}
        </div>
      )}

      {autoplayBlocked && (
        <div
          role="alert"
          className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950 font-bold"
        >
          <span>{t(language, 'autoplayBlockedMsg')}</span>
          <button
            type="button"
            onClick={handleStartAssistant}
            className="px-3 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-bold inline-flex items-center gap-1"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{t(language, 'playVoice')}</span>
          </button>
        </div>
      )}

      {/* Offline / Unsupported SpeechRecognition Warnings */}
      {!isOnline && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-sm text-amber-900">
          <WifiOff className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-bold">{t(language, 'offlineWarning')}</p>
            <button
              type="button"
              onClick={() => setManualModalOpen(true)}
              className="mt-2 px-3 py-1.5 rounded-xl bg-amber-700 text-white text-xs font-bold"
            >
              {t(language, 'switchToManual')}
            </button>
          </div>
        </div>
      )}

      {!speechSupported && (
        <div
          role="alert"
          className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-xs sm:text-sm text-blue-900 font-medium flex flex-col gap-2"
        >
          <span>{t(language, 'unsupportedVoice')}</span>
          <div>
            <button
              type="button"
              onClick={() => setManualModalOpen(true)}
              className="px-3.5 py-1.5 rounded-xl bg-[#14532D] text-white text-xs font-bold"
            >
              {t(language, 'switchToManual')}
            </button>
          </div>
        </div>
      )}

      {/* Assistant Prompt Bubble with Play / Pause / Resume / Stop Controls */}
      {step !== 'saved' && (
        <div className="bg-[#14532D] text-white rounded-3xl p-5 shadow-card space-y-3">
          <div className="flex items-start justify-between gap-3">
            <p className="text-base sm:text-lg font-bold leading-relaxed">
              “{currentPrompt}”
            </p>
            <button
              type="button"
              onClick={() => {
                setAssistantStarted(true);
                speak(currentPrompt, { force: true });
              }}
              className="p-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-[#FACC15] shrink-0"
              title={t(language, 'replayVoice')}
              aria-label={t(language, 'replayVoice')}
            >
              <Volume2 className="w-5 h-5" />
            </button>
          </div>

          {/* TTS Playback Controls: Play / Pause / Resume / Stop */}
          {ttsSupported && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setAssistantStarted(true);
                  speak(currentPrompt, { force: true });
                }}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>{t(language, 'playVoice')}</span>
              </button>

              {ttsStatus === 'speaking' && (
                <button
                  type="button"
                  onClick={pauseTTS}
                  className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Pause className="w-3.5 h-3.5 text-[#FACC15]" />
                  <span>{t(language, 'pauseVoice')}</span>
                </button>
              )}

              {ttsStatus === 'paused' && (
                <button
                  type="button"
                  onClick={resumeTTS}
                  className="px-3 py-1.5 rounded-xl bg-[#22C55E] text-[#14532D] text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t(language, 'resumeVoice')}</span>
                </button>
              )}

              {(ttsStatus === 'speaking' || ttsStatus === 'paused') && (
                <button
                  type="button"
                  onClick={stopTTS}
                  className="px-3 py-1.5 rounded-xl bg-red-500/30 hover:bg-red-500/45 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Square className="w-3 h-3" />
                  <span>{t(language, 'stopVoice')}</span>
                </button>
              )}

              <span className="text-[11px] text-green-200 ml-auto">
                {ttsStatus === 'speaking'
                  ? t(language, 'speakingNow')
                  : ttsStatus === 'paused'
                  ? t(language, 'speechPaused')
                  : matchedVoice
                  ? matchedVoice.name
                  : speechLangCode}
              </span>
            </div>
          )}

          {/* Captured Live Context Chips */}
          {(draft.cropName || draft.quantity > 0 || draft.pricePerUnit > 0 || computed.totalDeductions > 0) && (
            <div className="pt-3 border-t border-white/15 flex flex-wrap gap-2 text-xs">
              {(draft.cropName || draft.quantity > 0) && (
                <span className="px-3 py-1 rounded-full bg-white/15 font-semibold">
                  {draft.cropName ? getCropDisplay(draft.cropName, language) : '?'} •{' '}
                  {draft.quantity > 0
                    ? `${formatNumberIN(draft.quantity)} ${getUnitDisplay(draft.unit, language)}`
                    : '?'}
                </span>
              )}
              {draft.pricePerUnit > 0 && (
                <span className="px-3 py-1 rounded-full bg-white/15 font-semibold">
                  {formatINR(draft.pricePerUnit)} / {getUnitDisplay(draft.unit, language)} ={' '}
                  {formatINR(computed.grossAmount)}
                </span>
              )}
              {computed.totalDeductions > 0 && (
                <span className="px-3 py-1 rounded-full bg-rose-500/30 font-semibold">
                  {t(language, 'deductions')}: -{formatINR(computed.totalDeductions)}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Microphone Error State Banner */}
      {isMicError && micErrorCode && (
        <div
          role="alert"
          className="bg-red-50 border-2 border-red-200 rounded-3xl p-4 space-y-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
            <p className="text-sm font-bold text-red-950">
              {getSpeechErrorMessage(language, micErrorCode)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 pl-8">
            <button
              type="button"
              onClick={handleMicClick}
              className="px-4 py-2 rounded-xl bg-[#14532D] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{t(language, 'retryRecording')}</span>
            </button>
            <button
              type="button"
              onClick={() => setManualModalOpen(true)}
              className="px-4 py-2 rounded-xl bg-white border border-gray-300 text-gray-800 text-xs font-bold"
            >
              {t(language, 'switchToManual')}
            </button>
          </div>
        </div>
      )}

      {/* NLP Clarification / Error Banner */}
      {errorBanner && (
        <div
          role="alert"
          className="bg-amber-50 border-2 border-amber-300 rounded-3xl p-4 space-y-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <p className="text-sm font-bold text-amber-950">{errorBanner.message}</p>
          </div>

          {errorBanner.type === 'ambiguous_qty' && errorBanner.candidates && (
            <div className="flex flex-wrap gap-2 pl-8">
              {errorBanner.candidates.map((cand) => (
                <button
                  key={cand}
                  type="button"
                  onClick={() => {
                    const resolvedCrop = errorBanner.cropName || draft.cropName;
                    setDraft((prev) => ({
                      ...prev,
                      cropName: resolvedCrop,
                      quantity: cand,
                      unit: errorBanner.unit || prev.unit || 'Quintal',
                    }));
                    setErrorBanner(null);
                    resetSpeech();
                    if (resolvedCrop) {
                      setStep('price');
                    } else {
                      const msg = t(language, 'errMissingCrop');
                      setErrorBanner({ type: 'missing_crop', message: msg });
                      speakFeedback(msg);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[#14532D] text-white text-sm font-bold hover:bg-[#166534]"
                >
                  {cand} {getUnitDisplay(errorBanner.unit || draft.unit, language)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Step 5: Confirmation Summary OR Saved Screen OR Active Voice Mic Interface */}
      {step === 'saved' && savedTx ? (
        <div className="bg-white rounded-3xl p-7 shadow-card border border-green-200 text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-[#DCFCE7] text-[#16A34A] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-10 h-10" />
          </div>
          <h2 className="text-xl font-extrabold text-[#14532D]">
            {t(language, 'savedVoiceMsg')}
          </h2>
          <p className="text-sm text-gray-600">
            {getCropDisplay(savedTx.cropName, language)} • {formatNumberIN(savedTx.quantity)}{' '}
            {getUnitDisplay(savedTx.unit, language)} •{' '}
            <strong className="text-[#14532D]">{formatINR(savedTx.netAmount)}</strong>
          </p>
          <div className="flex flex-wrap gap-3 justify-center pt-2">
            <button
              type="button"
              onClick={() => navigate(`/transactions/${savedTx.id}`)}
              className="px-5 py-3 rounded-2xl bg-[#14532D] text-white font-bold text-sm"
            >
              {t(language, 'viewDetails')}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="px-5 py-3 rounded-2xl bg-[#F0FDF4] text-[#14532D] border border-[#22C55E] font-bold text-sm"
            >
              {t(language, 'recordNewSale')}
            </button>
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="px-5 py-3 rounded-2xl border border-gray-200 text-gray-700 font-bold text-sm"
            >
              {t(language, 'navHome')}
            </button>
          </div>
        </div>
      ) : step === 'confirm' ? (
        <div className="bg-white rounded-3xl p-6 shadow-card border border-gray-100 space-y-4">
          <h2 className="text-lg font-extrabold text-[#14532D]">
            {t(language, 'transactionSummary')}
          </h2>

          <div className="divide-y divide-gray-100 text-sm">
            <div className="py-2.5 flex justify-between">
              <span className="text-gray-500">{t(language, 'crop')}</span>
              <span className="font-bold text-[#14532D]">
                {getCropDisplay(draft.cropName || 'Wheat', language)}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-gray-500">{t(language, 'quantity')}</span>
              <span className="font-bold">
                {formatNumberIN(draft.quantity)} {getUnitDisplay(draft.unit, language)}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-gray-500">{t(language, 'pricePerUnit')}</span>
              <span className="font-bold">{formatINR(draft.pricePerUnit)}</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-gray-500">{t(language, 'grossAmount')}</span>
              <span className="font-bold">{formatINR(computed.grossAmount)}</span>
            </div>
            {draft.transportCharge > 0 && (
              <div className="py-2.5 flex justify-between text-rose-700">
                <span>{t(language, 'transportCharges')}</span>
                <span className="font-semibold">-{formatINR(draft.transportCharge)}</span>
              </div>
            )}
            {draft.mandiFee > 0 && (
              <div className="py-2.5 flex justify-between text-rose-700">
                <span>{t(language, 'mandiCharges')}</span>
                <span className="font-semibold">-{formatINR(draft.mandiFee)}</span>
              </div>
            )}
            {draft.hammaliCharge > 0 && (
              <div className="py-2.5 flex justify-between text-rose-700">
                <span>{t(language, 'hammaliCharges')}</span>
                <span className="font-semibold">-{formatINR(draft.hammaliCharge)}</span>
              </div>
            )}
            {draft.otherDeduction > 0 && (
              <div className="py-2.5 flex justify-between text-rose-700">
                <span>{t(language, 'otherCharges')}</span>
                <span className="font-semibold">-{formatINR(draft.otherDeduction)}</span>
              </div>
            )}
            <div className="py-2.5 flex justify-between">
              <span className="text-gray-500">{t(language, 'totalDeductions')}</span>
              <span className="font-bold text-rose-700">
                -{formatINR(computed.totalDeductions)}
              </span>
            </div>
            <div className="py-3 flex justify-between text-base bg-[#F0FDF4] px-3 rounded-xl my-1">
              <span className="font-extrabold text-[#14532D]">{t(language, 'netAmount')}</span>
              <span className="font-extrabold text-[#14532D]">
                {formatINR(computed.netAmount)}
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-gray-500">{t(language, 'paymentStatus')}</span>
              <span className="font-bold">{getStatusDisplay(computed.paymentStatus, language)}</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-gray-500">{t(language, 'amountReceived')}</span>
              <span className="font-bold text-green-700">{formatINR(computed.amountReceived)}</span>
            </div>
            <div className="py-2.5 flex justify-between text-amber-800">
              <span>{t(language, 'outstandingAmount')}</span>
              <span className="font-bold">{formatINR(computed.outstandingAmount)}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={handleConfirmAndSave}
              className="py-4 px-4 rounded-2xl bg-[#22C55E] hover:bg-[#16A34A] text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition disabled:opacity-60"
            >
              <CheckCircle2 className="w-5 h-5" />
              <span>{t(language, 'confirmAndSave')}</span>
            </button>
            <button
              type="button"
              onClick={() => setManualModalOpen(true)}
              className="py-4 px-4 rounded-2xl border-2 border-[#14532D] text-[#14532D] hover:bg-[#F0FDF4] font-bold text-sm flex items-center justify-center gap-2 transition"
            >
              <Edit3 className="w-5 h-5" />
              <span>{t(language, 'editDetails')}</span>
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="py-4 px-4 rounded-2xl border border-gray-200 text-gray-700 hover:bg-gray-50 font-bold text-sm flex items-center justify-center gap-2 transition"
            >
              <X className="w-5 h-5" />
              <span>{t(language, 'cancel')}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Active Voice Microphone Panel */
        <div
          data-mic-state={micStatus}
          className="bg-white rounded-3xl p-6 shadow-card border border-gray-100 flex flex-col items-center text-center"
        >
          {/* Microphone Button with distinct visual appearance per state */}
          <div className="relative my-3">
            {isListening && (
              <span className="absolute -inset-4 rounded-full bg-[#22C55E]/30 animate-pulse-ring" />
            )}
            <button
              type="button"
              onClick={handleMicClick}
              disabled={isRequestingPermission || isProcessing}
              aria-label={isListening ? t(language, 'stopRecording') : t(language, 'tapMicToSpeak')}
              className={`relative w-28 h-28 rounded-full flex items-center justify-center shadow-mic-glow transition active:scale-95 disabled:opacity-80 ${
                isListening
                  ? 'bg-red-600 hover:bg-red-700 text-white'
                  : isRequestingPermission
                  ? 'bg-amber-500 text-white'
                  : isProcessing
                  ? 'bg-[#14532D] text-[#FACC15]'
                  : isMicError
                  ? 'bg-rose-600 hover:bg-rose-700 text-white'
                  : 'bg-[#22C55E] hover:bg-[#16A34A] text-white'
              }`}
            >
              {isRequestingPermission || isProcessing ? (
                <Loader2 className="w-11 h-11 animate-spin" />
              ) : isListening ? (
                <Square className="w-10 h-10" />
              ) : (
                <Mic className="w-12 h-12" />
              )}
            </button>
          </div>

          {/* State Feedback Label */}
          {isRequestingPermission && (
            <div className="space-y-2 mt-2">
              <p className="text-sm font-bold text-amber-700">
                {t(language, 'requestingPermission')}
              </p>
              <button
                type="button"
                onClick={cancelListening}
                className="px-4 py-1.5 rounded-full bg-gray-100 text-gray-700 text-xs font-bold"
              >
                {t(language, 'cancelRecording')}
              </button>
            </div>
          )}

          {isListening && (
            <div className="space-y-2 mt-2">
              <div className="flex items-center justify-center gap-1.5 h-6">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <span
                    key={idx}
                    className="w-1.5 h-5 bg-[#22C55E] rounded-full animate-wave-bar"
                    style={{ animationDelay: `${idx * 120}ms` }}
                  />
                ))}
              </div>
              <p className="text-sm font-bold text-red-600">{t(language, 'listening')}</p>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={stopListening}
                  className="px-4 py-1.5 rounded-full bg-red-50 text-red-700 text-xs font-bold border border-red-200"
                >
                  {t(language, 'stopRecording')}
                </button>
                <button
                  type="button"
                  onClick={cancelListening}
                  className="px-4 py-1.5 rounded-full bg-gray-100 text-gray-700 text-xs font-bold"
                >
                  {t(language, 'cancelRecording')}
                </button>
              </div>
            </div>
          )}

          {isProcessing && (
            <p className="text-sm font-bold text-[#14532D] mt-2">
              {t(language, 'processingVoice')}
            </p>
          )}

          {micStatus === 'idle' && (
            <p className="text-sm font-bold text-[#14532D] mt-2">
              {t(language, 'tapMicToSpeak')}
            </p>
          )}

          {/* Live Interim Speech Preview */}
          {isListening && interimTranscript && (
            <div className="w-full mt-4 p-3.5 rounded-2xl bg-[#F8FAF5] border border-gray-200 text-left">
              <span className="text-[11px] font-bold uppercase tracking-wider text-gray-400 block">
                {t(language, 'liveSpeech')}
              </span>
              <p className="text-sm font-semibold text-[#1F2937] mt-1">
                {interimTranscript}
              </p>
            </div>
          )}

          {/* Success State: Editable Recognized Sentence + Process / Retry */}
          {isMicSuccess && (
            <div className="w-full mt-5 p-4 rounded-2xl bg-[#F0FDF4] border-2 border-[#22C55E] text-left space-y-3">
              <label
                htmlFor="recognized-sentence-input"
                className="text-xs font-bold text-[#14532D] block"
              >
                {t(language, 'recognizedSuccess')}
              </label>
              <input
                id="recognized-sentence-input"
                type="text"
                value={recognizedTranscript}
                onChange={(e) => setRecognizedTranscript(e.target.value)}
                placeholder={t(language, 'editRecognizedHint')}
                className="w-full rounded-xl border border-green-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => processTranscript(recognizedTranscript)}
                  disabled={!recognizedTranscript.trim() || isExtracting}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#14532D] hover:bg-[#166534] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Send className="w-4 h-4" />
                  <span>{t(language, 'processVoiceBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleMicClick}
                  className="py-2.5 px-4 rounded-xl bg-white border border-gray-300 text-gray-800 text-sm font-bold inline-flex items-center justify-center gap-1.5 hover:bg-gray-50"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{t(language, 'retryRecording')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Quick Action Buttons for Deductions / Payment Steps */}
          {step === 'deductions' && (
            <button
              type="button"
              onClick={() => processTranscript('no deductions')}
              className="mt-4 px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-xs font-bold text-gray-800"
            >
              {t(language, 'noDeductionsBtn')}
            </button>
          )}

          {step === 'payment' && (
            <div className="mt-4 grid grid-cols-3 gap-2 w-full">
              <button
                type="button"
                onClick={() => processTranscript('yes full payment received')}
                className="py-2.5 px-2 rounded-xl bg-[#F0FDF4] border border-[#22C55E] text-[#14532D] text-xs font-bold"
              >
                {t(language, 'fullyPaidBtn')}
              </button>
              <button
                type="button"
                onClick={() => processTranscript('partial payment')}
                className="py-2.5 px-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold"
              >
                {t(language, 'partialPaidBtn')}
              </button>
              <button
                type="button"
                onClick={() => processTranscript('payment pending')}
                className="py-2.5 px-2 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold"
              >
                {t(language, 'pendingBtn')}
              </button>
            </div>
          )}

          {/* Direct Text Input Fallback */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualInputText.trim()) {
                processTranscript(manualInputText);
                setManualInputText('');
              }
            }}
            className="w-full mt-5 flex gap-2"
          >
            <input
              type="text"
              value={manualInputText}
              onChange={(e) => setManualInputText(e.target.value)}
              placeholder={t(language, 'typeOrSpeakPlaceholder')}
              className="flex-1 rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-[#14532D] text-white text-sm font-bold flex items-center gap-1.5"
            >
              <Send className="w-4 h-4" />
              <span>{t(language, 'processVoiceBtn')}</span>
            </button>
          </form>

          {samples.length > 0 && (
            <div className="w-full mt-5 pt-4 border-t border-gray-100 text-left">
              <p className="text-xs font-bold text-gray-500 flex items-center gap-1.5 mb-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-600" />
                <span>{t(language, 'trySampleVoice')}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {samples.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => processTranscript(sample)}
                    className="text-xs font-semibold px-3 py-1.5 rounded-full bg-[#F8FAF5] hover:bg-[#DCFCE7] border border-gray-200 text-[#14532D] transition"
                  >
                    “{sample}”
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => setManualModalOpen(true)}
            className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#14532D] hover:underline"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>{t(language, 'switchToManual')}</span>
          </button>
        </div>
      )}

      <ManualEntryModal
        open={manualModalOpen}
        initialData={{
          cropName: draft.cropName || 'Wheat',
          quantity: draft.quantity || '',
          unit: draft.unit || 'Quintal',
          pricePerUnit: draft.pricePerUnit || '',
          transportCharge: draft.transportCharge || '',
          mandiFee: draft.mandiFee || '',
          hammaliCharge: draft.hammaliCharge || '',
          otherDeduction: draft.otherDeduction || '',
          paymentStatus: computed.paymentStatus,
          amountReceived: computed.amountReceived,
          mandiName: draft.mandiName,
        }}
        title={step === 'confirm' ? t(language, 'editDetails') : t(language, 'manualEntry')}
        onClose={() => setManualModalOpen(false)}
        onSave={handleManualModalSave}
      />
    </div>
  );
}
