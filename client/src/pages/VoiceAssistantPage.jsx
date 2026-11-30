import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Square,
  Send,
  Sparkles,
  Trash2,
  FilePlus2,
  Edit3,
  CheckCircle2,
  X,
  Radio,
  ShieldCheck,
  AlertTriangle,
  RefreshCw,
  SlidersHorizontal,
  MessageSquare,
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
import { useVoiceController } from '../hooks/useVoiceController';
import { VoiceOrb } from '../components/VoiceOrb';
import { Logo } from '../components/Logo';
import { ManualEntryModal } from '../components/ManualEntryModal';
import { TransactionCard } from '../components/TransactionCard';

const QUICK_SUGGESTIONS = {
  hi: [
    'नमस्ते, आप कैसे हैं?',
    'एक मज़ेदार चुटकुला सुनाओ',
    'मैंने 20 क्विंटल गेहूं बेचा',
    'मेरी कुल कमाई कितनी हुई?',
    'मेरा आखिरी लेन-देन दिखाओ',
  ],
  te: [
    'నమస్తే, మీరు ఎలా ఉన్నారు?',
    'ఒక మంచి జోక్ చెప్పండి',
    'నేను 20 క్వింటాల్ గోధుమలు అమ్మాను',
    'నా మొత్తం ఆదాయం ఎంత?',
    'నా చివరి లావాదేవీ చూపించు',
  ],
  en: [
    'Hello, how are you?',
    'Tell me a joke',
    'Explain photosynthesis',
    'I sold 20 quintals of wheat at 2200 rupees per quintal. Transport cost was 500 and mandi fees were 200.',
    'What is my total earning?',
  ],
};

