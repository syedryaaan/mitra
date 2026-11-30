/**
 * MandiMitra Contextual Conversational AI & NLU Engine.
 * Handles Siri-like intent routing, voice commands, multi-turn dialogue state,
 * one-shot & incremental crop-sale extraction, follow-up corrections, financial queries,
 * transaction search/explain/update/delete-with-confirmation, and multilingual responses (hi, te, en).
 */

import {
  CROP_LABELS_12,
  UNIT_LABELS_12,
  buildSummaryText12,
  cropLabel12,
  say12,
  unitLabel12,
} from './i18nReplies.js';
import { resolveConversationLanguage } from './languageDetector.js';

export const INTENTS = {
  GENERAL_CONVERSATION: 'GENERAL_CONVERSATION',
  GENERAL_KNOWLEDGE: 'GENERAL_KNOWLEDGE',
  FARMING_QUERY: 'FARMING_QUERY',
  FINANCIAL_QUERY: 'FINANCIAL_QUERY',
  CREATE_TRANSACTION: 'CREATE_TRANSACTION',
  UPDATE_TRANSACTION: 'UPDATE_TRANSACTION',
  DELETE_TRANSACTION: 'DELETE_TRANSACTION',
  LANGUAGE_CHANGE: 'LANGUAGE_CHANGE',
  REPEAT_RESPONSE: 'REPEAT_RESPONSE',
  STOP_SPEAKING: 'STOP_SPEAKING',
  HELP: 'HELP',
  UNKNOWN: 'UNKNOWN',
};

function mergeKeywords(baseObj, labelObj) {
  const out = {};
  for (const [key, baseList] of Object.entries(baseObj)) {
    const extra = labelObj[key] ? Object.values(labelObj[key]) : [];
    out[key] = Array.from(new Set([...baseList, ...extra]));
  }
  return out;
}

const CROP_KEYWORDS = mergeKeywords(
  {
    Wheat: ['wheat', 'gehun', 'gehu', 'gehoon', 'गेहूं', 'गेहूँ', 'गेंहू', 'gahu', 'godhuma', 'godhumalu', 'godhumai', 'kanak'],
    Rice: ['rice', 'paddy', 'chawal', 'dhan', 'dhaan', 'chaul', 'tandul', 'biyyam', 'vari', 'dhanyam', 'arisi', 'akki'],
    Tomatoes: ['tomato', 'tomatoes', 'tamatar', 'tamata', 'thakkali'],
    Onion: ['onion', 'onions', 'pyaz', 'pyaj', 'kanda', 'ullipaya', 'ulli', 'vengayam', 'eerulli'],
    Potato: ['potato', 'potatoes', 'aloo', 'alu', 'batata', 'bangaladumpa', 'urulaikizhangu', 'alugadde'],
    Maize: ['maize', 'corn', 'makka', 'makkai', 'bhutta', 'mokkajonna', 'cholam'],
    Cotton: ['cotton', 'kapas', 'kapus', 'rui', 'patti', 'paruthi', 'kapaah'],
    Soybean: ['soybean', 'soya', 'soyabean'],
    Mustard: ['mustard', 'sarson', 'sarso', 'rai', 'avalu', 'kadugu', 'sasuve'],
    Chickpea: ['chickpea', 'chana', 'gram', 'senagalu', 'harbhara', 'kadale'],
    Chilli: ['chilli', 'chili', 'mirch', 'mirchi', 'mirapa', 'mirchi'],
    Groundnut: ['groundnut', 'peanut', 'moongfali', 'mungfali', 'verusenaga', 'shengdana', 'magfali'],
    Sugarcane: ['sugarcane', 'ganna', 'cheruku', 'oos', 'karumbu', 'kabbu'],
  },
  CROP_LABELS_12
);

const UNIT_KEYWORDS = mergeKeywords(
  {
    Quintal: ['quintal', 'quintals', 'kwintal', 'qtl', 'क्विंटल', 'क्विन्टल', 'कविंटल', 'कुंतल', 'క్వింటాల్', 'క్వింటాలు', 'క్వింటాళ్లు', 'క్వింటాళ్ల'],
    Kg: ['kg', 'kilo', 'kilos', 'kilogram', 'kilograms', 'किलो', 'किलोग्राम', 'కిలో', 'కిలోలు', 'కేజీ'],
    Ton: ['ton', 'tons', 'tonne', 'tonnes', 'टन', 'టన్ను', 'టన్నులు'],
    Bag: ['bag', 'bags', 'bori', 'boriya', 'basta', 'pote', 'बोरी', 'बोरा', 'బస్తా', 'బస్తాలు'],
  },
  UNIT_LABELS_12
);

const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000, lakh: 100000,
  ek: 1, एक: 1, do: 2, दो: 2, teen: 3, तीन: 3, char: 4, chaar: 4, चार: 4,
  paanch: 5, panch: 5, पांच: 5, पाँच: 5, chhe: 6, che: 6, छह: 6, saat: 7, सात: 7,
  aath: 8, आठ: 8, nau: 9, नौ: 9, das: 10, दस: 10, gyarah: 11, ग्यारह: 11,
  barah: 12, बारह: 12, pandrah: 15, पंद्रह: 15, bees: 20, बीस: 20, baais: 22, बाईस: 22,
  pachees: 25, पच्चीस: 25, tees: 30, तीस: 30, chalis: 40, चालीस: 40,
  pachas: 50, pachaas: 50, पचास: 50, saath: 60, साठ: 60, sattar: 70, सत्तर: 70,
  assi: 80, अस्सी: 80, nabbe: 90, नब्बे: 90, sau: 100, सौ: 100,
  hazar: 1000, hazaar: 1000, हजार: 1000, हज़ार: 1000, लाख: 100000,
  okati: 1, oka: 1, ఒకటి: 1, ఒక: 1, rendu: 2, రెండు: 2, mudu: 3, moodu: 3, మూడు: 3,
  nalugu: 4, నాలుగు: 4, aidu: 5, ayidu: 5, ఐదు: 5, aaru: 6, ఆరు: 6, edu: 7, ఏడు: 7,
  enimidi: 8, ఎనిమిది: 8, tommidi: 9, తొమ్మిది: 9, padi: 10, పది: 10,
  iravai: 20, ఇరవై: 20, muppai: 30, ముప్పై: 30, nalabhai: 40, నలభై: 40,
  yabhai: 50, యాభై: 50, vanda: 100, vandalu: 100, వంద: 100, వందలు: 100, వందల: 100,
  veyi: 1000, velu: 1000, వేయి: 1000, వేలు: 1000, వేల: 1000, laksha: 100000, లక్ష: 100000,
};

function normalizeDigits(input) {
  let text = String(input || '');
  const ranges = [0x0966, 0x0c66, 0x09e6, 0x0be6, 0x0ae6, 0x0ce6, 0x0d66, 0x0a66, 0x0b66, 0x06f0, 0x0660];
  for (const base of ranges) {
    const rx = new RegExp(`[${String.fromCharCode(base)}-${String.fromCharCode(base + 9)}]`, 'g');
    text = text.replace(rx, (ch) => String(ch.charCodeAt(0) - base));
  }
  return text;
}

function stripPunct(token) {
  return String(token || '').replace(/[^\p{L}\p{M}\p{N}.]/gu, '');
}

export function extractNumbers(rawText) {
  const cleaned = normalizeDigits(rawText).toLowerCase().replace(/,/g, '');
  const tokens = cleaned.split(/[\s₹]+/).filter(Boolean);
  const results = [];
  let i = 0;

  while (i < tokens.length) {
    const tok = stripPunct(tokens[i]);
    if (!tok) {
      i += 1;
      continue;
    }

    if (/^\d+(\.\d+)?$/.test(tok)) {
      let val = parseFloat(tok);
      const nextTok = stripPunct(tokens[i + 1] || '');
      if (NUMBER_WORDS[nextTok] === 100 || NUMBER_WORDS[nextTok] === 1000 || NUMBER_WORDS[nextTok] === 100000) {
        val *= NUMBER_WORDS[nextTok];
        i += 2;
      } else {
        i += 1;
      }
      results.push(val);
      continue;
    }

    if (NUMBER_WORDS[tok] !== undefined) {
      let current = 0;
      let total = 0;
      let consumed = false;
      while (i < tokens.length) {
        const w = stripPunct(tokens[i]);
        const num = NUMBER_WORDS[w];
        if (num === undefined) break;
        consumed = true;
        if (num === 100) current = (current || 1) * 100;
        else if (num === 1000 || num === 100000) {
          total += (current || 1) * num;
          current = 0;
        } else {
          current += num;
        }
        i += 1;
      }
      if (consumed) {
        results.push(total + current);
        continue;
      }
    }
    i += 1;
  }
  return results;
}

function detectCrop(text) {
  const lower = text.toLowerCase();
  for (const [crop, kws] of Object.entries(CROP_KEYWORDS)) {
    if (kws.some((kw) => lower.includes(kw.toLowerCase()))) return crop;
  }
  return null;
}

function detectUnit(text) {
  const lower = text.toLowerCase();
  for (const [unit, kws] of Object.entries(UNIT_KEYWORDS)) {
    if (kws.some((kw) => lower.includes(kw.toLowerCase()))) return unit;
  }
  return null;
}

const WAKE_PHRASE_REGEX =
  /^(?:(?:hey|hi|hello|namaste|ok|okay|हे|हलो|नमस्ते|హే|హాయ్|హలో|నమస్తే|ہے|ہیلو|হে|হ্যালো|ஹே|ஹலோ|હે|ಹೇ|ഹേ|ਹੇ|ହେ)[\s,]*(?:mandi\s*mitra|mitra|मंडी\s*मित्र|मित्रा|मित्र|మండి\s*మిత్ర|మిత్రా|మిత్ర|مندي\s*مترا|مترا|মান্ডি\s*মিত্রা|মিত্রা|மண்டி\s*மித்ரா|மித்ரா|મંડી\s*મિત્રા|મિત્રા|ಮಂಡಿ\s*ಮಿತ್ರಾ|ಮಿತ್ರಾ|മണ്ടി\s*മിത്രാ|മിത്രാ|ਮੰਡੀ\s*ਮਿਤਰਾ|ਮਿਤਰਾ|ମଣ୍ଡି\s*ମିତ୍ରା|ମିତ୍ରା)[\s,।!?.:-]*)/i;

export function extractWakePhrase(text) {
  const raw = String(text || '').trim();
  const match = raw.match(WAKE_PHRASE_REGEX);
  if (!match) {
    return { woken: false, phrase: null, stripped: raw };
  }
  return {
    woken: true,
    phrase: match[0].trim(),
    stripped: raw.slice(match[0].length).trim(),
  };
}

function stripWakePhrase(text) {
  return extractWakePhrase(text).stripped;
}

function fmtINR(num) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: Number(num) % 1 === 0 ? 0 : 2,
  }).format(Number(num || 0));
}

function cropLabel(crop, lang) {
  return cropLabel12(crop, lang);
}

function unitLabel(unit, lang) {
  return unitLabel12(unit, lang);
}

