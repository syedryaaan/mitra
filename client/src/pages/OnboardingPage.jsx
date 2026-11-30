import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sprout, ArrowRight, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LANGUAGES, t } from '../i18n/translations';
import { Logo } from '../components/Logo';

export function OnboardingPage() {
  const { language, selectLanguage, completeOnboarding, activateDemoMode } = useApp();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [village, setVillage] = useState('');
  const [preferredCrop, setPreferredCrop] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(t(language, 'nameRequired'));
      return;
    }
    completeOnboarding({
      name,
      state,
      district,
      village,
      preferredCrop,
    });
    navigate('/dashboard');
  };

  const handleSkipOptional = () => {
    completeOnboarding({
      name: name.trim() || 'Kisan',
      state: state.trim(),
      district: district.trim(),
    });
    navigate('/dashboard');
  };

  const handleTryDemo = () => {
    activateDemoMode(language);
    navigate('/dashboard');
  };

  return (
    <div className="min-h-screen bg-[#F8FAF5] py-6 px-4 flex flex-col justify-center">
      <div className="max-w-lg w-full mx-auto">
        <div className="flex items-center justify-between mb-5">
          <Logo size={38} showText darkText />
          <button
            type="button"
            onClick={handleTryDemo}
            className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl bg-[#FEF9C3] text-[#14532D] border border-[#FACC15]"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>{t(language, 'tryDemo')}</span>
          </button>
        </div>

        {/* Welcome Banner */}
        <div className="bg-[#14532D] text-white rounded-3xl p-5 mb-5 shadow-card flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-[#22C55E]/20 border border-[#22C55E]/40 flex items-center justify-center shrink-0">
            <Sprout className="w-6 h-6 text-[#FACC15]" />
          </div>
          <div>
            <p className="text-base font-bold leading-snug">
              {t(language, 'welcomeMessage')}
            </p>
            <p className="text-xs text-green-200 mt-1">
              {t(language, 'onboardingSub')}
            </p>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-3xl p-6 shadow-card border border-gray-100 space-y-4"
        >
          <h1 className="text-lg font-extrabold text-[#14532D]">
            {t(language, 'onboardingTitle')}
          </h1>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 text-red-700 text-xs font-semibold border border-red-200">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1.5">
              {t(language, 'farmerName')} *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError('');
              }}
              placeholder={t(language, 'farmerNamePlaceholder')}
              className="w-full rounded-2xl border border-gray-200 px-4 py-3 text-base font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-gray-700 mb-1.5">
              {t(language, 'preferredLanguage')}
            </label>
            <div className="grid grid-cols-3 gap-2">
              {LANGUAGES.map((l) => (
                <button
                  key={l.code}
                  type="button"
                  onClick={() => selectLanguage(l.code)}
                  className={`py-2.5 px-2 rounded-xl text-sm font-bold border transition ${
                    language === l.code
                      ? 'bg-[#F0FDF4] border-[#22C55E] text-[#14532D]'
                      : 'bg-white border-gray-200 text-gray-600'
                  }`}
                >
                  {l.nativeName}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5">
                {t(language, 'state')}
              </label>
              <input
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder={t(language, 'statePlaceholder')}
                className="w-full rounded-2xl border border-gray-200 px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5">
                {t(language, 'district')}
              </label>
              <input
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder={t(language, 'districtPlaceholder')}
                className="w-full rounded-2xl border border-gray-200 px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5">
                {t(language, 'village')}
              </label>
              <input
                type="text"
                value={village}
                onChange={(e) => setVillage(e.target.value)}
                placeholder={t(language, 'villagePlaceholder')}
                className="w-full rounded-2xl border border-gray-200 px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5">
                {t(language, 'preferredCrop')}
              </label>
              <input
                type="text"
                value={preferredCrop}
                onChange={(e) => setPreferredCrop(e.target.value)}
                placeholder={t(language, 'preferredCropPlaceholder')}
                className="w-full rounded-2xl border border-gray-200 px-4 py-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
              />
            </div>
          </div>

          <div className="pt-2 space-y-2.5">
            <button
              type="submit"
              className="w-full py-4 px-5 rounded-2xl bg-[#14532D] hover:bg-[#166534] text-white font-bold text-base flex items-center justify-center gap-2 shadow-md transition"
            >
              <span>{t(language, 'getStarted')}</span>
              <ArrowRight className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={handleSkipOptional}
              className="w-full py-3 px-4 rounded-2xl text-sm font-semibold text-gray-600 hover:bg-gray-100 transition"
            >
              {t(language, 'skipOptional')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