function mapMicErrorText(language, code) {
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

export function VoiceAssistantPage() {
  const {
    language,
    selectLanguage,
    profile,
    ttsEnabled,
    toggleTts,
    ttsRate,
    updateTtsRate,
    ttsVoiceURI,
    autoDetectLanguage,
    wakeWordEnabled,
    toggleWakeWord,
    transactions,
    addTransaction,
    syncAssistantAction,
    showToast,
  } = useApp();

  const navigate = useNavigate();

  const [textInput, setTextInput] = useState('');
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [editingMessageText, setEditingMessageText] = useState('');
  const [manualModalOpen, setManualModalOpen] = useState(false);

  const {
    botState,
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
    submitUtterance: handleUtterance,
    handleOrbClick,
    handleInterrupt,
    handleToggleWakeWord,
    cancelAllVoiceActivity,
    resetDraft: handleCancelDraft,
    clearConversation,
  } = useVoiceController({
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
  });

  const {
    status: micStatus,
    isSupported: speechSupported,
    speechProvider,
    speechLangCode,
    interimTranscript,
    errorCode: micErrorCode,
    stopListening,
  } = speech;

  const {
    isSupported: ttsSupported,
    hasMatchingVoice,
    matchedVoice,
    status: ttsStatus,
    errorCode: ttsErrorCode,
    autoplayBlocked,
    unlock: unlockTTS,
    speak,
    pause: pauseTTS,
    resume: resumeTTS,
    stop: stopTTS,
  } = synth;

  const { audioLevel, bands, hasAnalyser } = analyser;
  const chatEndRef = useRef(null);

  const langInfo = LANGUAGES.find((l) => l.code === language) || LANGUAGES[0];
  const latestAssistantMsg = [...messages].reverse().find((m) => m.role === 'assistant');

  useEffect(() => {
    chatEndRef.current?.scrollIntoView?.({ behavior: 'smooth' });
  }, [messages.length, isThinking]);

  const draft = conversationState.draft;
  const draftMetrics = useMemo(() => {
    if (!draft?.active) return null;
    const deductions = [
      { type: 'transport', label: 'Transport Charges', amount: Number(draft.transportCharge) || 0 },
      { type: 'mandiFee', label: 'Mandi Fee', amount: Number(draft.mandiFee) || 0 },
      { type: 'hammali', label: 'Hammali / Labour', amount: Number(draft.hammaliCharge) || 0 },
      { type: 'other', label: 'Other Deductions', amount: Number(draft.otherDeduction) || 0 },
    ].filter((d) => d.amount > 0);

    return computeTransactionTotals({
      quantity: draft.quantity || 0,
      pricePerUnit: draft.pricePerUnit || 0,
      deductions,
      paymentStatus: draft.paymentStatus,
      amountReceived: draft.amountReceived,
      manualAmountOverride: draft.manualAmountOverride,
    });
  }, [draft]);

  const orbState = useMemo(() => {
    if (micStatus === 'requesting_permission') return 'requesting';
    if (micStatus === 'listening') return 'listening';
    if (isThinking || micStatus === 'processing') return 'thinking';
    if (micStatus === 'error' || Boolean(assistantBanner)) return 'error';
    if (ttsStatus === 'speaking') return 'speaking';
    return 'idle';
  }, [micStatus, isThinking, assistantBanner, ttsStatus]);

  const handleStartGreeting = () => {
    unlockTTS();
    const greet = t(language, 'assistantGreeting');
    if (messages.length === 0) {
      setMessages([{ id: `a-greet-${Date.now()}`, role: 'assistant', text: greet }]);
    }
    if (ttsEnabled) {
      speak(greet, { force: true });
    }
  };

  const handleConfirmDraftSave = async () => {
    if (!draft?.active || !draftMetrics) return;
    await handleUtterance(language === 'hi' ? 'हाँ सेव कर दो' : language === 'te' ? 'అవును సేవ్ చేయండి' : 'yes confirm and save');
  };

  const handleManualSave = async (data) => {
    const saved = await addTransaction(data);
    setManualModalOpen(false);
    handleCancelDraft();
    setResultCards([saved]);
    const msg = t(language, 'savedVoiceMsg');
    setMessages((prev) => [...prev, { id: `a-saved-${Date.now()}`, role: 'assistant', text: msg, cards: [saved] }]);
    showToast(msg);
    if (ttsEnabled) speak(msg, { force: true });
  };

  const handleSaveEditedMessage = async (msgId) => {
    const edited = editingMessageText.trim();
    setEditingMessageId(null);
    setEditingMessageText('');
    if (edited) {
      await handleUtterance(edited);
    }
    void msgId;
  };

  const suggestions = QUICK_SUGGESTIONS[language] || QUICK_SUGGESTIONS.en;

  return (
    <div
      dir={langInfo.dir || 'ltr'}
      data-bot-state={botState}
      className="min-h-screen bg-gradient-to-b from-[#0A2615] via-[#103B21] to-[#14532D] text-white flex flex-col"
    >
      {/* Top Bar */}
      <header className="w-full border-b border-white/10 bg-black/20 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                cancelAllVoiceActivity({ keepWakeWord: true });
                navigate('/dashboard');
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
              aria-label={t(language, 'navHome')}
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <Logo size={34} showText />
            <span className="hidden sm:inline-block text-xs font-semibold text-green-200 border-l border-white/20 pl-3">
              {t(language, 'assistantCompanionTitle')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Active Microphone Privacy Indicator */}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                micStatus === 'listening'
                  ? 'bg-red-500/20 border-red-400 text-red-200'
                  : wakeWordEnabled
                  ? 'bg-[#22C55E]/20 border-[#4ADE80] text-[#86EFAC]'
                  : 'bg-white/10 border-white/15 text-gray-300'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  micStatus === 'listening'
                    ? 'bg-red-400 animate-ping'
                    : wakeWordEnabled
                    ? 'bg-[#4ADE80]'
                    : 'bg-gray-400'
                }`}
              />
              <span>
                {micStatus === 'listening' ? t(language, 'micActiveBadge') : t(language, 'micOffBadge')}
              </span>
            </span>

            {/* Language Selector */}
            <select
              aria-label={t(language, 'preferredLanguage')}
              value={language}
              onChange={(e) => selectLanguage(e.target.value)}
              className="bg-white/10 border border-white/20 rounded-xl px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none cursor-pointer"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code} className="text-gray-900">
                  {l.nativeName}
                </option>
              ))}
            </select>

            {/* Hey Mitra Wake Phrase Toggle */}
            {speechSupported && (
              <button
                type="button"
                onClick={handleToggleWakeWord}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border inline-flex items-center gap-1.5 transition ${
                  wakeWordEnabled
                    ? 'bg-[#22C55E] text-[#0A2615] border-[#4ADE80]'
                    : 'bg-white/10 text-white border-white/15 hover:bg-white/20'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span className="hidden md:inline">{t(language, 'handsFreeLabel')}</span>
                <span className="md:hidden">Hey Mitra</span>
              </button>
            )}

            {/* Mute / Unmute Assistant */}
            <button
              type="button"
              onClick={() => {
                if (ttsEnabled) stopTTS();
                toggleTts(!ttsEnabled);
              }}
              aria-label={ttsEnabled ? t(language, 'muteAssistant') : t(language, 'unmuteAssistant')}
              className={`p-2 rounded-xl border transition ${
                ttsEnabled
                  ? 'bg-white/10 border-white/15 text-[#FACC15] hover:bg-white/20'
                  : 'bg-red-500/20 border-red-400/50 text-red-200'
              }`}
              title={ttsEnabled ? t(language, 'muteAssistant') : t(language, 'unmuteAssistant')}
            >
              {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Voice Settings */}
            <button
              type="button"
              onClick={() => {
                cancelAllVoiceActivity({ keepWakeWord: true });
                navigate('/profile');
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white"
              title={t(language, 'voiceSettings')}
              aria-label={t(language, 'voiceSettings')}
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Grid: Orb Stage + Conversation History */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left/Center Stage: Voice Orb & Active Cards */}
        <section className="lg:col-span-7 flex flex-col items-center space-y-5">
          {/* Status Badges */}
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-green-100 font-semibold">
              {langInfo.nativeName} ({speechLangCode})
            </span>
            {autoDetectLanguage && detectedLang && detectedLang !== language && (
              <span className="px-3 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/40 text-emerald-100 font-semibold">
                {t(language, 'detectedLangBadge', {
                  lang: LANGUAGES.find((l) => l.code === detectedLang)?.nativeName || detectedLang,
                })}
              </span>
            )}
            <span className="px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-green-200 font-medium">
              {speechProvider === 'gemini-audio' ? 'AI Audio STT' : 'Web Speech STT'}
            </span>
            {matchedVoice && (
              <span className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[#FACC15] font-semibold">
                {matchedVoice.name}
              </span>
            )}
            <button
              type="button"
              onClick={() => navigate('/record-guided')}
              className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-green-200 font-semibold transition"
            >
              {t(language, 'guidedModeLink')}
            </button>
          </div>

          {wakeWordEnabled && (
            <div className="w-full rounded-2xl bg-[#22C55E]/15 border border-[#4ADE80]/40 px-4 py-2.5 text-xs text-green-100 flex items-center justify-between gap-2">
              <span className="font-semibold">{t(language, 'handsFreeActiveNotice')}</span>
              <button
                type="button"
                onClick={handleToggleWakeWord}
                className="underline font-bold text-[#FACC15] shrink-0"
              >
                {t(language, 'turnOff')}
              </button>
            </div>
          )}

          {!speechSupported && (
            <div className="w-full rounded-2xl bg-blue-500/20 border border-blue-300/40 px-4 py-3 text-xs text-blue-100 flex items-center justify-between gap-2">
              <span>{t(language, 'unsupportedVoice')}</span>
              <button
                type="button"
                onClick={() => setManualModalOpen(true)}
                className="px-3 py-1.5 rounded-xl bg-white text-[#14532D] font-bold shrink-0"
              >
                {t(language, 'manualEntry')}
              </button>
            </div>
          )}

          {ttsSupported && ttsEnabled && !hasMatchingVoice && (
            <div className="w-full rounded-2xl bg-amber-500/20 border border-amber-300/40 px-4 py-2.5 text-xs text-amber-100">
              {t(language, 'noVoiceForLang', { lang: langInfo.nativeName })}
            </div>
          )}

          {/* Central Siri-like Voice Orb */}
          <VoiceOrb
            state={orbState}
            audioLevel={audioLevel}
            bands={bands}
            hasAnalyser={hasAnalyser}
            onClick={handleOrbClick}
            ariaLabel={
              orbState === 'listening'
                ? t(language, 'stopRecording')
                : orbState === 'speaking'
                ? t(language, 'tapToInterrupt')
                : t(language, 'tapMicToSpeak')
            }
          />

          {/* Primary State Subtitle + Interrupt / Stop / Start Assistant Controls */}
          <div className="text-center space-y-2.5 max-w-md">
            <p className="text-sm sm:text-base font-bold text-green-100">
              {botState === 'WAKE_WORD_LISTENING'
                ? t(language, 'wakeWordListeningLabel')
                : orbState === 'requesting'
                ? t(language, 'requestingPermission')
                : orbState === 'listening'
                ? t(language, 'listening')
                : orbState === 'thinking'
                ? t(language, 'assistantThinking')
                : botState === 'ERROR' || orbState === 'error'
                ? assistantBanner || mapMicErrorText(language, micErrorCode)
                : orbState === 'speaking'
                ? t(language, 'speakingNow')
                : t(language, 'assistantTapOrSay')}
            </p>

            {/* Live Transcription Preview */}
            {orbState === 'listening' && interimTranscript && (
              <div className="px-4 py-2.5 rounded-2xl bg-black/30 border border-[#4ADE80]/40 text-sm font-semibold text-white">
                “{interimTranscript}”
              </div>
            )}

            {/* Playback & Interrupt Action Pills */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {messages.length === 0 && (
                <button
                  type="button"
                  onClick={handleStartGreeting}
                  className="px-4 py-2 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-[#0A2615] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>{t(language, 'startAssistant')}</span>
                </button>
              )}

              {(ttsStatus === 'speaking' || ttsStatus === 'paused') && (
                <>
                  <button
                    type="button"
                    onClick={handleInterrupt}
                    className="px-4 py-2 rounded-xl bg-[#FACC15] text-[#14532D] text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span>{t(language, 'tapToInterrupt')}</span>
                  </button>
                  {ttsStatus === 'speaking' ? (
                    <button
                      type="button"
                      onClick={pauseTTS}
                      className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Pause className="w-3.5 h-3.5" />
                      <span>{t(language, 'pauseVoice')}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={resumeTTS}
                      className="px-3 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{t(language, 'resumeVoice')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={stopTTS}
                    className="px-3 py-2 rounded-xl bg-red-500/30 hover:bg-red-500/45 text-xs font-bold"
                  >
                    {t(language, 'stopVoice')}
                  </button>
                </>
              )}

              {micStatus === 'listening' && (
                <button
                  type="button"
                  onClick={stopListening}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>{t(language, 'stopRecording')}</span>
                </button>
              )}

              {latestAssistantMsg && (ttsStatus === 'idle' || ttsStatus === 'error') && (
                <button
                  type="button"
                  onClick={() => speak(latestAssistantMsg.text, { force: true })}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <Volume2 className="w-3.5 h-3.5 text-[#FACC15]" />
                  <span>{t(language, 'replayVoice')}</span>
                </button>
              )}
            </div>
          </div>

          {/* Error Banner */}
          {(micStatus === 'error' || assistantBanner || autoplayBlocked || (ttsStatus === 'error' && ttsErrorCode)) && (
            <div
              role="alert"
              className="w-full rounded-2xl bg-rose-950/70 border border-rose-400/50 p-4 text-sm text-rose-100 space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-[#FACC15] shrink-0 mt-0.5" />
                <p className="font-semibold">
                  {autoplayBlocked
                    ? t(language, 'autoplayBlockedMsg')
                    : assistantBanner
                    ? assistantBanner
                    : micStatus === 'error'
                    ? mapMicErrorText(language, micErrorCode)
                    : `Voice playback unavailable (${ttsErrorCode}). Answer text is displayed below.`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pl-7">
                <button
                  type="button"
                  onClick={handleOrbClick}
                  className="px-3.5 py-1.5 rounded-xl bg-[#22C55E] text-[#0A2615] text-xs font-bold inline-flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{t(language, 'retryRecording')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setManualModalOpen(true)}
                  className="px-3.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
                >
                  {t(language, 'manualEntry')}
                </button>
              </div>
            </div>
          )}

          {/* Latest Assistant Bubble */}
          {latestAssistantMsg && (
            <div className="w-full rounded-3xl bg-white/10 backdrop-blur-md border border-white/15 p-5 shadow-lg">
              <div className="flex items-start justify-between gap-3">
                <p className="text-base sm:text-lg font-bold text-white leading-relaxed">
                  “{latestAssistantMsg.text}”
                </p>
                <button
                  type="button"
                  onClick={() => speak(latestAssistantMsg.text, { force: true })}
                  aria-label={t(language, 'replayVoice')}
                  className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-[#FACC15] shrink-0"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Live Smart Transaction Draft Card */}
          {draft?.active && draftMetrics && (
            <div className="w-full rounded-3xl bg-white text-[#1F2937] p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-extrabold text-[#14532D]">
                  {t(language, 'transactionSummary')}
                </h2>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[#F0FDF4] text-[#14532D] border border-[#22C55E]/40">
                  {draft.cropName ? getCropDisplay(draft.cropName, language) : '?'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs bg-[#F8FAF5] rounded-2xl p-3">
                <div>
                  <span className="text-gray-500 block">{t(language, 'quantity')}</span>
                  <span className="font-bold text-sm">
                    {draft.quantity ? `${formatNumberIN(draft.quantity)} ${getUnitDisplay(draft.unit, language)}` : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block">{t(language, 'pricePerUnit')}</span>
                  <span className="font-bold text-sm">
                    {draft.pricePerUnit ? formatINR(draft.pricePerUnit) : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block">{t(language, 'grossAmount')}</span>
                  <span className="font-bold text-sm">{formatINR(draftMetrics.grossAmount)}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">{t(language, 'deductions')}</span>
                  <span className="font-bold text-sm text-rose-700">
                    -{formatINR(draftMetrics.totalDeductions)}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block">{t(language, 'netAmount')}</span>
                  <span className="font-extrabold text-sm text-[#14532D]">
                    {formatINR(draftMetrics.netAmount)}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block">{t(language, 'paymentStatus')}</span>
                  <span className="font-bold text-sm">
                    {draft.paymentAnswered ? getStatusDisplay(draftMetrics.paymentStatus, language) : '—'}
                  </span>
                </div>
              </div>

              {draft.paymentAnswered && draftMetrics.outstandingAmount > 0 && (
                <div className="flex items-center justify-between text-xs font-bold px-3 py-2 rounded-xl bg-amber-50 text-amber-900">
                  <span>
                    {t(language, 'amountReceived')}: {formatINR(draftMetrics.amountReceived)}
                  </span>
                  <span>
                    {t(language, 'outstandingAmount')}: {formatINR(draftMetrics.outstandingAmount)}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap gap-2 pt-1">
                {draft.cropName && draft.quantity > 0 && draft.pricePerUnit > 0 && draft.paymentAnswered && (
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={handleConfirmDraftSave}
                    className="flex-1 py-3 px-4 rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white font-extrabold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{t(language, 'confirmAndSave')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setManualModalOpen(true)}
                  className="py-3 px-4 rounded-xl border border-[#14532D] text-[#14532D] font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5"
                >
                  <Edit3 className="w-4 h-4" />
                  <span>{t(language, 'editDetails')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelDraft}
                  className="py-3 px-4 rounded-xl border border-gray-200 text-gray-600 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1"
                >
                  <X className="w-4 h-4" />
                  <span>{t(language, 'cancel')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Query / Saved Result Cards */}
          {resultCards.length > 0 && (
            <div className="w-full space-y-2 text-[#1F2937]">
              {resultCards.map((tx) => (
                <TransactionCard key={tx.id || tx._id} transaction={tx} compact />
              ))}
            </div>
          )}

          {/* Type Input & Quick Natural Suggestions */}
          <div className="w-full space-y-3">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const trimmed = textInput.trim();
                if (trimmed) {
                  unlockTTS();
                  const ok = await handleUtterance(trimmed);
                  if (ok) setTextInput('');
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={t(language, 'typeOrSpeakPlaceholder')}
                className="flex-1 rounded-2xl bg-white/10 border border-white/20 px-4 py-3 text-sm text-white placeholder:text-green-200/70 focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
              <button
                type="submit"
                disabled={!textInput.trim() || isThinking}
                className="px-4 py-3 rounded-2xl bg-[#22C55E] hover:bg-[#16A34A] text-[#0A2615] font-extrabold text-sm inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>{t(language, 'processVoiceBtn')}</span>
              </button>
            </form>

            <div className="space-y-2">
              <p className="text-xs font-bold text-green-200/80 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#FACC15]" />
                <span>{t(language, 'tryAskingLabel')}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {suggestions.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => {
                      unlockTTS();
                      handleUtterance(chip);
                    }}
                    className="text-xs font-semibold px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-green-100 transition text-left"
                  >
                    “{chip}”
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 text-xs text-green-200/80">
              <button
                type="button"
                onClick={() => setManualModalOpen(true)}
                className="inline-flex items-center gap-1.5 font-bold text-[#FACC15] hover:underline"
              >
                <FilePlus2 className="w-4 h-4" />
                <span>{t(language, 'switchToManual')}</span>
              </button>
              <span className="inline-flex items-center gap-1 text-[11px]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span className="hidden sm:inline">{t(language, 'handsFreePrivacyNote')}</span>
              </span>
            </div>
          </div>
        </section>

        {/* Right Panel: Conversation History */}
        <aside className="lg:col-span-5 w-full rounded-3xl bg-black/25 backdrop-blur-md border border-white/15 p-4 flex flex-col max-h-[520px]">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#FACC15]" />
              <h2 className="text-sm font-extrabold text-white">
                {t(language, 'conversationHistory')}
              </h2>
            </div>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={clearConversation}
                className="text-xs font-bold text-rose-200 hover:text-white inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t(language, 'clearConversation')}</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto py-3 space-y-3 pr-1">
            {messages.length === 0 ? (
              <p className="text-xs text-green-200/75 leading-relaxed py-6 text-center px-2">
                {t(language, 'noConversationYet')}
              </p>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  {editingMessageId === msg.id ? (
                    <div className="w-full bg-white/15 rounded-2xl p-2.5 space-y-2">
                      <input
                        type="text"
                        value={editingMessageText}
                        onChange={(e) => setEditingMessageText(e.target.value)}
                        className="w-full rounded-xl bg-white text-gray-900 px-3 py-1.5 text-xs font-semibold"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setEditingMessageId(null)}
                          className="px-2.5 py-1 rounded-lg bg-white/10 text-xs"
                        >
                          {t(language, 'cancel')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEditedMessage(msg.id)}
                          className="px-2.5 py-1 rounded-lg bg-[#22C55E] text-[#0A2615] text-xs font-bold"
                        >
                          {t(language, 'processVoiceBtn')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed ${
                        msg.role === 'user'
                          ? 'bg-[#22C55E] text-[#0A2615] font-bold'
                          : 'bg-white/12 border border-white/15 text-white font-medium'
                      }`}
                    >
                      <p>{msg.text}</p>
                      {msg.role === 'user' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMessageId(msg.id);
                            setEditingMessageText(msg.text);
                          }}
                          className="mt-1 inline-flex items-center gap-1 text-[10px] opacity-75 hover:opacity-100 underline"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>{t(language, 'edit')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>
        </aside>
      </main>

      <ManualEntryModal
        open={manualModalOpen}
        initialData={{
          cropName: draft?.cropName || 'Wheat',
          quantity: draft?.quantity || '',
          unit: draft?.unit || 'Quintal',
          pricePerUnit: draft?.pricePerUnit || '',
          transportCharge: draft?.transportCharge || '',
          mandiFee: draft?.mandiFee || '',
          hammaliCharge: draft?.hammaliCharge || '',
          otherDeduction: draft?.otherDeduction || '',
          paymentStatus: draftMetrics?.paymentStatus || 'Fully Paid',
          amountReceived: draftMetrics?.amountReceived ?? '',
          mandiName: draft?.mandiName || profile?.defaultMandi,
        }}
        title={draft?.active ? t(language, 'editDetails') : t(language, 'manualEntry')}
        onClose={() => setManualModalOpen(false)}
        onSave={handleManualSave}
      />
    </div>
  );
}