function computeDraftMetrics(draft) {
  const qty = Math.max(0, Number(draft.quantity) || 0);
  const price = Math.max(0, Number(draft.pricePerUnit) || 0);
  const gross = Math.round((qty * price + Number.EPSILON) * 100) / 100;
  const transport = Math.max(0, Number(draft.transportCharge) || 0);
  const mandiFee = Math.max(0, Number(draft.mandiFee) || 0);
  const hammali = Math.max(0, Number(draft.hammaliCharge) || 0);
  const other = Math.max(0, Number(draft.otherDeduction) || 0);
  const totalDeductions = Math.round((transport + mandiFee + hammali + other + Number.EPSILON) * 100) / 100;
  const net = Math.max(0, Math.round((gross - totalDeductions + Number.EPSILON) * 100) / 100);

  let received = Number(draft.amountReceived);
  if (!Number.isFinite(received) || received < 0) received = 0;
  if (draft.paymentStatus === 'Fully Paid' && !draft.manualAmountOverride) {
    received = net;
  } else if (draft.paymentStatus === 'Pending' && !draft.manualAmountOverride) {
    received = 0;
  }
  if (received > net) received = net;
  const outstanding = Math.max(0, Math.round((net - received + Number.EPSILON) * 100) / 100);

  let status = draft.paymentStatus || 'Pending';
  if (draft.paymentAnswered) {
    if (net > 0 && outstanding === 0) status = 'Fully Paid';
    else if (received > 0 && outstanding > 0) status = 'Partially Paid';
    else status = 'Pending';
  }

  return {
    grossAmount: gross,
    totalDeductions,
    netAmount: net,
    amountReceived: received,
    outstandingAmount: outstanding,
    paymentStatus: status,
  };
}

function say(lang, hi, te, en) {
  if (lang === 'hi') return hi;
  if (lang === 'te') return te;
  return en;
}

