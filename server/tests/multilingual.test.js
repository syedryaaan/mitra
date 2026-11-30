import test from 'node:test';
import assert from 'node:assert/strict';
import { SUPPORTED_LANGUAGES } from '../src/utils/languages.js';
import { detectLanguageFromText, resolveConversationLanguage } from '../src/utils/languageDetector.js';
import { INTENTS, extractWakePhrase, processAssistantTurn } from '../src/utils/assistantEngine.js';
import { wrapPcmInWav } from '../src/services/ttsService.js';
import { transcribeAudioWithAI } from '../src/services/sttService.js';

test('supports all 12 required languages with native script and BCP-47 speech codes', () => {
  const codes = SUPPORTED_LANGUAGES.map((l) => l.code);
  assert.deepEqual(codes, ['en', 'hi', 'te', 'ur', 'bn', 'ta', 'mr', 'gu', 'kn', 'ml', 'pa', 'or']);
  assert.equal(SUPPORTED_LANGUAGES.find((l) => l.code === 'ur')?.dir, 'rtl');
});

test('auto-detects all 12 languages plus Hinglish, Tenglish, and Marathi vs Hindi Devanagari', () => {
  const samples = [
    ['I sold 20 quintals of wheat today', 'en'],
    ['मैंने आज 20 क्विंटल गेहूं बेचा', 'hi'],
    ['Maine aaj 20 quintal wheat sell kiya', 'hi'],
    ['నేను ఈరోజు 20 క్వింటాళ్ల గోధుమలు అమ్మాను', 'te'],
    ['Nenu 20 quintal godhumalu ammanu', 'te'],
    ['میں نے آج 20 کوئنٹل گندم فروخت کی', 'ur'],
    ['আমি আজ ২০ কুইন্টাল গম বিক্রি করেছি', 'bn'],
    ['நான் இன்று 20 குவிண்டால் கோதுமை விற்றேன்', 'ta'],
    ['मी आज २० क्विंटल गहू विकले आहे', 'mr'],
    ['મેં આજે ૨૦ ક્વિન્ટલ ઘઉં વેચ્યા', 'gu'],
    ['ನಾನು ಇಂದು ೨೦ ಕ್ವಿಂಟಾಲ್ ಗೋಧಿ ಮಾರಾಟ ಮಾಡಿದೆ', 'kn'],
    ['ഞാൻ ഇന്ന് 20 ക്വിന്റൽ ഗോതമ്പ് വിറ്റു', 'ml'],
    ['ਮੈਂ ਅੱਜ 20 ਕੁਇੰਟਲ ਕਣਕ ਵੇਚੀ', 'pa'],
    ['ମୁଁ ଆଜି ୨୦ କ୍ୱିଣ୍ଟାଲ ଗହମ ବିକ୍ରି କଲି', 'or'],
  ];

  for (const [text, expected] of samples) {
    const res = detectLanguageFromText(text, 'en');
    assert.equal(res.detectedLang, expected, `Expected ${expected} for: ${text}`);
  }

  // Respect autoDetect=false vs autoDetect=true
  const fixedPref = resolveConversationLanguage({
    utterance: 'Hello how are you',
    preferredLanguage: 'hi',
    autoDetect: false,
  });
  assert.equal(fixedPref.responseLanguage, 'hi');

  const autoSwitched = resolveConversationLanguage({
    utterance: 'Hello how are you',
    preferredLanguage: 'hi',
    autoDetect: true,
  });
  assert.equal(autoSwitched.responseLanguage, 'en');
});

test('extracts all Hey Mitra wake-word variants across scripts cleanly', () => {
  const phrases = [
    'Hey Mitra, maine 20 quintal wheat becha',
    'Hi Mitra show my earnings',
    'Hello Mitra, tell me a joke',
    'Hey MandiMitra',
    'हे मित्रा, आज मेरी कमाई कितनी है?',
    'హే మిత్రా, ఈ నెల ఆదాయం ఎంత?',
  ];

  for (const p of phrases) {
    const parsed = extractWakePhrase(p);
    assert.equal(parsed.woken, true, `Failed wake phrase: ${p}`);
  }
  assert.equal(extractWakePhrase('I sold 20 quintals of wheat').woken, false);
});

