import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { getLanguageInfo, normalizeLanguageCode } from '../utils/languages.js';

const execFileAsync = promisify(execFile);

/**
 * Wrap raw 16-bit PCM mono audio into a standard RIFF WAVE container.
 */
export function wrapPcmInWav(pcmBuffer, sampleRate = 24000, numChannels = 1, bitsPerSample = 16) {
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

async function synthesizeWithMacOS({ text, macVoice, rate }) {
  if (process.platform !== 'darwin' || !macVoice) return null;
  const id = crypto.randomBytes(6).toString('hex');
  const aiffPath = path.join(os.tmpdir(), `mm_tts_${id}.aiff`);
  const wavPath = path.join(os.tmpdir(), `mm_tts_${id}.wav`);
  const wpm = String(Math.round(180 * rate));

  try {
    await execFileAsync('say', ['-v', macVoice, '-r', wpm, '-o', aiffPath, text], { timeout: 8000 });
    await execFileAsync('afconvert', ['-f', 'WAVE', '-d', 'LEI16', aiffPath, wavPath], { timeout: 5000 });
    const audioBuffer = await fs.readFile(wavPath);
    return { audioBuffer, provider: 'macos-say', voice: macVoice };
  } catch {
    return null;
  } finally {
    await Promise.allSettled([fs.unlink(aiffPath), fs.unlink(wavPath)]);
  }
}

async function synthesizeWithGeminiTTS({ text, fetchImpl = fetch }) {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9500);
  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } },
            },
          },
        }),
      }
    );

    if (!res.ok) return null;
    const payload = await res.json();
    const inlineData = payload?.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    if (!inlineData?.data) return null;

    const pcm = Buffer.from(inlineData.data, 'base64');
    const rateMatch = String(inlineData.mimeType || '').match(/rate=(\d+)/);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
    const audioBuffer = wrapPcmInWav(pcm, sampleRate);
    return { audioBuffer, provider: 'gemini-tts', voice: 'Kore' };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Synthesizes natural WAV audio for all 12 supported languages.
 * Prefers macOS local Indian voice when installed (low latency), and uses Gemini 2.5 Neural TTS
 * for regional languages without local OS voices (ur, mr, gu, ml, pa, or) or cross-platform hosts.
 */
export async function synthesizeSpeechAudio({ text, lang = 'en', rate = 0.95, fetchImpl = fetch }) {
  const cleanText = String(text || '').trim().slice(0, 500);
  if (!cleanText) return null;

  const normalizedLang = normalizeLanguageCode(lang);
  const langInfo = getLanguageInfo(normalizedLang);
  const clampedRate = Number.isFinite(Number(rate))
    ? Math.min(1.4, Math.max(0.7, Number(rate)))
    : 0.95;

  // Prefer fast native OS voice when available (en, hi, te, bn, ta, kn on macOS)
  if (langInfo.macVoice && process.platform === 'darwin') {
    const macResult = await synthesizeWithMacOS({
      text: cleanText,
      macVoice: langInfo.macVoice,
      rate: clampedRate,
    });
    if (macResult) return macResult;
  }

  // Fallback / neural provider for ur, mr, gu, ml, pa, or and Linux/Docker hosts
  const geminiResult = await synthesizeWithGeminiTTS({
    text: cleanText,
    fetchImpl,
  });
  if (geminiResult) return geminiResult;

  return null;
}