function emptyDraft(defaultUnit = 'Quintal', defaultMandi = 'Local Mandi') {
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

function buildSummaryText(draft, metrics, lang) {
  return buildSummaryText12(draft, metrics, lang, fmtINR);
}

/**
 * Extract structured sale slots from a single natural sentence (supports one-shot and partial updates).
 */
function extractSaleSlots(rawText, pendingSlot) {
  const normalized = normalizeDigits(rawText).toLowerCase();
  const numbers = extractNumbers(rawText);
  const cropName = detectCrop(normalized);
  const unit = detectUnit(normalized);

  const slots = {
    cropName,
    unit,
    quantity: null,
    pricePerUnit: null,
    transportCharge: null,
    mandiFee: null,
    hammaliCharge: null,
    otherDeduction: null,
    noDeductions: false,
    paymentStatus: null,
    amountReceived: null,
    ambiguousCandidates: null,
  };

  if (
    numbers.length >= 2 &&
    (/\b(or|ya|leka)\b/i.test(normalized) || /(^|[^\p{L}\p{M}])(లేక|या)(?=[^\p{L}\p{M}]|$)/u.test(rawText))
  ) {
    if (!cropName && pendingSlot === 'price') {
      slots.ambiguousCandidates = [numbers[0], numbers[1]];
      return slots;
    }
    if (cropName || pendingSlot === 'crop' || pendingSlot === 'quantity') {
      slots.ambiguousCandidates = [numbers[0], numbers[1]];
      return slots;
    }
  }

  // No-deduction intent
  if (
    /\b(no|none|nothing|zero|nahi|nahin|koi nahi|kuch nahi|ledu|emi ledu)\b/i.test(normalized) ||
    /(नहीं|कोई नहीं|कुछ नहीं|లేదు|ఏమీ లేదు)/.test(rawText)
  ) {
    if (pendingSlot === 'deductions') {
      slots.noDeductions = true;
    }
  }

  // Split into clauses to bind numbers cleanly to crop qty, price, deductions, and payment
  const clauses = normalized.split(/[,.;&]|\b(?:aur|and|plus|with|then|mariyu)\b|మరియు|और|तथा/i);
  for (const clause of clauses) {
    const cNums = extractNumbers(clause);
    if (cNums.length === 0) continue;
    const val = cNums[0];

    if (/(transport|bhada|kiraya|gaadi|tractor|truck|किराया|भाड़ा|ट्रांसपोर्ट|రవాణా|ట్రాన్స్|వాహన)/.test(clause)) {
      slots.transportCharge = (slots.transportCharge || 0) + val;
    } else if (/(mandi\s*(?:fee|fees|charge|charges|shulk|tax|cess|kharch)|market\s*(?:fee|charge)|tax|cess|\bfee\b|\bcharge\b|मंडी\s*(?:शुल्क|चार्ज|खर्च)|शुल्क|ఫీజు|ఛార్జ్)/.test(clause)) {
      slots.mandiFee = (slots.mandiFee || 0) + val;
    } else if (/(hammali|labour|labor|coolie|tulai|loading|हम्माली|मजदूरी|तुलाई|హమాలీ|కూలీ)/.test(clause)) {
      slots.hammaliCharge = (slots.hammaliCharge || 0) + val;
    } else if (/(received|paid|mila|mile|mil|vachindi|vachayi|अदा|मिले|मिला|అందింది|వచ్చింది)/.test(clause)) {
      slots.amountReceived = val;
      slots.paymentStatus = 'Partially Paid';
    } else if (
      /(bhav|rate|price|per|prati|at\s|@|rupaye|rupees|rupayalu|रुपये|रुपए|भाव|दर|రూపాయల|రూపాయలు|ధర|روپے|ٹاکا|টাকা|ரூபாய்|रुपया|રૂપિયા|ರೂಪಾಯಿ|രൂപ|ਰੁਪਏ|ਟଙ୍କା|ଟଙ୍କା)/.test(
        clause
      ) &&
      !detectCrop(clause)
    ) {
      slots.pricePerUnit = val;
    } else if (detectCrop(clause) || detectUnit(clause)) {
      // A clause with crop/unit and two numbers like "20 quintals wheat at 2200 rupees"
      if (
        cNums.length >= 2 &&
        /(at\s|@|bhav|rate|price|per|prati|rupaye|rupees|रुपये|भाव|రూపాయ|ధర|روپے|টাকা|ரூபாய்|रुपया|રૂપિયા|ರೂಪಾಯಿ|രൂപ|ਰੁਪਏ|ਟଙ୍କା|ଟଙ୍କା)/.test(
          clause
        )
      ) {
        slots.quantity = cNums[0];
        slots.pricePerUnit = cNums[1];
      } else if (pendingSlot === 'price' && !detectCrop(clause)) {
        slots.pricePerUnit = val;
      } else {
        slots.quantity = val;
      }
    } else if (pendingSlot === 'price') {
      slots.pricePerUnit = val;
    } else if (pendingSlot === 'transport') {
      slots.transportCharge = val;
    } else if (pendingSlot === 'mandiFee') {
      slots.mandiFee = val;
    } else if (pendingSlot === 'deductions') {
      slots.otherDeduction = (slots.otherDeduction || 0) + val;
    } else if (pendingSlot === 'payment' || pendingSlot === 'payment_partial') {
      slots.amountReceived = val;
      slots.paymentStatus = 'Partially Paid';
    } else if (pendingSlot === 'quantity') {
      slots.quantity = val;
    }
  }

  // Detect explicit payment statuses even without numbers
  const hasFullWord =
    /\b(yes|haan|han|ha|ji|full|poora|pura|poori|mil gaya|mil gaye|paid|received|avunu|mottham|vachindi|vachayi)\b/i.test(normalized) ||
    /(हाँ|हां|जी|पूरा|पूर्ण|मिल गया|मिल गए|అవును|పూర్తి|మొత్తం|వచ్చింది|వచ్చాయి)/.test(rawText);
  const hasPendingWord =
    /\b(pending|unpaid|nahi|nahin|baaki|baki|udhar|ledu|racedu|rale)\b/i.test(normalized) ||
    /(नहीं|बकाया|उधार|లేదు|బాకీ|బకాయి|రాలేదు)/.test(rawText);
  const hasPartialWord =
    /\b(partial|part|half|adha|aadha|kuch|thoda|konchem|sagam)\b/i.test(normalized) ||
    /(आधा|कुछ|आंशिक|अधूरा|కొంత|సగం)/.test(rawText);

  if (slots.amountReceived !== null) {
    slots.paymentStatus = 'Partially Paid';
  } else if (hasPartialWord) {
    slots.paymentStatus = 'Partially Paid';
  } else if (hasPendingWord && (pendingSlot === 'payment' || /\b(pending|baaki|baki|unpaid|udhar|బకాయి|బాకీ|बकाया)\b/i.test(normalized))) {
    slots.paymentStatus = 'Pending';
    slots.amountReceived = 0;
  } else if (hasFullWord && pendingSlot === 'payment') {
    slots.paymentStatus = 'Fully Paid';
  }

  return slots;
}

function detectTargetLanguage(normalized, stripped) {
  if (/\b(hindi|hinglish)\b/i.test(normalized) || /(हिंदी|हिन्दी)/.test(stripped)) return 'hi';
  if (/\b(telugu)\b/i.test(normalized) || /(తెలుగు)/.test(stripped)) return 'te';
  if (/\b(urdu)\b/i.test(normalized) || /(اردو)/.test(stripped)) return 'ur';
  if (/\b(bengali|bangla)\b/i.test(normalized) || /(বাংলা)/.test(stripped)) return 'bn';
  if (/\b(tamil)\b/i.test(normalized) || /(தமிழ்)/.test(stripped)) return 'ta';
  if (/\b(marathi)\b/i.test(normalized) || /(मराठी)/.test(stripped)) return 'mr';
  if (/\b(gujarati)\b/i.test(normalized) || /(ગુજરાતી)/.test(stripped)) return 'gu';
  if (/\b(kannada)\b/i.test(normalized) || /(ಕನ್ನಡ)/.test(stripped)) return 'kn';
  if (/\b(malayalam)\b/i.test(normalized) || /(മലയാളം)/.test(stripped)) return 'ml';
  if (/\b(punjabi)\b/i.test(normalized) || /(ਪੰਜਾਬੀ)/.test(stripped)) return 'pa';
  if (/\b(odia|oriya)\b/i.test(normalized) || /(ଓଡ଼ିଆ)/.test(stripped)) return 'or';
  if (/\b(english|अंग्रेजी|ఇంగ్లీష్)\b/i.test(normalized) || /(अंग्रेजी|ఇంగ్లీష్)/.test(stripped)) return 'en';
  return null;
}

function isVoiceControlUtterance(normalized, stripped) {
  const stopSpeaking =
    /\b(stop speaking|stop talking|be quiet|quiet please|silence|shut up|chup raho|awaaz band|awaz band)\b/i.test(normalized) ||
    /(चुप|आवाज़ बंद|बोलना बंद|మాట్లాడటం ఆపు|ఆపు)/.test(stripped);
  const repeat =
    /\b(repeat|repeat that|repeat your last answer|say that again|tell me again|phir se bolo|dobara|firse)\b/i.test(normalized) ||
    /(दोबारा|फिर से|మళ్ళీ చెప్పు|మరోసారి)/.test(stripped);
  const changeLang =
    ((/\b(change|switch|set|talk|speak|talk to me|speak in|mein baat|lo matladu)\b/i.test(normalized) ||
      /(भाषा|बदल|बोलो|మాట్లాడు)/.test(stripped)) &&
      detectTargetLanguage(normalized, stripped) &&
      !/\bexplain\b/i.test(normalized));
  const rateChange =
    /\b(speak slower|speak more slowly|talk slower|slow down|dheere bolo|speak faster|talk faster|tez bolo|nemmadiga)\b/i.test(normalized) ||
    /(धीरे बोलो|तेज़ बोलो|నెమ్మదిగా చెప్పు)/.test(stripped);
  return { stopSpeaking, repeat, changeLang, rateChange };
}

function isGeneralOrKnowledgeCandidate(normalized, stripped) {
  const generalChat =
    /\b(how are you|what are you doing|good morning|good afternoon|good evening|good night|thank you|thanks|shukriya|dhanyawad|dhanyavaad|who developed you|who made you|who created you|who are you|tell me a joke|joke|chutkula|something interesting|what can you do|can you help|help me|remind me|what did we discuss)\b/i.test(
      normalized
    ) ||
    /(कैसे हो|सुप्रभात|शुक्रिया|धन्यवाद|चुटकुला|जोक|किसने बनाया|तुम कौन|क्या कर सकते|मदद|याद दिलाओ|ఎలా ఉన్నారు|శుభోదయం|ధన్యవాదాలు|జోక్|సహాయం)/.test(
      stripped
    );

  const liveMarketPriceQuestion =
    /\b(today'?s?\s+(?:mandi|market)\s+(?:price|rate)|(?:mandi|market)\s+(?:price|rate)\s+today|live\s+(?:mandi|market)\s+(?:price|rate))\b/i.test(
      normalized
    ) || /(आज\s+का\s+मंडी\s+भाव|ఈరోజు\s+మార్కెట్\s+ధర|నేటి\s+ధర)/.test(stripped);

  const knowledgeQuestion =
    liveMarketPriceQuestion ||
    (/\b(capital of|photosynthesis|why is the sky|today'?s date|what date is|what day is|artificial intelligence|javascript|explain\b|what is\b|who is\b|why does\b|why is\b|how to grow|fertilizer|irrigation|weather)\b/i.test(
      normalized
    ) && !/\b(earning|earnings|pending|sale|sales|sold|profit|transaction|transactions|deduction|transportation|mandi fee|price|bhav)\b/i.test(normalized));

  return generalChat || knowledgeQuestion;
}

export function shouldUseGeneralAI(utterance, conversationState = {}) {
  const raw = String(utterance || '').trim();
  const stripped = stripWakePhrase(raw);
  const normalized = normalizeDigits(stripped || raw).toLowerCase();
  if (!normalized || conversationState?.pendingConfirmation) return false;
  const controls = isVoiceControlUtterance(normalized, stripped);
  if (controls.stopSpeaking || controls.repeat || controls.changeLang || controls.rateChange) {
    return false;
  }
  if (isGeneralOrKnowledgeCandidate(normalized, stripped)) return true;

  // Also trigger Siri-like AI when utterance does NOT look like a clear financial query or active sale entry
  const hasFinancialSignal =
    /\b(earn|earning|earnings|pending|baaki|deduct|deduction|transportation|profit|profitable|compare|latest|last transaction|sold|sell|becha|bechi|ammanu|delete|remove|correct|update|quintal|kilo|kg|ton|bag|rupaye|rupees)\b/i.test(
      normalized
    ) || Boolean(conversationState?.draft?.active);

  return !hasFinancialSignal;
}

/**
 * Main conversational assistant turn processor.
 */
export function processAssistantTurn(params) {
  const raw = String(params?.utterance || '').trim();
  const wakeInfo = extractWakePhrase(raw);
  const stripped = wakeInfo.stripped;
  const resolvedLang = resolveConversationLanguage({
    utterance: stripped || raw,
    preferredLanguage: params?.language || 'en',
    autoDetect: Boolean(params?.autoDetect),
  });
  const language = resolvedLang.responseLanguage;
  const detectedLanguage = resolvedLang.detection?.detectedLang || language;

  const result = processAssistantTurnCore({
    ...params,
    raw,
    wakeInfo,
    stripped,
    language,
    detectedLanguage,
  });

  return {
    intent: INTENTS.UNKNOWN,
    clientAction: null,
    ...result,
    responseLanguage: result.responseLanguage || language,
    detectedLanguage: result.detectedLanguage || detectedLanguage,
  };
}

function processAssistantTurnCore({
  raw,
  wakeInfo,
  stripped,
  language,
  detectedLanguage,
  conversationState = {},
  conversationHistory = [],
  transactions = [],
  defaultUnit = 'Quintal',
  defaultMandi = 'Local Mandi',
  aiExtracted = null,
  aiTurn = null,
}) {

  const state = {
    draft: { ...emptyDraft(defaultUnit, defaultMandi), ...(conversationState.draft || {}) },
    pendingSlot: conversationState.pendingSlot || null,
    lastModifiedField: conversationState.lastModifiedField || null,
    pendingConfirmation: conversationState.pendingConfirmation || null,
    lastReferencedTxId: conversationState.lastReferencedTxId || null,
    lastIntent: conversationState.lastIntent || null,
  };

  if (!raw) {
    return {
      intent: INTENTS.UNKNOWN,
      responseLanguage: language,
      detectedLanguage,
      reply: say(
        language,
        'माफ़ कीजिए, मुझे साफ़ सुनाई नहीं दिया। कृपया दोबारा बोलिए।',
        'క్షమించండి, నాకు స్పష్టంగా వినిపించలేదు. దయచేసి మళ్లీ చెప్పండి.',
        'I could not understand that clearly. Could you please repeat?'
      ),
      nextState: state,
      action: null,
      clientAction: null,
      cards: [],
    };
  }

  const normalized = normalizeDigits(stripped || raw).toLowerCase();

  // 0. Assistant & Voice Control Commands (Stop speaking, Repeat, Language Switch, Speech Speed)
  const controls = isVoiceControlUtterance(normalized, stripped);
  if (controls.stopSpeaking) {
    state.lastIntent = INTENTS.STOP_SPEAKING;
    return {
      intent: INTENTS.STOP_SPEAKING,
      reply: say(language, 'ठीक है, मैं रुक गया हूँ।', 'సరే, ఆపుతున్నాను.', 'Okay, stopped.'),
      nextState: state,
      action: null,
      clientAction: { type: 'STOP_SPEAKING' },
      cards: [],
    };
  }

  if (controls.repeat) {
    const lastAssistant = Array.isArray(conversationHistory)
      ? [...conversationHistory].reverse().find((m) => m?.role === 'assistant' && m?.text)
      : null;
    state.lastIntent = INTENTS.REPEAT_RESPONSE;
    return {
      intent: INTENTS.REPEAT_RESPONSE,
      reply:
        lastAssistant?.text ||
        say(
          language,
          'मैंने अभी कोई पिछला जवाब नहीं दिया है। आप अपना सवाल पूछ सकते हैं।',
          'నేను ఇంకా మునుపటి సమాధానం ఇవ్వలేదు. మీరు మీ ప్రశ్న అడగవచ్చు.',
          'I have not answered a previous question in this chat yet. How can I help you?'
        ),
      nextState: state,
      action: null,
      clientAction: { type: 'REPEAT_LAST' },
      cards: [],
    };
  }

  if (controls.changeLang) {
    const targetLang = detectTargetLanguage(normalized, stripped) || language;
    state.lastIntent = INTENTS.LANGUAGE_CHANGE;
    return {
      intent: INTENTS.LANGUAGE_CHANGE,
      responseLanguage: targetLang,
      detectedLanguage: targetLang,
      reply: say12(targetLang, 'languageSwitched'),
      nextState: state,
      action: null,
      clientAction: { type: 'SET_LANGUAGE', language: targetLang },
      cards: [],
    };
  }

  if (controls.rateChange) {
    const isSlower = /\b(slow|slower|slowly|dheere|nemmadiga)\b/i.test(normalized) || /(धीरे|నెమ్మదిగా)/.test(stripped);
    const nextRate = isSlower ? 0.85 : 1.1;
    state.lastIntent = INTENTS.GENERAL_CONVERSATION;
    return {
      intent: INTENTS.GENERAL_CONVERSATION,
      reply: isSlower
        ? say(language, 'ठीक है, अब मैं थोड़ा धीरे बोलूँगा।', 'సరే, ఇకనుండి కొంచెం నెమ్మదిగా మాట్లాడుతాను.', 'Okay, I will speak more slowly now.')
        : say(language, 'ठीक है, अब मैं थोड़ा तेज़ बोलूँगा।', 'సరే, ఇకనుండి కొంచెం వేగంగా మాట్లాడుతాను.', 'Okay, I will speak a bit faster now.'),
      nextState: state,
      action: null,
      clientAction: { type: 'SET_TTS_RATE', rate: nextRate },
      cards: [],
    };
  }

  // 1. Wake-phrase only or bare greeting when no pending confirmation
  if (!stripped || (/^(namaste|hello|hi|hey|good morning|good evening|नमस्ते|నమస్తే|سلام|নমস্কার|வணக்கம்|नमस्कार|નમસ્તે|ನಮಸ್ಕಾರ|നമസ്കാരം|ਸਤ ਸ੍ਰੀ ਅਕਾਲ|ନମସ୍କାର)$/i.test(stripped) && !state.pendingConfirmation && !state.draft.active)) {
    state.lastIntent = INTENTS.GENERAL_CONVERSATION;
    return {
      intent: INTENTS.GENERAL_CONVERSATION,
      responseLanguage: language,
      detectedLanguage,
      reply: say12(language, wakeInfo.woken && !stripped ? 'wakeAckShort' : 'wakeAckGreeting'),
      nextState: state,
      action: null,
      clientAction: null,
      cards: [],
    };
  }

  // 2. Handle pending destructive or edit confirmation (e.g., Delete transaction)
  if (state.pendingConfirmation) {
    const isYes =
      /\b(yes|haan|han|ha|ji|confirm|delete|ok|okay|kar do|kardo|avunu|cheyyandi)\b/i.test(normalized) ||
      /(हाँ|हां|कर दो|हटा|అవును|తొలగించు)/.test(stripped);
    const isNo =
      /\b(no|cancel|nahi|nahin|ruko|mat|vaddu|ledu)\b/i.test(normalized) ||
      /(नहीं|मत|रद्द|వద్దు|రద్దు)/.test(stripped);

    if (isYes || /(ہاں|جی|হ্যাঁ|ஆமாம்|होय|હા|ಹೌದು|അതെ|ਹਾਂ|ହଁ)/.test(stripped)) {
      const conf = state.pendingConfirmation;
      state.pendingConfirmation = null;
      if (conf.type === 'delete') {
        return {
          reply: say(
            language,
            'ठीक है, वह लेन-देन हटा दिया गया है।',
            'సరే, ఆ లావాదేవీని తొలగించాము.',
            'Done. That transaction has been deleted.'
          ),
          nextState: state,
          action: { type: 'DELETE_TRANSACTION', id: conf.targetId },
          cards: [],
        };
      }
      if (conf.type === 'update') {
        return {
          reply: say(
            language,
            `ठीक है, भाव ${fmtINR(conf.updates.pricePerUnit)} पर अपडेट कर दिया गया है।`,
            `సరే, ధర ${fmtINR(conf.updates.pricePerUnit)} కి మార్చబడింది.`,
            `Updated the selling price to ${fmtINR(conf.updates.pricePerUnit)}.`
          ),
          nextState: state,
          action: { type: 'UPDATE_TRANSACTION', id: conf.targetId, updates: conf.updates },
          cards: [],
        };
      }
    }

    if (isNo) {
      state.pendingConfirmation = null;
      return {
        reply: say(
          language,
          'ठीक है, कोई बदलाव नहीं किया गया।',
          'సరే, ఎలాంటి మార్పు చేయలేదు.',
          'Okay, I cancelled that action. Nothing was changed.'
        ),
        nextState: state,
        action: null,
        cards: [],
      };
    }
  }

  // 3. Cancel / Reset active draft
  if (
    (/\b(cancel|reset|start over|abort|band karo|chhodo)\b/i.test(normalized) ||
      /(रद्द|छोड़ो|बंद करो|రద్దు)/.test(stripped)) &&
    state.draft.active
  ) {
    return {
      reply: say(
        language,
        'ठीक है, मैंने यह बिक्री रद्द कर दी है। जब चाहें नया हिसाब बोल सकते हैं।',
        'సరే, ఈ అమ్మకం నమోదును రద్దు చేశాను. మీరు కొత్తగా ప్రారంభించవచ్చు.',
        'Okay, I cancelled this entry. Tell me whenever you want to start a new one.'
      ),
      nextState: {
        draft: emptyDraft(defaultUnit, defaultMandi),
        pendingSlot: null,
        lastModifiedField: null,
        pendingConfirmation: null,
      },
      action: null,
      cards: [],
    };
  }

  // 4. Financial & Analytics Queries vs Casual / Knowledge Conversation
  const isQuery =
    /\b(how much|earn|earned|earning|earnings|pending|deduct|deduction|deductions|transportation|transport|profit|profitable|highest|best|compare|summarize|summary|show|find|explain|last|latest|recent|yesterday|total|was that|kitna|kitni|kamai|baaki|katauti|pichle|batao|dikhao|samjhao|entha|aadayam|baki|chupinchu)\b/i.test(
      normalized
    ) || /(कितना|कितनी|कमाई|बकाया|कटौती|दिखाओ|बताओ|మునాఫా|లాభం|ఎంత|ఆదాయం|బాకీ|చూపించు)/.test(stripped);

  const isCorrectionOrRecord =
    /\b(sold|sell|record|add|make it|instead|change|update|correct|delete|remove|becha|bechi|likho|jodo|badlo|sudharo|hatao|ammanu|marchu|tolaginchu)\b/i.test(
      normalized
    ) || /(बेचा|बेची|लिखो|जोड़ो|बदलो|सुधार|हटाओ|అమ్మాను|మార్చు|తొలగించు)/.test(stripped);

  // Route clear everyday conversation, general knowledge, or agronomy Q&A away from sale extraction
  if (isGeneralOrKnowledgeCandidate(normalized, stripped)) {
    if (aiTurn?.ok && aiTurn.reply) {
      state.lastIntent = aiTurn.intent || INTENTS.GENERAL_CONVERSATION;
      return {
        intent: state.lastIntent,
        reply: aiTurn.reply,
        nextState: state,
        action: null,
        clientAction: aiTurn.targetLanguage
          ? { type: 'SET_LANGUAGE', language: aiTurn.targetLanguage }
          : null,
        cards: [],
      };
    }

    // Offline / deterministic Siri-like fallback for common everyday questions
    const todayFormatted = new Date().toLocaleDateString(
      language === 'hi' ? 'hi-IN' : language === 'te' ? 'te-IN' : 'en-IN',
      { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
    );

    if (/\b(what can you do|can you help|help me)\b/i.test(normalized) || /(क्या कर सकते|मदद|సహాయం)/.test(stripped)) {
      state.lastIntent = INTENTS.HELP;
      return {
        intent: INTENTS.HELP,
        reply: say(
          language,
          'मैं आपका मंडीमित्र AI साथी हूँ। आप मुझसे सामान्य ज्ञान के सवाल पूछ सकते हैं, भाषा बदल सकते हैं, और बोलकर फसल बिक्री, ट्रांसपोर्ट खर्च, बकाया पैसे और मासिक कमाई का हिसाब रख सकते हैं।',
          'నేను మీ మండిమిత్ర AI సహాయకుడిని. మీరు సాధారణ ప్రశ్నలు అడగవచ్చు, భాష మార్చవచ్చు, అలాగే పంట అమ్మకాలు, ఖర్చులు, బాకీ డబ్బు మరియు నెలవారీ ఆదాయాన్ని వాయిస్ ద్వారా నమోదు చేసి తెలుసుకోవచ్చు.',
          'I am MandiMitra, your personal AI companion. I can answer everyday and general knowledge questions, chat naturally in Hindi, Telugu, or English, record your mandi crop sales by voice, and track your earnings and pending payments.'
        ),
        nextState: state,
        action: null,
        clientAction: null,
        cards: [],
      };
    }

    if (/\b(remind me|what did we discuss)\b/i.test(normalized) || /(याद दिलाओ)/.test(stripped)) {
      const recent = Array.isArray(conversationHistory)
        ? conversationHistory.filter((m) => m?.text).slice(-4)
        : [];
      state.lastIntent = INTENTS.GENERAL_CONVERSATION;
      if (recent.length === 0) {
        return {
          intent: INTENTS.GENERAL_CONVERSATION,
          reply: say(
            language,
            'हमने अभी इस चैट में बातचीत शुरू ही की है। बताइए, आप किस विषय पर बात करना चाहते हैं?',
            'మనం ఇప్పుడే ఈ సంభాషణను ప్రారంభించాము. మీరు ఏమి మాట్లాడాలనుకుంటున్నారు?',
            'We just started this conversation! Feel free to ask me anything or record a crop sale.'
          ),
          nextState: state,
          action: null,
          clientAction: null,
          cards: [],
        };
      }
      const recap = recent.map((m) => `${m.role === 'user' ? 'You' : 'I'}: "${m.text}"`).join(' ');
      return {
        intent: INTENTS.GENERAL_CONVERSATION,
        reply: say(
          language,
          `हमारी पिछली बातचीत: ${recap}`,
          `మనం ఇంతకుముందు మాట్లాడినది: ${recap}`,
          `Here is what we discussed recently: ${recap}`
        ),
        nextState: state,
        action: null,
        clientAction: null,
        cards: [],
      };
    }

    if (/\b(today'?s date|what date|what day)\b/i.test(normalized)) {
      state.lastIntent = INTENTS.GENERAL_KNOWLEDGE;
      return {
        intent: INTENTS.GENERAL_KNOWLEDGE,
        reply: say(
          language,
          `आज की तारीख ${todayFormatted} है।`,
          `ఈరోజు తేదీ ${todayFormatted}.`,
          `Today's date is ${todayFormatted}.`
        ),
        nextState: state,
        action: null,
        clientAction: null,
        cards: [],
      };
    }

    if (/\b(joke|chutkula)\b/i.test(normalized) || /(चुटकुला|जोक|జోక్)/.test(stripped)) {
      state.lastIntent = INTENTS.GENERAL_CONVERSATION;
      return {
        intent: INTENTS.GENERAL_CONVERSATION,
        reply: say(
          language,
          'किसान ने कंप्यूटर से पूछा: मेरी फसल कैसी होगी? कंप्यूटर बोला: चिंता मत करो, मैंने तुम्हारे खेत का बैकअप क्लाउड में सेव कर लिया है—अब बारिश पक्की है!',
          'రైతు తన ఫోన్‌ను అడిగాడు: నా పంట ఎలా ఉంటుంది? ఫోన్ చెప్పింది: చింతించకండి, మీ డేటా అంతా క్లౌడ్‌లో సేవ్ చేశాను, ఇక వర్షం తప్పకుండా పడుతుంది!',
          'Why did the scarecrow win an award at the mandi? Because he was outstanding in his field!'
        ),
        nextState: state,
        action: null,
        clientAction: null,
        cards: [],
      };
    }

    if (/\b(capital of india)\b/i.test(normalized)) {
      state.lastIntent = INTENTS.GENERAL_KNOWLEDGE;
      return {
        intent: INTENTS.GENERAL_KNOWLEDGE,
        reply: say(
          language,
          'भारत की राजधानी नई दिल्ली है।',
          'భారతదేశ రాజధాని న్యూఢిల్లీ.',
          'The capital of India is New Delhi.'
        ),
        nextState: state,
        action: null,
        clientAction: null,
        cards: [],
      };
    }

    if (/\b(who developed you|who made you|who created you|who are you|what are you doing)\b/i.test(normalized) || /(किसने बनाया|तुम कौन)/.test(stripped)) {
      state.lastIntent = INTENTS.GENERAL_CONVERSATION;
      return {
        intent: INTENTS.GENERAL_CONVERSATION,
        reply: say(
          language,
          'मैं मंडीमित्र हूँ, किसानों की मदद के लिए बनाया गया आपका वॉइस AI साथी। अभी मैं आपकी बात सुनने और हिसाब या सवालों में मदद करने के लिए तैयार हूँ।',
          'నేను మండిమిత్రను, రైతులకు సహాయం చేయడానికి రూపొందించిన వాయిస్ AI సహాయకుడిని. మీ ప్రశ్నలకు సమాధానం చెప్పడానికి సిద్ధంగా ఉన్నాను.',
          'I am MandiMitra, your AI voice companion built to assist farmers and answer your everyday questions. Right now I am right here listening and ready to help you!'
        ),
        nextState: state,
        action: null,
        clientAction: null,
        cards: [],
      };
    }

    if (/\b(thank you|thanks|shukriya|dhanyawad|dhanyavaad|good morning|good evening|good afternoon|how are you)\b/i.test(normalized) || /(कैसे हो|सुप्रभात|शुक्रिया|धन्यवाद|ఎలా ఉన్నారు|ధన్యవాదాలు)/.test(stripped)) {
      state.lastIntent = INTENTS.GENERAL_CONVERSATION;
      return {
        intent: INTENTS.GENERAL_CONVERSATION,
        reply: /\b(thank|shukriya|dhanyawad|dhanyavaad)\b/i.test(normalized) || /(शुक्रिया|धन्यवाद|ధన్యవాదాలు)/.test(stripped)
          ? say(language, 'आपका स्वागत है! जब भी जरूरत हो, मुझसे बात करें।', 'మీకు ధన్యవాదాలు! ఎప్పుడైనా నన్ను అడగండి.', 'You are very welcome! Let me know anytime you need help.')
          : say(language, 'मैं बिल्कुल ठीक हूँ! आपका दिन शुभ हो। बताइए, मैं आपकी क्या मदद कर सकता हूँ?', 'నేను చాలా బాగున్నాను! ఈరోజు మీకు ఎలా సహాయం చేయగలను?', 'I am doing great, thank you for asking! How can I help you today?'),
        nextState: state,
        action: null,
        clientAction: null,
        cards: [],
      };
    }

    if (
      /\b(today'?s?\s+(?:mandi|market)\s+(?:price|rate)|(?:mandi|market)\s+(?:price|rate)\s+today|live\s+(?:mandi|market)\s+(?:price|rate))\b/i.test(
        normalized
      ) ||
      /(आज\s+का\s+मंडी\s+भाव|ఈరోజు\s+మార్కెట్\s+ధర|నేటి\s+ధర)/.test(stripped)
    ) {
      state.lastIntent = INTENTS.FARMING_QUERY;
      return {
        intent: INTENTS.FARMING_QUERY,
        responseLanguage: language,
        detectedLanguage,
        reply: say(
          language,
          'लाइव मंडी भाव अभी उपलब्ध नहीं हैं क्योंकि कोई लाइव मार्केट फ़ीड जुड़ी नहीं है। हालाँकि, आप अपने पुराने सौदे के भाव पूछ सकते हैं या आज का सौदा बोलकर दर्ज कर सकते हैं।',
          'ప్రస్తుతం లైవ్ మార్కెట్ ఫీడ్ కనెక్ట్ కానందున ఈరోజు లైవ్ మండి ధరలు అందుబాటులో లేవు. అయితే మీరు మీ పాత అమ్మకాల ధరలు చూడవచ్చు లేదా ఈరోజు అమ్మకాన్ని నమోదు చేయవచ్చు.',
          'Live mandi market prices are not available right now because a live market feed is not connected. However, I can tell you the price from your saved sales or help record today\'s crop sale.'
        ),
        nextState: state,
        action: null,
        clientAction: null,
        cards: [],
      };
    }

    // Other knowledge questions when running purely offline without AI key/network
    state.lastIntent = INTENTS.GENERAL_KNOWLEDGE;
    return {
      intent: INTENTS.GENERAL_KNOWLEDGE,
      responseLanguage: language,
      detectedLanguage,
      reply: say12(language, 'offlineFallback'),
      nextState: state,
      action: null,
      clientAction: null,
      cards: [],
    };
  }

  // Delete transaction command
  if (/\b(delete|remove|hatao|mitao|tolaginchu)\b/i.test(normalized) || /(हटाओ|मिटाओ|తొలగించు)/.test(stripped)) {
    if (!transactions || transactions.length === 0) {
      return {
        reply: say(
          language,
          'आपके खाते में अभी कोई सेव किया हुआ लेन-देन नहीं है।',
          'మీ ఖాతాలో ప్రస్తుతం సేవ్ చేసిన లావాదేవీలు ఏవీ లేవు.',
          'You do not have any saved transactions to delete.'
        ),
        nextState: state,
        action: null,
        cards: [],
      };
    }
    const targetCrop = detectCrop(normalized);
    const target =
      (targetCrop && transactions.find((t) => t.cropName === targetCrop)) || transactions[0];
    state.pendingConfirmation = { type: 'delete', targetId: target.id || target._id };
    return {
      reply: say(
        language,
        `क्या आप वाकई ${cropLabel(target.cropName, language)} (${fmtINR(target.netAmount)}) का यह लेन-देन हटाना चाहते हैं? कृपया "हाँ" या "नहीं" बोलें।`,
        `మీరు ${cropLabel(target.cropName, language)} (${fmtINR(target.netAmount)}) లావాదేవీని తొలగించాలనుకుంటున్నారా? దయచేసి "అవును" లేదా "వద్దు" అని చెప్పండి.`,
        `Are you sure you want to delete your ${target.cropName} transaction of ${fmtINR(target.netAmount)}? Say yes to confirm or cancel.`
      ),
      nextState: state,
      action: null,
      cards: [target],
    };
  }

  // Correct/Update existing saved transaction price (when not actively building a new draft, or mentions yesterday/last)
  if (
    (/\b(yesterday|last|previous|kal|pichla|ninnati)\b/i.test(normalized) || /(कल|पिछला|నిన్నటి)/.test(stripped)) &&
    (/\b(correct|update|change|price|bhav|rate|sudharo|badlo|marchu)\b/i.test(normalized) || /(सुधार|बदलो|भाव|ధర|మార్చు)/.test(stripped))
  ) {
    if (!transactions || transactions.length === 0) {
      return {
        reply: say(
          language,
          'सुधार करने के लिए कोई पिछला लेन-देन नहीं मिला।',
          'సవరించడానికి మునుపటి లావాదేవీ ఏదీ లేదు.',
          'I could not find any saved transaction to update.'
        ),
        nextState: state,
        action: null,
        cards: [],
      };
    }
    const now = Date.now();
    const yesterdayTx =
      transactions.find((t) => {
        const diffDays = (now - new Date(t.transactionDate).getTime()) / (24 * 60 * 60 * 1000);
        return diffDays >= 0.5 && diffDays <= 2.5;
      }) || transactions[0];
    const nums = extractNumbers(stripped);
    if (nums.length === 0 || nums[0] <= 0) {
      return {
        reply: say(
          language,
          `आपका पिछला ${cropLabel(yesterdayTx.cropName, language)} लेन-देन ${fmtINR(yesterdayTx.pricePerUnit)} प्रति ${unitLabel(yesterdayTx.unit, language)} का है। नया भाव क्या रखना है?`,
          `మీ గత ${cropLabel(yesterdayTx.cropName, language)} ధర ${fmtINR(yesterdayTx.pricePerUnit)}. కొత్త ధర ఎంత పెట్టాలి?`,
          `Your ${yesterdayTx.cropName} transaction has a price of ${fmtINR(yesterdayTx.pricePerUnit)} per ${yesterdayTx.unit}. What should the corrected selling price be?`
        ),
        nextState: state,
        action: null,
        cards: [yesterdayTx],
      };
    }
    state.pendingConfirmation = {
      type: 'update',
      targetId: yesterdayTx.id || yesterdayTx._id,
      updates: { pricePerUnit: nums[0] },
    };
    return {
      reply: say(
        language,
        `${cropLabel(yesterdayTx.cropName, language)} का भाव ${fmtINR(yesterdayTx.pricePerUnit)} से बदलकर ${fmtINR(nums[0])} कर दूँ? हाँ या नहीं बोलें।`,
        `${cropLabel(yesterdayTx.cropName, language)} ధరను ${fmtINR(yesterdayTx.pricePerUnit)} నుండి ${fmtINR(nums[0])} కి మార్చమంటారా?`,
        `Should I update your ${yesterdayTx.cropName} selling price from ${fmtINR(yesterdayTx.pricePerUnit)} to ${fmtINR(nums[0])}? Say yes to confirm.`
      ),
      nextState: state,
      action: null,
      cards: [yesterdayTx],
    };
  }

  const isExplicitQuestionPhrase =
    /\b(how much|what is|what was|show|compare|kitna|kitni|entha)\b/i.test(normalized) ||
    /(कितना|कितनी|दिखाओ|बताओ|ఎంత|చూపించు)/.test(stripped);

  // Handle pure financial queries when not answering an active draft slot
  if (
    isQuery &&
    !isCorrectionOrRecord &&
    state.pendingSlot !== 'confirm' &&
    state.pendingSlot !== 'price' &&
    state.pendingSlot !== 'payment' &&
    !(state.pendingSlot === 'deductions' && !isExplicitQuestionPhrase)
  ) {
    const txs = Array.isArray(transactions) ? transactions : [];
    const now = new Date();
    state.lastIntent = INTENTS.FINANCIAL_QUERY;

    // Follow-up: "How much was that?"
    if (/\b(how much was that|that sale|that one)\b/i.test(normalized)) {
      const refTx =
        (state.lastReferencedTxId &&
          txs.find((t) => (t.id || t._id) === state.lastReferencedTxId)) ||
        txs[0];
      if (!refTx) {
        return {
          intent: INTENTS.FINANCIAL_QUERY,
          reply: say(
            language,
            'अभी कोई सेव किया हुआ लेन-देन नहीं मिला।',
            'ఇంకా సేవ్ చేసిన లావాదేవీ ఏదీ కనబడలేదు.',
            'There is no saved transaction to refer to yet.'
          ),
          nextState: state,
          action: null,
          cards: [],
        };
      }
      state.lastReferencedTxId = refTx.id || refTx._id;
      return {
        intent: INTENTS.FINANCIAL_QUERY,
        reply: say(
          language,
          `उस ${cropLabel(refTx.cropName, language)} बिक्री में कुल राशि ${fmtINR(refTx.grossAmount)} और नेट कमाई ${fmtINR(refTx.netAmount)} थी।`,
          `ఆ ${cropLabel(refTx.cropName, language)} అమ్మకంలో మొత్తం ${fmtINR(refTx.grossAmount)}, నికర ఆదాయం ${fmtINR(refTx.netAmount)}.`,
          `That ${refTx.cropName} sale was ${fmtINR(refTx.grossAmount)} gross and ${fmtINR(refTx.netAmount)} net (${fmtINR(refTx.outstandingAmount)} pending).`
        ),
        nextState: state,
        action: null,
        cards: [refTx],
      };
    }

    // Follow-up: "What about yesterday?"
    if (/\b(yesterday|kal|ninnati)\b/i.test(normalized) || /(कल|నిన్న)/.test(stripped)) {
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      const yesterdayStart = todayStart - 24 * 60 * 60 * 1000;
      const yTxs = txs.filter((t) => {
        const ts = new Date(t.transactionDate).getTime();
        return ts >= yesterdayStart && ts < todayStart;
      });
      if (yTxs.length === 0) {
        return {
          intent: INTENTS.FINANCIAL_QUERY,
          reply: say(
            language,
            'कल के दिन कोई बिक्री दर्ज नहीं हुई थी।',
            'నిన్న ఎలాంటి అమ్మకం నమోదు కాలేదు.',
            'You had no recorded sales yesterday.'
          ),
          nextState: state,
          action: null,
          cards: [],
        };
      }
      const yNet = yTxs.reduce((s, t) => s + (Number(t.netAmount) || 0), 0);
      state.lastReferencedTxId = yTxs[0].id || yTxs[0]._id;
      return {
        intent: INTENTS.FINANCIAL_QUERY,
        reply: say(
          language,
          `कल आपने ${yTxs.length} बिक्री से कुल ${fmtINR(yNet)} की नेट कमाई की।`,
          `నిన్న మీరు ${yTxs.length} అమ్మకాల ద్వారా ${fmtINR(yNet)} నికర ఆదాయం పొందారు.`,
          `Yesterday you recorded ${yTxs.length} sale${yTxs.length > 1 ? 's' : ''} with net earnings of ${fmtINR(yNet)}.`
        ),
        nextState: state,
        action: null,
        cards: yTxs.slice(0, 3),
      };
    }

    // Most profitable / highest sale
    if (/\b(most profitable|highest|biggest|best sale|sabse zyada)\b/i.test(normalized) || /(सबसे ज्यादा|अत्यधिक|అత్యధిక)/.test(stripped)) {
      if (txs.length === 0) {
        return {
          intent: INTENTS.FINANCIAL_QUERY,
          reply: say(language, 'अभी कोई लेन-देन दर्ज नहीं है।', 'ఇంకా ఎలాంటి లావాదేవీ నమోదు కాలేదు.', 'You have no saved transactions yet.'),
          nextState: state,
          action: null,
          cards: [],
        };
      }
      const best = txs.reduce((maxTx, cur) =>
        (Number(cur.netAmount) || 0) > (Number(maxTx.netAmount) || 0) ? cur : maxTx
      );
      state.lastReferencedTxId = best.id || best._id;
      return {
        intent: INTENTS.FINANCIAL_QUERY,
        reply: say(
          language,
          `आपकी सबसे ज़्यादा मुनाफ़े वाली बिक्री ${best.quantity} ${unitLabel(best.unit, language)} ${cropLabel(best.cropName, language)} की थी, जिससे ${fmtINR(best.netAmount)} नेट कमाई हुई।`,
          `మీ అత్యంత లాభదాయకమైన అమ్మకం ${best.quantity} ${unitLabel(best.unit, language)} ${cropLabel(best.cropName, language)}, నికర ఆదాయం ${fmtINR(best.netAmount)}.`,
          `Your most profitable sale was ${best.quantity} ${best.unit} of ${best.cropName}, earning ${fmtINR(best.netAmount)} net.`
        ),
        nextState: state,
        action: null,
        cards: [best],
      };
    }

    // Transportation deductions specifically
    if (/\b(transportation|transport|bhada|kiraya)\b/i.test(normalized) || /(ट्रांसपोर्ट|किराया|రవాణా)/.test(stripped)) {
      const totalTransport = txs.reduce((sum, tx) => {
        const items = Array.isArray(tx.deductions) ? tx.deductions : [];
        const txTransport = items
          .filter((d) => d.type === 'transport' || /transport/i.test(d.label || ''))
          .reduce((s, d) => s + (Number(d.amount) || 0), 0);
        return sum + txTransport;
      }, 0);
      return {
        intent: INTENTS.FINANCIAL_QUERY,
        reply: say(
          language,
          `आपके सभी लेन-देन में कुल ट्रांसपोर्ट खर्च ${fmtINR(totalTransport)} रहा है।`,
          `మీ అన్ని లావాదేవీలలో మొత్తం రవాణా ఖర్చు ${fmtINR(totalTransport)}.`,
          `You paid a total of ${fmtINR(totalTransport)} in transportation across ${txs.length} transactions.`
        ),
        nextState: state,
        action: null,
        cards: [],
      };
    }

    // Total / All-time earnings & profit calculation
    if (/\b(total earning|total earnings|overall|calculate my profit|total profit|all time)\b/i.test(normalized)) {
      const totalGross = txs.reduce((s, t) => s + (Number(t.grossAmount) || 0), 0);
      const totalDed = txs.reduce((s, t) => s + (Number(t.totalDeductions) || 0), 0);
      const totalNet = txs.reduce((s, t) => s + (Number(t.netAmount) || 0), 0);
      return {
        intent: INTENTS.FINANCIAL_QUERY,
        reply: say(
          language,
          `आपके सभी ${txs.length} लेन-देन से कुल बिक्री ${fmtINR(totalGross)}, कुल कटौती ${fmtINR(totalDed)} और कुल नेट कमाई ${fmtINR(totalNet)} हुई है।`,
          `మీ మొత్తం ${txs.length} లావాదేవీల ద్వారా మొత్తం అమ్మకం ${fmtINR(totalGross)}, తగ్గింపులు ${fmtINR(totalDed)}, నికర ఆదాయం ${fmtINR(totalNet)}.`,
          `Across ${txs.length} recorded sales, your total gross sales are ${fmtINR(totalGross)}, deductions are ${fmtINR(totalDed)}, and net profit is ${fmtINR(totalNet)}.`
        ),
        nextState: state,
        action: null,
        cards: txs.slice(0, 3),
      };
    }

    // Compare this month vs last month
    if (/\b(compare|tulna|vs|difference)\b/i.test(normalized) || /(तुलना|పోలిక)/.test(stripped)) {
      const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
      const thisMonthNet = txs
        .filter((t) => new Date(t.transactionDate).getTime() >= thisMonthStart)
        .reduce((s, t) => s + (Number(t.netAmount) || 0), 0);
      const lastMonthNet = txs
        .filter((t) => {
          const ts = new Date(t.transactionDate).getTime();
          return ts >= lastMonthStart && ts < thisMonthStart;
        })
        .reduce((s, t) => s + (Number(t.netAmount) || 0), 0);
      return {
        reply: say(
          language,
          `इस महीने आपकी नेट कमाई ${fmtINR(thisMonthNet)} है, जबकि पिछले महीने ${fmtINR(lastMonthNet)} थी।`,
          `ఈ నెల మీ నికర ఆదాయం ${fmtINR(thisMonthNet)}, గత నెలలో ${fmtINR(lastMonthNet)} ఉంది.`,
          `This month your net earnings are ${fmtINR(thisMonthNet)}, compared to ${fmtINR(lastMonthNet)} last month.`
        ),
        nextState: state,
        action: null,
        cards: [],
      };
    }

    // Pending payments
    if (/\b(pending|baaki|baki|due|outstanding|udhar)\b/i.test(normalized) || /(बकाया|బాకీ|బకాయి)/.test(stripped)) {
      const pendingTxs = txs.filter((t) => (Number(t.outstandingAmount) || 0) > 0);
      const totalPending = pendingTxs.reduce((s, t) => s + (Number(t.outstandingAmount) || 0), 0);
      return {
        reply: say(
          language,
          pendingTxs.length > 0
            ? `आपके ${pendingTxs.length} लेन-देन में कुल ${fmtINR(totalPending)} बकाया है।`
            : 'बहुत बढ़िया! आपका कोई भी पैसा बकाया नहीं है।',
          pendingTxs.length > 0
            ? `మీ ${pendingTxs.length} లావాదేవీలలో మొత్తం ${fmtINR(totalPending)} బాకీ ఉంది.`
            : 'చాలా బాగుంది! మీకు ఎలాంటి బాకీ లేదు.',
          pendingTxs.length > 0
            ? `You have ${fmtINR(totalPending)} pending across ${pendingTxs.length} transaction${pendingTxs.length > 1 ? 's' : ''}.`
            : 'Great news! You have zero pending payments.'
        ),
        nextState: state,
        action: null,
        cards: pendingTxs.slice(0, 3),
      };
    }

    // Deductions query
    if (/\b(deduct|deduction|deductions|katauti|charge|charges|fee)\b/i.test(normalized) || /(कटौती|ఖర్చు|తగ్గింపు)/.test(stripped)) {
      const totalDed = txs.reduce((s, t) => s + (Number(t.totalDeductions) || 0), 0);
      return {
        reply: say(
          language,
          `आपके सभी ${txs.length} लेन-देन में कुल कटौती ${fmtINR(totalDed)} रही है।`,
          `మీ మొత్తం ${txs.length} లావాదేవీలలో మొత్తం తగ్గింపులు ${fmtINR(totalDed)}.`,
          `Your total mandi and transport deductions across ${txs.length} transactions are ${fmtINR(totalDed)}.`
        ),
        nextState: state,
        action: null,
        cards: [],
      };
    }

    // Last transaction / explain last payment
    if (/\b(last|latest|recent|explain|aakhiri|pichla)\b/i.test(normalized) || /(आखिरी|पिछला|చివరి)/.test(stripped)) {
      if (txs.length === 0) {
        return {
          reply: say(
            language,
            'अभी कोई लेन-देन दर्ज नहीं है।',
            'ఇంకా ఎలాంటి లావాదేవీ నమోదు కాలేదు.',
            'You have no saved transactions yet.'
          ),
          nextState: state,
          action: null,
          cards: [],
        };
      }
      const last = txs[0];
      return {
        reply: say(
          language,
          `आपका आखिरी लेन-देन ${last.quantity} ${unitLabel(last.unit, language)} ${cropLabel(last.cropName, language)} का था। कुल बिक्री ${fmtINR(last.grossAmount)}, कटौती ${fmtINR(last.totalDeductions)}, नेट कमाई ${fmtINR(last.netAmount)}, मिला पैसा ${fmtINR(last.amountReceived)} और बकाया ${fmtINR(last.outstandingAmount)} है।`,
          `మీ చివరి లావాదేవీ ${last.quantity} ${unitLabel(last.unit, language)} ${cropLabel(last.cropName, language)}. మొత్తం ${fmtINR(last.grossAmount)}, తగ్గింపులు ${fmtINR(last.totalDeductions)}, నికర ఆదాయం ${fmtINR(last.netAmount)}, అందినది ${fmtINR(last.amountReceived)}, బాకీ ${fmtINR(last.outstandingAmount)}.`,
          `Your last transaction was ${last.quantity} ${last.unit} of ${last.cropName}. Gross was ${fmtINR(last.grossAmount)}, deductions ${fmtINR(last.totalDeductions)}, net ${fmtINR(last.netAmount)}, received ${fmtINR(last.amountReceived)}, and pending ${fmtINR(last.outstandingAmount)}.`
        ),
        nextState: state,
        action: null,
        cards: [last],
      };
    }

    // Specific crop query ("Find my rice sales" / "How much wheat did I sell?")
    const queryCrop = detectCrop(normalized);
    if (queryCrop) {
      const matching = txs.filter((t) => t.cropName === queryCrop);
      if (matching.length === 0) {
        return {
          reply: say(
            language,
            `अभी ${cropLabel(queryCrop, language)} की कोई बिक्री दर्ज नहीं है।`,
            `ఇంకా ${cropLabel(queryCrop, language)} అమ్మకాలు నమోదు కాలేదు.`,
            `You do not have any recorded ${queryCrop} sales yet.`
          ),
          nextState: state,
          action: null,
          cards: [],
        };
      }
      const totalNet = matching.reduce((s, t) => s + (Number(t.netAmount) || 0), 0);
      const totalQty = matching.reduce((s, t) => s + (Number(t.quantity) || 0), 0);
      const u = unitLabel(matching[0].unit, language);
      return {
        reply: say(
          language,
          `आपने ${matching.length} बार में कुल ${totalQty} ${u} ${cropLabel(queryCrop, language)} बेचा है, जिससे ${fmtINR(totalNet)} नेट कमाई हुई।`,
          `మీరు ${matching.length} సార్లు మొత్తం ${totalQty} ${u} ${cropLabel(queryCrop, language)} అమ్మారు, నికర ఆదాయం ${fmtINR(totalNet)}.`,
          `You sold ${totalQty} ${matching[0].unit} of ${queryCrop} across ${matching.length} sale${matching.length > 1 ? 's' : ''}, earning ${fmtINR(totalNet)} net.`
        ),
        nextState: state,
        action: null,
        cards: matching.slice(0, 3),
      };
    }

    // Weekly or Monthly earnings summary
    const isWeek = /\b(week|saptah|hafte|vaaram)\b/i.test(normalized) || /(सप्ताह|हफ्ते|వారం)/.test(stripped);
    const cutoff = isWeek
      ? now.getTime() - 7 * 24 * 60 * 60 * 1000
      : new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const scoped = txs.filter((t) => new Date(t.transactionDate).getTime() >= cutoff);
    const netSum = scoped.reduce((s, t) => s + (Number(t.netAmount) || 0), 0);
    const grossSum = scoped.reduce((s, t) => s + (Number(t.grossAmount) || 0), 0);
    return {
      reply: say(
        language,
        isWeek
          ? `इस सप्ताह आपके ${scoped.length} लेन-देन से कुल बिक्री ${fmtINR(grossSum)} और नेट कमाई ${fmtINR(netSum)} हुई है।`
          : `इस महीने आपके ${scoped.length} लेन-देन से कुल बिक्री ${fmtINR(grossSum)} और नेट कमाई ${fmtINR(netSum)} हुई है।`,
        isWeek
          ? `ఈ వారం ${scoped.length} లావాదేవీలతో మొత్తం అమ్మకం ${fmtINR(grossSum)}, నికర ఆదాయం ${fmtINR(netSum)}.`
          : `ఈ నెల ${scoped.length} లావాదేవీలతో మొత్తం అమ్మకం ${fmtINR(grossSum)}, నికర ఆదాయం ${fmtINR(netSum)}.`,
        isWeek
          ? `This week you recorded ${scoped.length} sales totaling ${fmtINR(grossSum)} gross and ${fmtINR(netSum)} net earnings.`
          : `This month you earned ${fmtINR(netSum)} net from ${scoped.length} sale${scoped.length === 1 ? '' : 's'} (${fmtINR(grossSum)} gross).`
      ),
      nextState: state,
      action: null,
      cards: scoped.slice(0, 3),
    };
  }

  // 5. Contextual Correction inside an active draft ("Make it 300 instead" / "Ruko, transport charge bhi add karo")
  const isContextualReplace =
    state.draft.active &&
    (/\b(instead|make it|change to|badal|badlo|nahi|ruko|wait|update)\b/i.test(normalized) ||
      /(बदलो|कर दो|रुको|नहीं|బదులుగా|మార్చు|ఆగు)/.test(stripped));

  if (isContextualReplace) {
    const nums = extractNumbers(stripped);
    const mentionsTransport = /(transport|bhada|kiraya|ट्रांसपोर्ट|किराया|రవాణా)/.test(normalized);
    const mentionsMandi = /(mandi|fee|charge|मंडी|शुल्क|మండి|ఫీజు)/.test(normalized);
    const mentionsPrice = /(price|bhav|rate|भाव|दर|ధర)/.test(normalized);
    const mentionsQty = /(quintal|kg|kilo|quantity|क्विंटल|किलो|క్వింటాల్|కిలో)/.test(normalized);

    if (nums.length > 0) {
      const val = nums[0];
      if (mentionsTransport || (!mentionsMandi && !mentionsPrice && !mentionsQty && state.lastModifiedField === 'transportCharge')) {
        state.draft.transportCharge = val;
        state.draft.deductionsAsked = true;
        state.lastModifiedField = 'transportCharge';
        const metrics = computeDraftMetrics(state.draft);
        return {
          reply: state.draft.paymentAnswered
            ? `${say(language, `ठीक है, ट्रांसपोर्ट चार्ज ${fmtINR(val)} कर दिया है। `, `సరే, రవాణా ఖర్చు ${fmtINR(val)} కి మార్చబడింది. `, `Okay, transport charge updated to ${fmtINR(val)}. `)}${buildSummaryText(state.draft, metrics, language)}`
            : say(language, `ठीक है, ट्रांसपोर्ट चार्ज ${fmtINR(val)} कर दिया है।`, `సరే, రవాణా ఖర్చు ${fmtINR(val)} కి మార్చబడింది.`, `Okay, transport charge updated to ${fmtINR(val)}.`),
          nextState: state,
          action: null,
          cards: [],
        };
      }
      if (mentionsMandi || state.lastModifiedField === 'mandiFee') {
        state.draft.mandiFee = val;
        state.draft.deductionsAsked = true;
        state.lastModifiedField = 'mandiFee';
        const metrics = computeDraftMetrics(state.draft);
        return {
          reply: state.draft.paymentAnswered
            ? `${say(language, `ठीक है, मंडी शुल्क ${fmtINR(val)} कर दिया है। `, `సరే, మండి ఫీజు ${fmtINR(val)} కి మార్చబడింది. `, `Okay, mandi fee updated to ${fmtINR(val)}. `)}${buildSummaryText(state.draft, metrics, language)}`
            : say(language, `ठीक है, मंडी शुल्क ${fmtINR(val)} कर दिया है।`, `సరే, మండి ఫీజు ${fmtINR(val)} కి మార్చబడింది.`, `Okay, mandi fee updated to ${fmtINR(val)}.`),
          nextState: state,
          action: null,
          cards: [],
        };
      }
      if (mentionsPrice || state.lastModifiedField === 'pricePerUnit') {
        state.draft.pricePerUnit = val;
        state.lastModifiedField = 'pricePerUnit';
        const metrics = computeDraftMetrics(state.draft);
        return {
          reply: state.draft.paymentAnswered
            ? buildSummaryText(state.draft, metrics, language)
            : say(language, `ठीक है, भाव ${fmtINR(val)} कर दिया गया है।`, `సరే, ధర ${fmtINR(val)} కి మార్చబడింది.`, `Okay, price updated to ${fmtINR(val)}.`),
          nextState: state,
          action: null,
          cards: [],
        };
      }
    } else if (mentionsTransport) {
      state.pendingSlot = 'transport';
      state.lastModifiedField = 'transportCharge';
      return {
        reply: say(
          language,
          'ठीक है, बताइए ट्रांसपोर्ट चार्ज कितना लगा?',
          'సరే, రవాణా ఖర్చు ఎంత అయింది?',
          'Sure, how much was the transport charge?'
        ),
        nextState: state,
        action: null,
        cards: [],
      };
    } else if (mentionsMandi) {
      state.pendingSlot = 'mandiFee';
      state.lastModifiedField = 'mandiFee';
      return {
        reply: say(
          language,
          'ठीक है, मंडी शुल्क कितना लगा?',
          'సరే, మండి ఫీజు ఎంత?',
          'Sure, how much was the mandi fee?'
        ),
        nextState: state,
        action: null,
        cards: [],
      };
    }
  }

  // 6. Confirm & Save active draft when waiting on confirmation
  if (state.draft.active && state.pendingSlot === 'confirm') {
    const isConfirm =
      /\b(yes|haan|han|ha|ji|save|confirm|ok|okay|kar do|kardo|karo|avunu|cheyyandi|sare)\b/i.test(normalized) ||
      /(हाँ|हां|सेव|कर दो|करो|అవును|సేవ్|సరే|ہاں|جی|হ্যাঁ|ஆமாம்|होय|હા|ಹೌದು|അതെ|ਹਾਂ|ହଁ)/.test(stripped);

    if (isConfirm) {
      const metrics = computeDraftMetrics(state.draft);
      const deductions = [
        { type: 'transport', label: 'Transport Charges', amount: state.draft.transportCharge },
        { type: 'mandiFee', label: 'Mandi Fee', amount: state.draft.mandiFee },
        { type: 'hammali', label: 'Hammali / Labour', amount: state.draft.hammaliCharge },
        { type: 'other', label: 'Other Deductions', amount: state.draft.otherDeduction },
      ].filter((d) => d.amount > 0);

      const payload = {
        cropName: state.draft.cropName,
        quantity: state.draft.quantity,
        unit: state.draft.unit || 'Quintal',
        pricePerUnit: state.draft.pricePerUnit,
        deductions,
        paymentStatus: metrics.paymentStatus,
        amountReceived: metrics.amountReceived,
        mandiName: state.draft.mandiName || defaultMandi,
      };

      return {
        intent: INTENTS.CREATE_TRANSACTION,
        responseLanguage: language,
        detectedLanguage,
        reply: say12(language, 'savedSuccess'),
        nextState: {
          draft: emptyDraft(defaultUnit, defaultMandi),
          pendingSlot: null,
          lastModifiedField: null,
          pendingConfirmation: null,
          lastReferencedTxId: null,
          lastIntent: INTENTS.CREATE_TRANSACTION,
        },
        action: { type: 'SAVE_TRANSACTION', payload },
        clientAction: null,
        cards: [],
      };
    }
  }

  // 7. Extract slots ONLY when draft is active OR utterance indicates genuine sale recording
  const hasExplicitSaleIntent =
    state.draft.active ||
    /\b(sold|sell|record|sale|becha|bechi|bechna|ammanu|ammu|at\s+\d|per\s+(?:quintal|kg|kilo|ton|bag)|transport|mandi\s*fee|hammali)\b/i.test(
      normalized
    ) ||
    /(बेचा|बेची|बिक्री|अम्मा|అమ్మాను|అమ్మకం|بیچی|بیچا|فروخت|বিক্রি|বিক্রয়|விற்றேன்|விற்பனை|विकले|विकला|વેચ્યા|વેચાણ|ಮಾರಿದೆ|ಮಾರಾಟ|വിറ്റു|വിൽപ്പന|ਵੇਚੀ|ਵੇਚਿਆ|ବିକ୍ରି)/.test(
      stripped
    ) ||
    aiTurn?.intent === INTENTS.CREATE_TRANSACTION;

  const slots = hasExplicitSaleIntent
    ? extractSaleSlots(stripped, state.pendingSlot)
    : {
        cropName: null,
        unit: null,
        quantity: null,
        pricePerUnit: null,
        transportCharge: null,
        mandiFee: null,
        hammaliCharge: null,
        otherDeduction: null,
        noDeductions: false,
        paymentStatus: null,
        amountReceived: null,
        ambiguousCandidates: null,
      };

  if (hasExplicitSaleIntent && aiExtracted && typeof aiExtracted === 'object' && !Array.isArray(aiExtracted)) {
    const aiCrop = aiExtracted.cropName ? detectCrop(String(aiExtracted.cropName)) || String(aiExtracted.cropName).trim() : null;
    if (!slots.cropName && aiCrop) slots.cropName = aiCrop;
    const aiUnit = aiExtracted.unit ? detectUnit(String(aiExtracted.unit)) : null;
    if (!slots.unit && aiUnit) slots.unit = aiUnit;
    if (slots.quantity === null && Number(aiExtracted.quantity) > 0) slots.quantity = Number(aiExtracted.quantity);
    if (slots.pricePerUnit === null && Number(aiExtracted.pricePerUnit) > 0) slots.pricePerUnit = Number(aiExtracted.pricePerUnit);
    if (slots.transportCharge === null && Number.isFinite(Number(aiExtracted.transportCharge)) && Number(aiExtracted.transportCharge) >= 0 && aiExtracted.transportCharge !== null) {
      slots.transportCharge = Number(aiExtracted.transportCharge);
    }
    if (slots.mandiFee === null && Number.isFinite(Number(aiExtracted.mandiFee)) && Number(aiExtracted.mandiFee) >= 0 && aiExtracted.mandiFee !== null) {
      slots.mandiFee = Number(aiExtracted.mandiFee);
    }
    if (slots.hammaliCharge === null && Number.isFinite(Number(aiExtracted.hammaliCharge)) && Number(aiExtracted.hammaliCharge) >= 0 && aiExtracted.hammaliCharge !== null) {
      slots.hammaliCharge = Number(aiExtracted.hammaliCharge);
    }
    if (slots.otherDeduction === null && Number.isFinite(Number(aiExtracted.otherDeduction)) && Number(aiExtracted.otherDeduction) >= 0 && aiExtracted.otherDeduction !== null) {
      slots.otherDeduction = Number(aiExtracted.otherDeduction);
    }
    if (!slots.paymentStatus && ['Fully Paid', 'Partially Paid', 'Pending'].includes(aiExtracted.paymentStatus)) {
      slots.paymentStatus = aiExtracted.paymentStatus;
    }
    if (slots.amountReceived === null && Number(aiExtracted.amountReceived) >= 0 && aiExtracted.amountReceived !== null) {
      slots.amountReceived = Number(aiExtracted.amountReceived);
    }
  }

  if (slots.ambiguousCandidates) {
    const [a, b] = slots.ambiguousCandidates;
    return {
      reply: say(
        language,
        `क्या आपने ${a} कहा या ${b}? कृपया सही संख्या दोबारा बोलें।`,
        `మీరు ${a} అన్నారా లేక ${b} అన్నారా? దయచేసి సరైన సంఖ్య చెప్పండి.`,
        `Did you say ${a} or ${b}? Please clarify the exact number.`
      ),
      nextState: state,
      action: null,
      cards: [],
    };
  }

  let updatedSomething = false;
  if (slots.cropName) {
    state.draft.cropName = slots.cropName;
    state.draft.active = true;
    updatedSomething = true;
  }
  if (slots.unit) {
    state.draft.unit = slots.unit;
  }
  if (slots.quantity !== null && slots.quantity > 0) {
    state.draft.quantity = slots.quantity;
    state.draft.active = true;
    state.lastModifiedField = 'quantity';
    updatedSomething = true;
  }
  if (slots.pricePerUnit !== null && slots.pricePerUnit > 0) {
    state.draft.pricePerUnit = slots.pricePerUnit;
    state.draft.active = true;
    state.lastModifiedField = 'pricePerUnit';
    updatedSomething = true;
  }
  if (slots.transportCharge !== null) {
    state.draft.transportCharge = Math.max(0, slots.transportCharge);
    state.draft.deductionsAsked = true;
    state.draft.active = true;
    state.lastModifiedField = 'transportCharge';
    updatedSomething = true;
  }
  if (slots.mandiFee !== null) {
    state.draft.mandiFee = Math.max(0, slots.mandiFee);
    state.draft.deductionsAsked = true;
    state.draft.active = true;
    state.lastModifiedField = 'mandiFee';
    updatedSomething = true;
  }
  if (slots.hammaliCharge !== null) {
    state.draft.hammaliCharge = Math.max(0, slots.hammaliCharge);
    state.draft.deductionsAsked = true;
    state.draft.active = true;
    state.lastModifiedField = 'hammaliCharge';
    updatedSomething = true;
  }
  if (slots.otherDeduction !== null) {
    state.draft.otherDeduction = Math.max(0, slots.otherDeduction);
    state.draft.deductionsAsked = true;
    state.draft.active = true;
    state.lastModifiedField = 'otherDeduction';
    updatedSomething = true;
  }
  if (slots.noDeductions) {
    state.draft.deductionsAsked = true;
    updatedSomething = true;
  }

  if (slots.paymentStatus) {
    const previewMetrics = computeDraftMetrics(state.draft);
    if (slots.amountReceived !== null) {
      if (state.draft.quantity > 0 && state.draft.pricePerUnit > 0 && slots.amountReceived > previewMetrics.netAmount) {
        return {
          reply: say(
            language,
            `मिला हुआ पैसा शुद्ध राशि (${fmtINR(previewMetrics.netAmount)}) से अधिक नहीं हो सकता। कृपया सही राशि बताएं।`,
            `అందిన మొత్తం నికర ఆదాయం (${fmtINR(previewMetrics.netAmount)}) కంటే ఎక్కువ ఉండకూడదు. దయచేసి సరైన మొత్తం చెప్పండి.`,
            `Amount received cannot exceed net earnings of ${fmtINR(previewMetrics.netAmount)}. Please tell me the right amount.`
          ),
          nextState: state,
          action: null,
          cards: [],
        };
      }
      state.draft.amountReceived = slots.amountReceived;
      state.draft.paymentStatus = 'Partially Paid';
      state.draft.manualAmountOverride = true;
      state.draft.paymentAnswered = true;
    } else if (slots.paymentStatus === 'Fully Paid') {
      state.draft.paymentStatus = 'Fully Paid';
      state.draft.manualAmountOverride = false;
      state.draft.paymentAnswered = true;
    } else if (slots.paymentStatus === 'Pending') {
      state.draft.paymentStatus = 'Pending';
      state.draft.amountReceived = 0;
      state.draft.manualAmountOverride = false;
      state.draft.paymentAnswered = true;
    } else if (slots.paymentStatus === 'Partially Paid') {
      state.draft.paymentStatus = 'Partially Paid';
      state.draft.manualAmountOverride = true;
      state.pendingSlot = 'payment_partial';
      return {
        intent: INTENTS.CREATE_TRANSACTION,
        responseLanguage: language,
        detectedLanguage,
        reply: say(
          language,
          'अभी तक आपको कितना पैसा मिल चुका है?',
          'ఇప్పటివరకు మీకు ఎంత మొత్తం అందింది?',
          'How much amount have you received so far?'
        ),
        nextState: state,
        action: null,
        clientAction: null,
        cards: [],
      };
    }
    state.draft.active = true;
    updatedSomething = true;
  }

  if (!updatedSomething) {
    if (aiTurn?.ok && aiTurn.reply) {
      state.lastIntent = aiTurn.intent || INTENTS.GENERAL_CONVERSATION;
      return {
        intent: state.lastIntent,
        responseLanguage: language,
        detectedLanguage,
        reply: aiTurn.reply,
        nextState: state,
        action: null,
        clientAction: aiTurn.targetLanguage
          ? { type: 'SET_LANGUAGE', language: aiTurn.targetLanguage }
          : null,
        cards: [],
      };
    }

    state.lastIntent = INTENTS.UNKNOWN;
    return {
      intent: INTENTS.UNKNOWN,
      responseLanguage: language,
      detectedLanguage,
      reply: say(
        language,
        'माफ़ कीजिए, मैं यह समझ नहीं पाया। आप कोई सामान्य सवाल पूछ सकते हैं या अपनी फसल बिक्री व कमाई के बारे में बोल सकते हैं।',
        'క్షమించండి, నాకు అర్థం కాలేదు. మీరు సాధారణ ప్రశ్న అడగవచ్చు లేదా మీ పంట అమ్మకం, ఆదాయం గురించి చెప్పండి.',
        'I did not quite catch that. Could you please clarify if you have a general question or want to record or check a crop sale?'
      ),
      nextState: state,
      action: null,
      clientAction: null,
      cards: [],
    };
  }

  // Decide the next natural conversational prompt based ONLY on what is still missing
  if (!state.draft.cropName) {
    state.pendingSlot = 'crop';
    return {
      intent: INTENTS.CREATE_TRANSACTION,
      responseLanguage: language,
      detectedLanguage,
      reply: say12(language, 'askCrop'),
      nextState: state,
      action: null,
      clientAction: null,
      cards: [],
    };
  }

  if (!state.draft.quantity || state.draft.quantity <= 0) {
    state.pendingSlot = 'quantity';
    return {
      intent: INTENTS.CREATE_TRANSACTION,
      responseLanguage: language,
      detectedLanguage,
      reply: say(
        language,
        `आपने कितना ${cropLabel(state.draft.cropName, language)} बेचा?`,
        `మీరు ${cropLabel(state.draft.cropName, language)} ఎంత పరిమాణంలో అమ్మారు?`,
        `How much ${state.draft.cropName} did you sell?`
      ),
      nextState: state,
      action: null,
      clientAction: null,
      cards: [],
    };
  }

  if (!state.draft.pricePerUnit || state.draft.pricePerUnit <= 0) {
    state.pendingSlot = 'price';
    const c = cropLabel(state.draft.cropName, language);
    const u = unitLabel(state.draft.unit || 'Quintal', language);
    return {
      intent: INTENTS.CREATE_TRANSACTION,
      responseLanguage: language,
      detectedLanguage,
      reply: say(
        language,
        `नमस्ते! बहुत अच्छा। आपको ${c} का प्रति ${u} कितना भाव मिला?`,
        `నమస్తే! చాలా బాగుంది. మీకు ${c} ${u} ఒక్కింటికి ఎంత ధర వచ్చింది?`,
        `Got it — ${state.draft.quantity} ${u} of ${c}. What selling price did you get per ${u}?`
      ),
      nextState: state,
      action: null,
      clientAction: null,
      cards: [],
    };
  }

  if (!state.draft.deductionsAsked) {
    state.pendingSlot = 'deductions';
    return {
      intent: INTENTS.CREATE_TRANSACTION,
      responseLanguage: language,
      detectedLanguage,
      reply: say12(language, 'askDeductions'),
      nextState: state,
      action: null,
      clientAction: null,
      cards: [],
    };
  }

  if (!state.draft.paymentAnswered) {
    state.pendingSlot = 'payment';
    const metrics = computeDraftMetrics(state.draft);
    return {
      intent: INTENTS.CREATE_TRANSACTION,
      responseLanguage: language,
      detectedLanguage,
      reply: say(
        language,
        `आपकी कुल बिक्री ${fmtINR(metrics.grossAmount)} और नेट कमाई ${fmtINR(metrics.netAmount)} है। क्या आपको पूरा पैसा मिल गया है?`,
        `మీ మొత్తం అమ్మకం ${fmtINR(metrics.grossAmount)}, నికర ఆదాయం ${fmtINR(metrics.netAmount)}. మీకు పూర్తి డబ్బులు వచ్చాయా?`,
        `Your gross sale is ${fmtINR(metrics.grossAmount)} and net earnings are ${fmtINR(metrics.netAmount)}. Did you receive the full payment?`
      ),
      nextState: state,
      action: null,
      clientAction: null,
      cards: [],
    };
  }

  // All information collected -> read complete summary and ask confirmation
  state.pendingSlot = 'confirm';
  state.lastIntent = INTENTS.CREATE_TRANSACTION;
  const finalMetrics = computeDraftMetrics(state.draft);
  return {
    intent: INTENTS.CREATE_TRANSACTION,
    responseLanguage: language,
    detectedLanguage,
    reply: buildSummaryText(state.draft, finalMetrics, language),
    nextState: state,
    action: null,
    clientAction: null,
    cards: [],
  };
}
