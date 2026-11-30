import React, { useEffect, useState } from 'react';
import {
  User,
  Globe,
  Volume2,
  Sliders,
  Database,
  HelpCircle,
  Download,
  Trash2,
  Sparkles,
  Check,
  Play,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LANGUAGES, getUnitDisplay, t } from '../i18n/translations';
import { useSpeechSynthesis } from '../hooks/useSpeechSynthesis';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function ProfileSettingsPage() {
  const {
    language,
    selectLanguage,
    profile,
    updateProfile,
    ttsEnabled,
    toggleTts,
    ttsRate,
    updateTtsRate,
    ttsVoiceURI,
    updateTtsVoiceURI,
    autoDetectLanguage,
    updateAutoDetectLanguage,
    wakeWordEnabled,
    toggleWakeWord,
    transactions,
    backendStatus,
    loadSampleDemoRecords,
    clearAllLocalData,
  } = useApp();

  const { voices, hasMatchingVoice, speak } = useSpeechSynthesis({
    lang: language,
    enabled: ttsEnabled,
    rate: ttsRate,
    voiceURI: ttsVoiceURI,
  });
  const langVoices = voices.filter((v) =>
    v.lang.toLowerCase().startsWith(language.toLowerCase())
  );

  const [name, setName] = useState(profile?.name || '');
  const [state, setState] = useState(profile?.state || '');
  const [district, setDistrict] = useState(profile?.district || '');
  const [village, setVillage] = useState(profile?.village || '');
  const [preferredCrop, setPreferredCrop] = useState(profile?.preferredCrop || '');
  const [defaultMandi, setDefaultMandi] = useState(profile?.defaultMandi || 'Local Mandi');
  const [defaultUnit, setDefaultUnit] = useState(profile?.defaultUnit || 'Quintal');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setName(profile?.name || '');
    setState(profile?.state || '');
    setDistrict(profile?.district || '');
    setVillage(profile?.village || '');
    setPreferredCrop(profile?.preferredCrop || '');
    setDefaultMandi(profile?.defaultMandi || 'Local Mandi');
    setDefaultUnit(profile?.defaultUnit || 'Quintal');
  }, [profile]);

  const handleSaveProfile = (e) => {
    e.preventDefault();
    updateProfile({
      name: name.trim() || 'Kisan',
      state: state.trim(),
      district: district.trim(),
      village: village.trim(),
      preferredCrop: preferredCrop.trim(),
      defaultMandi: defaultMandi.trim() || 'Local Mandi',
      defaultUnit,
    });
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(transactions, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mandimitra-records-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-5">
      <h1 className="text-xl font-extrabold text-[#14532D]">
        {t(language, 'settingsTitle')}
      </h1>

      {/* Farmer Profile */}
      <form
        onSubmit={handleSaveProfile}
        className="bg-white rounded-3xl p-5 shadow-card border border-gray-100 space-y-4"
      >
        <div className="flex items-center gap-2 text-[#14532D]">
          <User className="w-5 h-5" />
          <h2 className="text-base font-extrabold">{t(language, 'farmerProfile')}</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">
              {t(language, 'farmerName')}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">
              {t(language, 'preferredCrop')}
            </label>
            <input
              type="text"
              value={preferredCrop}
              onChange={(e) => setPreferredCrop(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">
              {t(language, 'state')}
            </label>
            <input
              type="text"
              value={state}
              onChange={(e) => setState(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">
              {t(language, 'district')}
            </label>
            <input
              type="text"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-gray-600 mb-1">
              {t(language, 'village')}
            </label>
            <input
              type="text"
              value={village}
              onChange={(e) => setVillage(e.target.value)}
              className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
            />
          </div>
        </div>

        {/* Transaction Preferences inside same form */}
        <div className="pt-3 border-t border-gray-100 space-y-3">
          <div className="flex items-center gap-2 text-[#14532D]">
            <Sliders className="w-4 h-4" />
            <h3 className="text-sm font-extrabold">
              {t(language, 'transactionPrefs')}
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                {t(language, 'defaultMandi')}
              </label>
              <input
                type="text"
                value={defaultMandi}
                onChange={(e) => setDefaultMandi(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                {t(language, 'defaultUnit')}
              </label>
              <select
                value={defaultUnit}
                onChange={(e) => setDefaultUnit(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              >
                <option value="Quintal">{getUnitDisplay('Quintal', language)}</option>
                <option value="Kg">{getUnitDisplay('Kg', language)}</option>
                <option value="Ton">{getUnitDisplay('Ton', language)}</option>
                <option value="Bag">{getUnitDisplay('Bag', language)}</option>
              </select>
            </div>
          </div>
        </div>

        <button
          type="submit"
          className="px-5 py-3 rounded-2xl bg-[#14532D] hover:bg-[#166534] text-white font-bold text-sm inline-flex items-center gap-2 transition"
        >
          <Check className="w-4 h-4" />
          <span>{t(language, 'saveProfile')}</span>
        </button>
      </form>

      {/* Language & Voice Settings */}
      <div className="bg-white rounded-3xl p-5 shadow-card border border-gray-100 space-y-4">
        <div className="flex items-center gap-2 text-[#14532D]">
          <Globe className="w-5 h-5" />
          <h2 className="text-base font-extrabold">{t(language, 'preferredLanguage')}</h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => selectLanguage(l.code)}
              className={`py-2.5 px-2.5 rounded-2xl text-sm font-bold border-2 transition flex flex-col items-center ${
                language === l.code
                  ? 'border-[#22C55E] bg-[#F0FDF4] text-[#14532D]'
                  : 'border-gray-200 bg-white text-gray-700'
              }`}
            >
              <span>{l.nativeName}</span>
              <span className="text-[10px] font-medium text-gray-500">{l.englishName}</span>
            </button>
          ))}
        </div>

        {/* Auto-Detect Language Toggle */}
        <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-[#1F2937]">
              {t(language, 'autoDetectLangLabel')}
            </p>
            <p className="text-xs text-gray-500">{t(language, 'autoDetectLangDesc')}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-label={t(language, 'autoDetectLangLabel')}
            aria-checked={autoDetectLanguage}
            onClick={() => updateAutoDetectLanguage(!autoDetectLanguage)}
            className={`w-12 h-7 rounded-full transition p-1 shrink-0 ${
              autoDetectLanguage ? 'bg-[#22C55E]' : 'bg-gray-300'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                autoDetectLanguage ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Hey Mitra Wake-Word Toggle */}
        <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-[#1F2937]">
              {t(language, 'handsFreeLabel')}
            </p>
            <p className="text-xs text-gray-500">{t(language, 'handsFreeActiveNotice')}</p>
          </div>
          <button
            type="button"
            role="switch"
            aria-label={t(language, 'handsFreeLabel')}
            aria-checked={wakeWordEnabled}
            onClick={() => toggleWakeWord(!wakeWordEnabled)}
            className={`w-12 h-7 rounded-full transition p-1 shrink-0 ${
              wakeWordEnabled ? 'bg-[#22C55E]' : 'bg-gray-300'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                wakeWordEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Volume2 className="w-5 h-5 text-[#14532D] shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-[#1F2937]">
                {t(language, 'ttsToggle')}
              </p>
              <p className="text-xs text-gray-500">{t(language, 'ttsDesc')}</p>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={ttsEnabled}
            onClick={() => toggleTts(!ttsEnabled)}
            className={`w-12 h-7 rounded-full transition p-1 shrink-0 ${
              ttsEnabled ? 'bg-[#22C55E]' : 'bg-gray-300'
            }`}
          >
            <div
              className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                ttsEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Speech Speed, Voice Selection & Test Button */}
        <div className="pt-3 border-t border-gray-100 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                {t(language, 'speechSpeedLabel')}
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { label: t(language, 'speedSlow'), val: 0.85 },
                  { label: t(language, 'speedNormal'), val: 0.95 },
                  { label: t(language, 'speedFast'), val: 1.1 },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => updateTtsRate(opt.val)}
                    className={`py-2 px-2 rounded-xl text-xs font-bold border transition ${
                      Math.abs(ttsRate - opt.val) < 0.05
                        ? 'bg-[#14532D] text-white border-[#14532D]'
                        : 'bg-[#F8FAF5] text-gray-700 border-gray-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-600 mb-1">
                {t(language, 'preferredVoiceLabel')}
              </label>
              <select
                value={ttsVoiceURI}
                onChange={(e) => updateTtsVoiceURI(e.target.value)}
                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              >
                <option value="">{t(language, 'autoBestVoice')}</option>
                {langVoices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-gray-500">
              {hasMatchingVoice
                ? t(language, 'installedVoicesCount', { count: langVoices.length })
                : t(language, 'noVoiceForLang', {
                    lang: LANGUAGES.find((l) => l.code === language)?.nativeName || language,
                  })}
            </span>
            <button
              type="button"
              onClick={() => speak(t(language, 'step1Prompt'), { force: true })}
              className="px-3.5 py-2 rounded-xl bg-[#F0FDF4] border border-[#22C55E] text-[#14532D] text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#DCFCE7]"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{t(language, 'testVoiceBtn')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Data Management */}
      <div className="bg-white rounded-3xl p-5 shadow-card border border-gray-100 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-[#14532D]">
            <Database className="w-5 h-5" />
            <h2 className="text-base font-extrabold">{t(language, 'dataManagement')}</h2>
          </div>
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#F8FAF5] border border-gray-200 text-gray-700">
            {t(language, 'storageStatusLabel')}:{' '}
            {backendStatus?.online
              ? backendStatus.database === 'mongodb'
                ? t(language, 'storageMongo')
                : t(language, 'storageLocalFile')
              : t(language, 'storageBrowserLocal')}
          </span>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={loadSampleDemoRecords}
            className="px-4 py-2.5 rounded-xl bg-[#FEF9C3] border border-[#FACC15] text-[#14532D] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Sparkles className="w-4 h-4 text-amber-600" />
            <span>{t(language, 'loadDemoData')}</span>
          </button>

          <button
            type="button"
            onClick={handleExportJson}
            className="px-4 py-2.5 rounded-xl bg-[#F0FDF4] border border-[#22C55E]/40 text-[#14532D] text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" />
            <span>{t(language, 'exportData')}</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="px-4 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" />
            <span>{t(language, 'clearAllData')}</span>
          </button>
        </div>
      </div>

      {/* Help & Support */}
      <div className="bg-white rounded-3xl p-5 shadow-card border border-gray-100 space-y-2">
        <div className="flex items-center gap-2 text-[#14532D]">
          <HelpCircle className="w-5 h-5" />
          <h2 className="text-base font-extrabold">{t(language, 'helpSupport')}</h2>
        </div>
        <p className="text-sm text-gray-600 leading-relaxed">{t(language, 'helpTips')}</p>
      </div>

      <ConfirmDialog
        open={confirmClear}
        title={t(language, 'clearAllData')}
        message={t(language, 'confirmClearMsg')}
        confirmLabel={t(language, 'delete')}
        cancelLabel={t(language, 'cancel')}
        onConfirm={() => {
          clearAllLocalData();
          setConfirmClear(false);
        }}
        onCancel={() => setConfirmClear(false)}
      />
    </div>
  );
}
