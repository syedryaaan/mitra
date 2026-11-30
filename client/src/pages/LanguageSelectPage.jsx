import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Sparkles, Volume2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { LANGUAGES, t } from '../i18n/translations';
import { Logo } from '../components/Logo';
import { speakText } from '../utils/speech';

export function LanguageSelectPage() {
  const { language, selectLanguage, activateDemoMode, ttsEnabled } = useApp();
  const [chosen, setChosen] = useState(language || 'hi');
  const navigate = useNavigate();

  const handleSelect = (code) => {
    setChosen(code);
    selectLanguage(code);
    const greetMap = {
      en: 'Namaste! Welcome to MandiMitra.',
      hi: 'नमस्ते! मंडीमित्र में आपका स्वागत है।',
      te: 'నమస్తే! మండిమిత్రకు స్వాగతం.',
      ur: 'نَمَستے! منڈی متر میں خوش آمدید۔',
      bn: 'নমস্কার! মান্ডিমিত্রে আপনাকে স্বাগতম।',
      ta: 'வணக்கம்! மண்டிமித்ராவிற்கு வரவேற்கிறோம்.',
      mr: 'नमस्कार! मंडीमित्रमध्ये तुमचे स्वागत आहे.',
      gu: 'નમસ્તે! મંડીમિત્રમાં તમારું સ્વાગત છે.',
      kn: 'ನಮಸ್ಕಾರ! ಮಂಡಿಮಿತ್ರಗೆ ಸ್ವಾಗತ.',
      ml: 'നമസ്കാരം! മണ്ടിമിത്രയിലേക്ക് സ്വാഗതം.',
      pa: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਮੰਡੀਮਿੱਤਰ ਵਿੱਚ ਤੁਹਾਡਾ ਸੁਆਗਤ ਹੈ।',
      or: 'ନମସ୍କାର! ମଣ୍ଡିମିତ୍ରକୁ ଆପଣଙ୍କୁ ସ୍ୱାଗତ।',
    };
    speakText(greetMap[code] || greetMap.en, code, ttsEnabled);
  };

  const handleContinue = () => {
    selectLanguage(chosen);
    navigate('/onboarding');
  };

  const handleTryDemo = () => {
    activateDemoMode(chosen);
    navigate('/dashboard');
  };

  return (
    <div className="min-h-screen bg-[#F8FAF5] flex flex-col justify-between px-4 py-8">
      <div className="max-w-xl w-full mx-auto flex-1 flex flex-col justify-center">
        {/* Brand Header */}
        <div className="text-center mb-8">
          <div className="flex justify-center mb-4">
            <Logo size={54} showText darkText />
          </div>
          <p className="text-sm font-semibold text-[#166534]">
            {t(chosen, 'tagline')}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {t(chosen, 'principle')}
          </p>
        </div>

        {/* Language Card */}
        <div className="bg-white rounded-3xl p-6 shadow-card border border-gray-100">
          <h1 className="text-xl font-extrabold text-[#14532D] text-center">
            {t(chosen, 'chooseLanguage')}
          </h1>
          <p className="text-sm text-gray-600 text-center mt-1.5">
            {t(chosen, 'chooseLanguageSub')}
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {LANGUAGES.map((lang) => {
              const active = chosen === lang.code;
              return (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleSelect(lang.code)}
                  className={`w-full flex items-center justify-between p-3.5 rounded-2xl border-2 transition text-left ${
                    active
                      ? 'border-[#22C55E] bg-[#F0FDF4] shadow-sm'
                      : 'border-gray-200 bg-white hover:border-gray-300'
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`w-11 h-11 rounded-xl flex items-center justify-center font-extrabold text-sm ${
                        active
                          ? 'bg-[#14532D] text-[#FACC15]'
                          : 'bg-gray-100 text-gray-700'
                      }`}
                    >
                      {lang.short}
                    </span>
                    <div>
                      <p className="text-lg font-extrabold text-[#1F2937]">
                        {lang.nativeName}
                      </p>
                      <p className="text-xs font-medium text-gray-500">
                        {lang.englishName}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Volume2
                      className={`w-4 h-4 ${
                        active ? 'text-[#14532D]' : 'text-gray-300'
                      }`}
                    />
                    <div
                      className={`w-6 h-6 rounded-full flex items-center justify-center ${
                        active
                          ? 'bg-[#22C55E] text-white'
                          : 'border-2 border-gray-300'
                      }`}
                    >
                      {active && <Check className="w-4 h-4" />}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleContinue}
            className="w-full mt-6 py-4 px-5 rounded-2xl bg-[#14532D] hover:bg-[#166534] text-white font-bold text-base flex items-center justify-center gap-2 shadow-md transition"
          >
            <span>{t(chosen, 'continueBtn')}</span>
            <ArrowRight className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={handleTryDemo}
            className="w-full mt-3 py-3.5 px-5 rounded-2xl bg-[#FEF9C3] hover:bg-[#FEF08A] text-[#14532D] border border-[#FACC15] font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            <Sparkles className="w-4 h-4 text-amber-600" />
            <span>{t(chosen, 'tryDemo')}</span>
          </button>
        </div>
      </div>

      <p className="text-center text-xs text-gray-400 mt-6">
        Speak naturally • हिंदी • తెలుగు • English
      </p>
    </div>
  );
}
