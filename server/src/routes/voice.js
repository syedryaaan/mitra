import express from 'express';
import { DatabaseUnavailableError, transactionRepo } from '../config/db.js';
import { validateAndComputeTransaction } from '../utils/calculations.js';
import { INTENTS, processAssistantTurn, shouldUseGeneralAI } from '../utils/assistantEngine.js';
import { extractWithConfiguredAI, runSiriAssistantWithAI } from '../services/aiService.js';
import { synthesizeSpeechAudio } from '../services/ttsService.js';
import { transcribeAudioWithAI } from '../services/sttService.js';
import { normalizeLanguageCode } from '../utils/languages.js';
import { resolveConversationLanguage } from '../utils/languageDetector.js';

const router = express.Router();

/**
 * Multilingual Text-to-Speech endpoint supporting all 12 Indian/English languages.
 * Uses native macOS Indian voices where installed and Gemini 2.5 Neural TTS WAV audio
 * across all regional languages (including Urdu, Marathi, Gujarati, Malayalam, Punjabi, Odia).
 */
router.get('/tts', async (req, res, next) => {
  try {
    const rawText = String(req.query.text || '').trim();
    if (!rawText) {
      return res.status(400).json({ success: false, message: 'Text is required.' });
    }
    const lang = normalizeLanguageCode(req.query.lang);
    const result = await synthesizeSpeechAudio({
      text: rawText,
      lang,
      rate: req.query.rate,
    });
    if (!result?.audioBuffer) {
      return res.status(503).json({
        success: false,
        message: 'Speech synthesis provider is currently unavailable for this language.',
      });
    }

    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', result.audioBuffer.length);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-TTS-Provider', result.provider);
    return res.send(result.audioBuffer);
  } catch (err) {
    return next(err);
  }
});

/**
 * Backend Multilingual Speech-to-Text endpoint using Gemini Audio STT.
 * Accepts base64-encoded captured microphone audio so all 12 regional languages
 * and non-Chrome browsers work reliably without exposing API keys.
 */
