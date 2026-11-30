import { apiUrl } from './apiConfig.js';

/**
 * Multilingual Voice Understanding Engine for MandiMitra.
 * Supports Hindi, Hinglish, Telugu, Tenglish, and English.
 * Includes number-word normalization (preserving Unicode combining marks \p{M}),
 * crop/unit recognition, deduction extraction, payment status parsing, and ambiguity detection.
 */

const CROP_KEYWORDS = {
  Wheat: ['wheat', 'gehun', 'gehu', 'gehoon', 'गेहूं', 'गेहूँ', 'गेंहू', 'godhuma', 'godhumalu', 'గోధుమ', 'గోధుమలు'],
  Rice: ['rice', 'paddy', 'chawal', 'dhan', 'dhaan', 'चावल', 'धान', 'biyyam', 'vari', 'dhanyam', 'బియ్యం', 'వరి', 'ధాన్యం'],
  Tomatoes: ['tomato', 'tomatoes', 'tamatar', 'टमाटर', 'tamata', 'టమాటా', 'టమాటాలు'],
  Onion: ['onion', 'onions', 'pyaz', 'pyaj', 'kanda', 'प्याज', 'प्याज़', 'कांदा', 'ullipaya', 'ulli', 'ఉల్లిపాయ', 'ఉల్లి'],
  Potato: ['potato', 'potatoes', 'aloo', 'alu', 'batata', 'आलू', 'bangaladumpa', 'బంగాళదుంప', 'ఆలుగడ్డ'],
  Maize: ['maize', 'corn', 'makka', 'makkai', 'bhutta', 'मक्का', 'भुट्टा', 'mokkajonna', 'మొక్కజొన్న'],
  Cotton: ['cotton', 'kapas', 'rui', 'कपास', 'patti', 'పత్తి'],
  Soybean: ['soybean', 'soya', 'soyabean', 'सोयाबीन', 'సోయాబీన్'],
  Mustard: ['mustard', 'sarson', 'sarso', 'rai', 'सरसों', 'राई', 'avalu', 'ఆవాలు'],
  Chickpea: ['chickpea', 'chana', 'gram', 'चना', 'senagalu', 'శనగలు'],
  Chilli: ['chilli', 'chili', 'mirch', 'mirchi', 'मिर्च', 'मिर्ची', 'mirapa', 'మిరప', 'మిర్చి'],
  Groundnut: ['groundnut', 'peanut', 'moongfali', 'mungfali', 'मूंगफली', 'verusenaga', 'వేరుశెనగ'],
  Sugarcane: ['sugarcane', 'ganna', 'गन्ना', 'cheruku', 'చెరకు'],
};

const UNIT_KEYWORDS = {
  Quintal: [
    'quintal', 'quintals', 'kwintal', 'qtl',
    'क्विंटल', 'क्विन्टल', 'कविंटल', 'कुंतल', 'क्विंटलों',
    'క్వింటాల్', 'క్వింటాలు', 'క్వింటాళ్లు', 'క్వింటాళ్ల',
  ],
  Kg: [
    'kg', 'kilo', 'kilos', 'kilogram', 'kilograms',
    'किलो', 'किलोग्राम', 'కిలో', 'కిలోలు', 'కేజీ', 'కిలోగ్రామ్',
  ],
  Ton: ['ton', 'tons', 'tonne', 'tonnes', 'टन', 'టన్ను', 'టన్నులు'],
  Bag: ['bag', 'bags', 'bori', 'boriya', 'basta', 'बोरी', 'बोरा', 'బస్తా', 'బస్తాలు'],
};