test('processes crop sale summary and language switches in all 12 supported languages', () => {
  const regionalSales = [
    ['en', 'I sold 20 quintals of wheat at 2200 rupees per quintal'],
    ['hi', 'मैंने 20 क्विंटल गेहूं 2200 रुपये प्रति क्विंटल बेचा'],
    ['te', 'నేను 20 క్వింటాల్ గోధుమలు 2200 రూపాయలకు అమ్మాను'],
    ['ur', 'میں نے 20 کوئنٹل گندم 2200 روپے میں بیچی'],
    ['bn', 'আমি ২০ কুইন্টাল গম ২২০০ টাকায় বিক্রি করেছি'],
    ['ta', 'நான் 20 குவிண்டால் கோதுமை 2200 ரூபாய்க்கு விற்றேன்'],
    ['mr', 'मी २० क्विंटल गहू २२०० रुपयांना विकले'],
    ['gu', 'મેં ૨૦ ક્વિન્ટલ ઘઉં ૨૨૦૦ રૂપિયામાં વેચ્યા'],
    ['kn', 'ನಾನು ೨೦ ಕ್ವಿಂಟಾಲ್ ಗೋಧಿ ೨೨೦೦ ರೂಪಾಯಿಗೆ ಮಾರಿದೆ'],
    ['ml', 'ഞാൻ 20 ക്വിന്റൽ ഗോതമ്പ് 2200 രൂപയ്ക്ക് വിറ്റു'],
    ['pa', 'ਮੈਂ 20 ਕੁਇੰਟਲ ਕਣਕ 2200 ਰੁਪਏ ਵਿੱਚ ਵੇਚੀ'],
    ['or', 'ମୁଁ ୨୦ କ୍ୱିଣ୍ଟାଲ ଗହମ ୨୨୦୦ ଟଙ୍କାରେ ବିକ୍ରି କଲି'],
  ];

  for (const [code, text] of regionalSales) {
    const t1 = processAssistantTurn({
      utterance: text,
      language: code,
      autoDetect: true,
    });
    assert.equal(t1.responseLanguage, code, `Lang mismatch on turn 1 for ${code}`);
    assert.equal(t1.nextState.draft.cropName, 'Wheat', `Crop mismatch for ${code}`);
    assert.equal(t1.nextState.draft.quantity, 20, `Qty mismatch for ${code}`);

    // Test explicit language-switch command into each language
    const langNames = {
      en: 'English', hi: 'Hindi', te: 'Telugu', ur: 'Urdu', bn: 'Bengali',
      ta: 'Tamil', mr: 'Marathi', gu: 'Gujarati', kn: 'Kannada', ml: 'Malayalam', pa: 'Punjabi', or: 'Odia',
    };
    const sw = processAssistantTurn({
      utterance: `Change language to ${langNames[code]}`,
      language: 'en',
    });
    assert.equal(sw.intent, INTENTS.LANGUAGE_CHANGE);
    assert.deepEqual(sw.clientAction, { type: 'SET_LANGUAGE', language: code });
  }
});

test('wraps 24kHz PCM into valid RIFF WAV header and handles STT transcription validation', async () => {
  const pcm = Buffer.alloc(64);
  const wav = wrapPcmInWav(pcm, 24000);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.length, 44 + 64);

  const prevGemini = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  try {
    const badMime = await transcribeAudioWithAI({
      audioBase64: 'AAAA',
      mimeType: 'text/plain',
    });
    assert.equal(badMime.ok, false);
    assert.equal(badMime.status, 'unsupported-mime');

    const okStt = await transcribeAudioWithAI({
      audioBase64: 'AAAA',
      mimeType: 'audio/webm',
      language: 'mr',
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'मी २० क्विंटल गहू विकले' }] } }],
        }),
      }),
    });
    assert.equal(okStt.ok, true);
    assert.equal(okStt.detectedLanguage, 'mr');
  } finally {
    if (prevGemini === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGemini;
  }
});
