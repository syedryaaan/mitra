import { VALID_LANGUAGE_CODES } from './languages.js';

/**
 * Automatic Multilingual & Code-Switching Language Detector.
 * Supports all 12 configured languages (en, hi, te, ur, bn, ta, mr, gu, kn, ml, pa, or)
 * as well as Romanized Hinglish and Tenglish speech.
 */

const SCRIPT_RANGES = [
  { code: 'te', regex: /[\u0C00-\u0C7F]/g },
  { code: 'bn', regex: /[\u0980-\u09FF]/g },
  { code: 'ta', regex: /[\u0B80-\u0BFF]/g },
  { code: 'gu', regex: /[\u0A80-\u0AFF]/g },
  { code: 'kn', regex: /[\u0C80-\u0CFF]/g },
  { code: 'ml', regex: /[\u0D00-\u0D7F]/g },
  { code: 'pa', regex: /[\u0A00-\u0A7F]/g },
  { code: 'or', regex: /[\u0B00-\u0B7F]/g },
  { code: 'ur', regex: /[\u0600-\u06FF]/g },
];

const MARATHI_DEVANAGARI_HINTS =
  /(मी|आहे|आहेत|विकले|विकला|विकली|किती|तांदूळ|कांदा|गहू|होय|नाही|झाले|सांगा|मदत|शेतकरी|माझी|माझा|तुम्ही|कसे|भाऊ|रु|रुपये खर्च)/;

const HINDI_DEVANAGARI_HINTS =
  /(मैं|हूँ|हूं|है|हैं|बेचा|बेची|कितना|कितनी|गेहूं|चावल|हाँ|हां|नहीं|कमाई|बताओ|मेरा|मेरी|आप|कैसे|मंडी|क्या)/;

const HINGLISH_MARKERS =
  /\b(maine|aaj|becha|bechi|bechna|gehun|gehu|chawal|tamatar|pyaz|pyaj|kitna|kitni|kamai|baaki|rupaye|rupya|kya|haan|nahi|karo|karna|kardo|bhav|bhada|mandi mein|kaise ho|shukriya|dhanyawad|chutkula|batao|dikhao|samjhao)\b/i;

const TENGLISH_MARKERS =
  /\b(nenu|ammanu|godhumalu|biyyam|tamata|ullipaya|entha|aadayam|baaki|baki|rupayalu|avunu|ledu|cheppu|chupinchu|mariyu|kavali|ela unnaru|dhanyavadalu)\b/i;

const MARATHI_ROMAN_MARKERS =
  /\b(mi|vikle|vikla|kanda|gahu|tandul|kasa ahes|kase ahat|kahi|kiti|sang|dhanyawad)\b/i;

/**
 * Detect script & language signals from incoming utterance text.
 */
export function detectLanguageFromText(text, fallbackLang = 'en') {
  const safeFallback = VALID_LANGUAGE_CODES.has(fallbackLang) ? fallbackLang : 'en';
  const raw = String(text || '').trim();
  if (!raw) {
    return {
      detectedLang: safeFallback,
      confidence: 'none',
      isCodeSwitched: false,
      uncertain: true,
    };
  }

  // 1. Check unique Indic / Perso-Arabic scripts
  let bestScript = null;
  let bestCount = 0;
  for (const item of SCRIPT_RANGES) {
    const matches = raw.match(item.regex);
    const count = matches ? matches.length : 0;
    if (count > bestCount) {
      bestCount = count;
      bestScript = item.code;
    }
  }
  if (bestScript && bestCount > 0) {
    const hasLatinWords = /[a-zA-Z]{2,}/.test(raw);
    return {
      detectedLang: bestScript,
      confidence: 'high',
      isCodeSwitched: hasLatinWords,
      uncertain: false,
    };
  }

  // 2. Check Devanagari (differentiate Marathi vs Hindi carefully)
  const devaMatches = raw.match(/[\u0900-\u097F]/g);
  if (devaMatches && devaMatches.length > 0) {
    const hasLatinWords = /[a-zA-Z]{2,}/.test(raw);
    if (MARATHI_DEVANAGARI_HINTS.test(raw) && !HINDI_DEVANAGARI_HINTS.test(raw)) {
      return {
        detectedLang: 'mr',
        confidence: 'high',
        isCodeSwitched: hasLatinWords,
        uncertain: false,
      };
    }
    if (!HINDI_DEVANAGARI_HINTS.test(raw) && fallbackLang === 'mr') {
      return {
        detectedLang: 'mr',
        confidence: 'medium',
        isCodeSwitched: hasLatinWords,
        uncertain: false,
      };
    }
    return {
      detectedLang: 'hi',
      confidence: 'high',
      isCodeSwitched: hasLatinWords,
      uncertain: false,
    };
  }

  // 3. Pure numeric input / punctuation -> keep current preferred language cleanly
  if (/^[\d\s.,₹$+/-]+$/.test(raw)) {
    return {
      detectedLang: safeFallback,
      confidence: 'inherited',
      isCodeSwitched: false,
      uncertain: false,
    };
  }

  // 4. Romanized regional / code-switched speech detection
  if (TENGLISH_MARKERS.test(raw)) {
    return {
      detectedLang: 'te',
      confidence: 'high',
      isCodeSwitched: true,
      uncertain: false,
    };
  }
  if (HINGLISH_MARKERS.test(raw)) {
    return {
      detectedLang: 'hi',
      confidence: 'high',
      isCodeSwitched: true,
      uncertain: false,
    };
  }
  if (MARATHI_ROMAN_MARKERS.test(raw)) {
    return {
      detectedLang: 'mr',
      confidence: 'medium',
      isCodeSwitched: true,
      uncertain: false,
    };
  }

  // 5. Clear English sentence -> 'en' (or keep non-English if just a tiny ambiguous token)
  const asciiWordCount = (raw.match(/[a-zA-Z]{2,}/g) || []).length;
  if (asciiWordCount >= 2) {
    return {
      detectedLang: 'en',
      confidence: 'high',
      isCodeSwitched: false,
      uncertain: false,
    };
  }

  return {
    detectedLang: safeFallback,
    confidence: 'low',
    isCodeSwitched: false,
    uncertain: asciiWordCount === 0,
  };
}

/**
 * Resolve final response language respecting auto-detect setting and explicit preference.
 */
export function resolveConversationLanguage({
  utterance,
  preferredLanguage = 'en',
  autoDetect = true,
  explicitTargetLanguage = null,
}) {
  const safePref = VALID_LANGUAGE_CODES.has(preferredLanguage) ? preferredLanguage : 'en';
  if (explicitTargetLanguage && VALID_LANGUAGE_CODES.has(explicitTargetLanguage)) {
    return {
      responseLanguage: explicitTargetLanguage,
      detection: detectLanguageFromText(utterance, explicitTargetLanguage),
      switchedByAutoDetect: explicitTargetLanguage !== safePref,
    };
  }

  const detection = detectLanguageFromText(utterance, safePref);
  if (autoDetect && detection.confidence === 'high') {
    return {
      responseLanguage: detection.detectedLang,
      detection,
      switchedByAutoDetect: detection.detectedLang !== safePref,
    };
  }

  return {
    responseLanguage: safePref,
    detection,
    switchedByAutoDetect: false,
  };
}