// Hindi, Telugu, and English number words -> numeric value
const NUMBER_WORDS = {
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, twentyone: 21, twentytwo: 22,
  thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  hundred: 100, thousand: 1000, lakh: 100000,
  // Hindi (Roman + Devanagari)
  ek: 1, एक: 1, do: 2, दो: 2, teen: 3, तीन: 3, char: 4, chaar: 4, चार: 4,
  paanch: 5, panch: 5, पांच: 5, पाँच: 5, chhe: 6, che: 6, छह: 6, saat: 7, सात: 7,
  aath: 8, आठ: 8, nau: 9, नौ: 9, das: 10, दस: 10, gyarah: 11, ग्यारह: 11,
  barah: 12, बारह: 12, terah: 13, तेरह: 13, chaudah: 14, चौदह: 14, pandrah: 15, पंद्रह: 15,
  solah: 16, सोलह: 16, satrah: 17, सत्रह: 17, atharah: 18, अठारह: 18, unnis: 19, उन्नीस: 19,
  bees: 20, बीस: 20, ikkees: 21, इक्कीस: 21, baais: 22, बाईस: 22, बाइस: 22,
  pachees: 25, पच्चीस: 25, tees: 30, तीस: 30, chalis: 40, चालीस: 40,
  pachas: 50, pachaas: 50, पचास: 50, saath: 60, साठ: 60,
  sattar: 70, सत्तर: 70, assi: 80, अस्सी: 80, nabbe: 90, नब्बे: 90,
  sau: 100, सौ: 100, hazar: 1000, hazaar: 1000, हजार: 1000, हज़ार: 1000,
  lakh_hi: 100000, लाख: 100000,
  // Telugu (Roman + Telugu script)
  okati: 1, oka: 1, ఒకటి: 1, ఒక: 1,
  rendu: 2, రెండు: 2, mudu: 3, moodu: 3, మూడు: 3,
  nalugu: 4, నాలుగు: 4, aidu: 5, ayidu: 5, ఐదు: 5,
  aaru: 6, ఆరు: 6, edu: 7, ఏడు: 7, enimidi: 8, ఎనిమిది: 8, tommidi: 9, తొమ్మిది: 9,
  padi: 10, పది: 10, padakondu: 11, పదకొండు: 11, pannendu: 12, పన్నెండు: 12,
  padihenu: 15, పదిహేను: 15, iravai: 20, ఇరవై: 20, muppai: 30, ముప్పై: 30,
  nalabhai: 40, నలభై: 40, yabhai: 50, యాభై: 50, aravai: 60, అరవై: 60,
  debbai: 70, డెబ్బై: 70, enabhai: 80, ఎనభై: 80, tombhai: 90, తొంభై: 90,
  vanda: 100, vandalu: 100, వంద: 100, వందలు: 100, వందల: 100,
  veyi: 1000, velu: 1000, వేయి: 1000, వేలు: 1000, వేల: 1000,
  laksha: 100000, లక్ష: 100000,
};

// Normalize Devanagari and Telugu digits to ASCII digits
function normalizeUnicodeDigits(input) {
  let text = String(input || '');
  const devanagariZero = 0x0966;
  const teluguZero = 0x0c66;
  text = text.replace(/[\u0966-\u096F]/g, (ch) => String(ch.charCodeAt(0) - devanagariZero));
  text = text.replace(/[\u0C66-\u0C6F]/g, (ch) => String(ch.charCodeAt(0) - teluguZero));
  return text;
}

// Keep Unicode Letters (\p{L}), Combining Marks (\p{M} for Hindi/Telugu matras), Numbers (\p{N}), and decimal dot
function stripPunctuation(token) {
  return String(token || '').replace(/[^\p{L}\p{M}\p{N}.]/gu, '');
}

/**
 * Extract all numeric values from speech text
 * Supports digits ("2,200", "12.5") and Hindi/Telugu/English number words ("दो हजार दो सौ", "రెండు వేల రెండు వందలు").
 */
