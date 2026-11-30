/**
 * Canonical 12-language registry for MandiMitra.
 * Shared across backend NLU/STT/TTS and frontend UI/Speech APIs.
 */

export const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English', speechCode: 'en-IN', dir: 'ltr', macVoice: 'Aman' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिंदी', speechCode: 'hi-IN', dir: 'ltr', macVoice: 'Lekha' },
  { code: 'te', name: 'Telugu', nativeName: 'తెలుగు', speechCode: 'te-IN', dir: 'ltr', macVoice: 'Geeta' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', speechCode: 'ur-IN', dir: 'rtl', macVoice: null },
  { code: 'bn', name: 'Bengali', nativeName: 'বাংলা', speechCode: 'bn-IN', dir: 'ltr', macVoice: 'Piya' },
  { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்', speechCode: 'ta-IN', dir: 'ltr', macVoice: 'Vani' },
  { code: 'mr', name: 'Marathi', nativeName: 'मराठी', speechCode: 'mr-IN', dir: 'ltr', macVoice: null },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', speechCode: 'gu-IN', dir: 'ltr', macVoice: null },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', speechCode: 'kn-IN', dir: 'ltr', macVoice: 'Soumya' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', speechCode: 'ml-IN', dir: 'ltr', macVoice: null },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', speechCode: 'pa-IN', dir: 'ltr', macVoice: null },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', speechCode: 'or-IN', dir: 'ltr', macVoice: null },
];

export const VALID_LANGUAGE_CODES = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

export function getLanguageInfo(code) {
  return SUPPORTED_LANGUAGES.find((l) => l.code === code) || SUPPORTED_LANGUAGES[0];
}

export function normalizeLanguageCode(code) {
  const clean = String(code || '').trim().toLowerCase().split(/[-_]/)[0];
  return VALID_LANGUAGE_CODES.has(clean) ? clean : 'en';
}