router.post('/transcribe', async (req, res, next) => {
  try {
    const { audioBase64, mimeType = 'audio/webm', language = 'en', autoDetect = true } = req.body || {};
    if (!audioBase64 || !String(audioBase64).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Audio payload is required.',
      });
    }

    const stt = await transcribeAudioWithAI({
      audioBase64,
      mimeType,
      language,
      autoDetect: Boolean(autoDetect),
    });
    if (!stt.ok) {
      return res.status(stt.status === 'not-configured' ? 501 : 503).json({
        success: false,
        message: 'Speech transcription service unavailable.',
        status: stt.status,
      });
    }

    return res.json({
      success: true,
      provider: stt.provider,
      transcript: stt.transcript,
      detectedLanguage: stt.detectedLanguage,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Modular AI extraction endpoint.
 * Never exposes API keys to the frontend.
 */
router.post('/extract', async (req, res, next) => {
  try {
    const { transcript, language = 'en', step = 'crop' } = req.body || {};
    if (!transcript || !String(transcript).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Transcript text is required.',
      });
    }

    const result = await extractWithConfiguredAI({
      transcript,
      language: normalizeLanguageCode(language),
      step,
    });
    return res.json({
      success: true,
      mode: result.mode,
      extracted: result.extracted,
      aiStatus: result.status,
    });
  } catch (err) {
    return next(err);
  }
});

/**
 * Intelligent Siri-like multilingual conversational assistant endpoint.
 * Performs language auto-detection across all 12 supported languages,
 * routes general/knowledge/agronomy questions to AI and financial/farming CRUD to MongoDB.
 */
router.post('/assistant', async (req, res, next) => {
  try {
    const {
      utterance,
      language = 'en',
      autoDetect = false,
      farmerId = 'default-farmer',
      conversationState = {},
      conversationHistory = [],
      defaultUnit = 'Quintal',
      defaultMandi = 'Local Mandi',
      demoTransactions = [],
      clientRequestId,
    } = req.body || {};

    if (!utterance || !String(utterance).trim()) {
      return res.status(400).json({
        success: false,
        message: 'Utterance text is required.',
      });
    }

    const cleanText = String(utterance).trim().slice(0, 800);
    const prefLang = normalizeLanguageCode(language);
    const resolved = resolveConversationLanguage({
      utterance: cleanText,
      preferredLanguage: prefLang,
      autoDetect: Boolean(autoDetect),
    });
    const activeLang = resolved.responseLanguage;

    const normalizedFarmerId = String(farmerId || 'default-farmer').trim().slice(0, 80) || 'default-farmer';
    let dbTransactions = [];
    let dbUnavailableErr = null;
    try {
      dbTransactions = await transactionRepo.list({ farmerId: normalizedFarmerId });
    } catch (err) {
      if (err instanceof DatabaseUnavailableError || err?.statusCode === 503) {
        dbUnavailableErr = err;
      } else {
        throw err;
      }
    }
    const allTransactions = [
      ...dbTransactions,
      ...(Array.isArray(demoTransactions) ? demoTransactions.filter((t) => t?.isDemo) : []),
    ].sort((a, b) => new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime());

    let aiTurn = null;
    const hasAIKey = Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);
    const isTrivial = /^(yes|no|haan|nahi|ok|okay|cancel|confirm|namaste|hello|hi)$/i.test(cleanText);

    if (hasAIKey && !isTrivial && !conversationState?.pendingConfirmation && shouldUseGeneralAI(cleanText, conversationState)) {
      aiTurn = await runSiriAssistantWithAI({
        utterance: cleanText,
        language: activeLang,
        conversationHistory,
        draftActive: Boolean(conversationState?.draft?.active),
      });
    }

    let turnResult = processAssistantTurn({
      utterance: cleanText,
      language: prefLang,
      autoDetect: Boolean(autoDetect),
      conversationState,
      conversationHistory,
      transactions: allTransactions,
      defaultUnit,
      defaultMandi,
      aiExtracted: aiTurn?.extractedSlots || null,
      aiTurn,
    });

    // If deterministic parser couldn't classify/extract an unfamiliar phrase, escalate to configured AI
    if (hasAIKey && !isTrivial && !aiTurn && turnResult.intent === INTENTS.UNKNOWN) {
      const [aiExtractRes, aiSiriRes] = await Promise.all([
        extractWithConfiguredAI({
          transcript: cleanText,
          language: activeLang,
          step: conversationState?.pendingSlot || 'assistant',
        }),
        runSiriAssistantWithAI({
          utterance: cleanText,
          language: activeLang,
          conversationHistory,
          draftActive: Boolean(conversationState?.draft?.active),
        }),
      ]);
      turnResult = processAssistantTurn({
        utterance: cleanText,
        language: prefLang,
        autoDetect: Boolean(autoDetect),
        conversationState,
        conversationHistory,
        transactions: allTransactions,
        defaultUnit,
        defaultMandi,
        aiExtracted: aiExtractRes.extracted || aiSiriRes?.extractedSlots || null,
        aiTurn: aiSiriRes,
      });
    }

    // Never return fake financial figures or claim DB operations work when MongoDB is unavailable
    const needsLiveDb =
      turnResult.intent === INTENTS.FINANCIAL_QUERY ||
      Boolean(turnResult.action?.type);
    if (needsLiveDb && dbUnavailableErr && !(Array.isArray(demoTransactions) && demoTransactions.some((t) => t?.isDemo) && turnResult.intent === INTENTS.FINANCIAL_QUERY && !turnResult.action?.type)) {
      throw dbUnavailableErr;
    }

    const responseLanguage = turnResult.responseLanguage || activeLang;

    // Execute confirmed backend actions safely
    let executedResult = null;
    if (turnResult.action?.type === 'SAVE_TRANSACTION') {
      const validated = validateAndComputeTransaction({
        ...turnResult.action.payload,
        farmerId: normalizedFarmerId,
        languageRecorded: responseLanguage,
        isDemo: false,
        ...(clientRequestId ? { clientRequestId } : {}),
      });
      if (!validated.valid) {
        return res.status(400).json({
          success: false,
          message: validated.errors.join(' '),
        });
      }
      const created = await transactionRepo.create(validated.data);
      executedResult = { type: 'SAVE_TRANSACTION', transaction: created };
      turnResult.cards = [created];
    } else if (turnResult.action?.type === 'UPDATE_TRANSACTION') {
      const targetId = turnResult.action.id;
      const existing = await transactionRepo.findById(targetId, normalizedFarmerId);
      if (!existing) {
        turnResult.action = null;
        turnResult.reply =
          responseLanguage === 'hi'
            ? 'क्षमा करें, वह लेन-देन डेटाबेस में नहीं मिला।'
            : responseLanguage === 'te'
            ? 'క్షమించండి, ఆ లావాదేవీ డేటాబేస్‌లో కనబడలేదు.'
            : 'Sorry, I could not find that saved transaction to update.';
      } else {
        const merged = { ...existing, ...turnResult.action.updates, farmerId: existing.farmerId };
        if (merged.paymentStatus === 'Fully Paid' && turnResult.action.updates.amountReceived === undefined) {
          delete merged.amountReceived;
        }
        const validated = validateAndComputeTransaction(merged);
        if (!validated.valid) {
          turnResult.action = null;
          turnResult.reply = `${validated.errors.join(' ')}`;
        } else {
          const updated = await transactionRepo.update(targetId, validated.data, existing.farmerId);
          executedResult = { type: 'UPDATE_TRANSACTION', transaction: updated };
          turnResult.cards = [updated];
        }
      }
    } else if (turnResult.action?.type === 'DELETE_TRANSACTION') {
      const targetId = turnResult.action.id;
      if (!String(targetId).startsWith('DEMO-')) {
        await transactionRepo.remove(targetId, normalizedFarmerId);
      }
      executedResult = { type: 'DELETE_TRANSACTION', id: targetId };
    }

    return res.json({
      success: true,
      mode: process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY ? 'hybrid-ai' : 'contextual-nlu',
      responseLanguage,
      detectedLanguage: turnResult.detectedLanguage || resolved.detection.detectedLang,
      ...turnResult,
      executedResult,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