export function extractNumbers(rawText) {
  const cleaned = normalizeUnicodeDigits(rawText).toLowerCase().replace(/,/g, '');
  const results = [];

  const tokens = cleaned.split(/[\s₹]+/).filter(Boolean);
  let i = 0;

  while (i < tokens.length) {
    const tok = stripPunctuation(tokens[i]);
    if (!tok) {
      i += 1;
      continue;
    }

    if (/^\d+(\.\d+)?$/.test(tok)) {
      let val = parseFloat(tok);
      const nextTok = stripPunctuation(tokens[i + 1] || '');
      if (
        NUMBER_WORDS[nextTok] === 100 ||
        NUMBER_WORDS[nextTok] === 1000 ||
        NUMBER_WORDS[nextTok] === 100000
      ) {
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
        const w = stripPunctuation(tokens[i]);
        const num = NUMBER_WORDS[w];
        if (num === undefined) break;
        consumed = true;
        if (num === 100) {
          current = (current || 1) * 100;
        } else if (num === 1000 || num === 100000) {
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
  for (const [cropName, keywords] of Object.entries(CROP_KEYWORDS)) {
    for (const kw of keywords) {
      if (lower.includes(kw.toLowerCase())) {
        return cropName;
      }
    }
  }
  return null;
}

function detectUnit(text) {
  const lower = text.toLowerCase();
  for (const [unit, keywords] of Object.entries(UNIT_KEYWORDS)) {
    for (const kw of keywords) {
      if (lower.includes(kw.toLowerCase())) {
        return unit;
      }
    }
  }
  return null;
}

/**
 * Step-aware rule-based parser.
 */
export function parseVoiceInputRuleBased(transcript, step = 'crop') {
  const raw = String(transcript || '').trim();
  if (!raw) {
    return { ok: false, reason: 'noise' };
  }

  const normalized = normalizeUnicodeDigits(raw).toLowerCase();
  const numbers = extractNumbers(raw);

  if (raw.length < 2 && numbers.length === 0) {
    return { ok: false, reason: 'noise' };
  }

  if (step === 'crop') {
    const cropName = detectCrop(normalized);
    const unit = detectUnit(normalized);

    if (
      numbers.length >= 2 &&
      (/\b(or|ya|leka)\b/i.test(normalized) || /(లేక|యా|या)/.test(raw))
    ) {
      return {
        ok: false,
        reason: 'ambiguous_qty',
        candidates: [numbers[0], numbers[1]],
        cropName,
        unit: unit || 'Quintal',
      };
    }

    const quantity = numbers.length > 0 ? numbers[0] : null;

    if (!cropName && !quantity) {
      return { ok: false, reason: 'noise' };
    }

    return {
      ok: true,
      cropName,
      quantity,
      unit: unit || (cropName === 'Tomatoes' && quantity && quantity >= 30 ? 'Kg' : 'Quintal'),
    };
  }

  if (step === 'price') {
    if (numbers.length === 0 || numbers[0] <= 0) {
      return { ok: false, reason: 'unclear_price' };
    }
    return {
      ok: true,
      pricePerUnit: numbers[0],
    };
  }

  if (step === 'deductions') {
    if (
      /\b(no|none|nothing|zero|nahi|nahin|koi nahi|kuch nahi|ledu|emi ledu)\b/i.test(normalized) ||
      /(नहीं|कोई नहीं|कुछ नहीं|లేదు|ఏమీ లేదు)/.test(raw)
    ) {
      return {
        ok: true,
        transportCharge: 0,
        mandiFee: 0,
        hammaliCharge: 0,
        otherDeduction: 0,
        noDeductions: true,
      };
    }

    let transportCharge = 0;
    let mandiFee = 0;
    let hammaliCharge = 0;
    let otherDeduction = 0;

    const segments = normalized.split(/[,&]|\b(?:aur|and|plus|mariyu)\b|మరియు|और|तथा/i);
    let matchedAnySegment = false;

    for (const seg of segments) {
      const segNums = extractNumbers(seg);
      if (segNums.length === 0) continue;
      const amt = segNums[0];
      if (amt < 0) continue;

      if (/(transport|bhada|kiraya|gaadi|tractor|truck|किराया|भाड़ा|ट्रांसपोर्ट|రవాణా|ట్రాన్స్|వాహన)/.test(seg)) {
        transportCharge += amt;
        matchedAnySegment = true;
      } else if (/(mandi|market|tax|cess|fee|charge|मंडी|मन्डी|शुल्क|चार्ज|మండి|మండీ|ఫీజు|ఛార్జ్)/.test(seg)) {
        mandiFee += amt;
        matchedAnySegment = true;
      } else if (/(hammali|labour|labor|coolie|tulai|loading|हम्माली|मजदूरी|तुलाई|హమాలీ|కూలీ)/.test(seg)) {
        hammaliCharge += amt;
        matchedAnySegment = true;
      } else {
        otherDeduction += amt;
        matchedAnySegment = true;
      }
    }

    if (!matchedAnySegment && numbers.length > 0) {
      transportCharge = numbers[0] || 0;
      mandiFee = numbers[1] || 0;
      matchedAnySegment = true;
    }

    if (!matchedAnySegment) {
      return { ok: false, reason: 'noise' };
    }

    return {
      ok: true,
      transportCharge,
      mandiFee,
      hammaliCharge,
      otherDeduction,
    };
  }

  if (step === 'payment') {
    const isPending =
      /\b(pending|unpaid|nahi|nahin|baaki|baki|udhar|ledu|racedu|rale)\b/i.test(normalized) ||
      /(नहीं|बकाया|उधार|లేదు|బాకీ|బకాయి|రాలేదు)/.test(raw);

    const isPartial =
      /\b(partial|part|half|adha|aadha|kuch|thoda|konchem|sagam)\b/i.test(normalized) ||
      /(आधा|कुछ|आंशिक|अधूरा|కొంత|సగం)/.test(raw);

    const isFull =
      /\b(yes|haan|han|ha|ji|full|poora|pura|poori|mil gaya|mil gaye|paid|received|avunu|mottham|vachindi|vachayi)\b/i.test(
        normalized
      ) || /(हाँ|हां|जी|पूरा|पूर्ण|मिल गया|मिल गए|అవును|పూర్తి|మొత్తం|వచ్చింది|వచ్చాయి)/.test(raw);

    if (isPartial) {
      return {
        ok: true,
        paymentStatus: 'Partially Paid',
        amountReceived: numbers.length > 0 ? numbers[0] : null,
      };
    }

    if (isPending && !isFull) {
      return {
        ok: true,
        paymentStatus: 'Pending',
        amountReceived: 0,
      };
    }

    if (isFull) {
      return {
        ok: true,
        paymentStatus: 'Fully Paid',
      };
    }

    if (numbers.length > 0) {
      return {
        ok: true,
        paymentStatus: 'Partially Paid',
        amountReceived: numbers[0],
      };
    }

    return { ok: false, reason: 'unclear_payment' };
  }

  if (step === 'payment_partial') {
    if (numbers.length === 0 || numbers[0] < 0) {
      return { ok: false, reason: 'unclear_payment' };
    }
    return {
      ok: true,
      paymentStatus: 'Partially Paid',
      amountReceived: numbers[0],
    };
  }

  if (step === 'confirm') {
    const isYes =
      /\b(yes|haan|han|ha|ji|save|confirm|ok|okay|kar do|kardo|karo|avunu|cheyyandi|sare)\b/i.test(
        normalized
      ) || /(हाँ|हां|सेव|कर दो|करो|అవును|సేవ్|సరే)/.test(raw);

    const isEdit =
      /\b(no|edit|change|badlo|nahi|marpu|marchey)\b/i.test(normalized) ||
      /(नहीं|बदलो|सुधार|వద్దు|మార్చు)/.test(raw);

    if (isYes) return { ok: true, action: 'confirm' };
    if (isEdit) return { ok: true, action: 'edit' };
    return { ok: false, reason: 'noise' };
  }

  return { ok: false, reason: 'noise' };
}

/**
 * Modular extraction: tries backend AI endpoint if online & configured,
 * and cleanly falls back to the deterministic multilingual rule-based parser.
 */
export async function parseVoiceWithBackendOrFallback(transcript, language, step) {
  try {
    if (navigator.onLine) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(apiUrl('/api/voice/extract'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript, language, step }),
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = await res.json();
        if (data.extracted && data.mode !== 'rule-fallback') {
          return {
            ok: true,
            mode: data.mode,
            ...data.extracted,
          };
        }
      }
    }
  } catch {
    // Silent fallback to rule-based NLP
  }

  const ruleResult = parseVoiceInputRuleBased(transcript, step);
  return {
    ...ruleResult,
    mode: 'rule-fallback',
  };
}
