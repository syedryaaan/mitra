import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVoiceController, BOT_STATES } from '../src/hooks/useVoiceController';

describe('useVoiceController centralized state machine', () => {
  let mockRec;
  let origSpeechRecognition;
  let origFetch;

  beforeEach(() => {
    vi.useFakeTimers();
    origSpeechRecognition = window.SpeechRecognition;
    origFetch = globalThis.fetch;

    mockRec = {
      lang: '',
      continuous: false,
      interimResults: false,
      maxAlternatives: 1,
      start: vi.fn(() => mockRec.onstart?.()),
      stop: vi.fn(() => mockRec.onend?.()),
      abort: vi.fn(),
      onstart: null,
      onresult: null,
      onerror: null,
      onend: null,
      onnomatch: null,
    };

    window.SpeechRecognition = function MockSpeechRecognition() {
      return mockRec;
    };
  });

  afterEach(() => {
    window.SpeechRecognition = origSpeechRecognition;
    globalThis.fetch = origFetch;
    vi.useRealTimers();
  });

  function setupController(overrides = {}) {
    const syncAssistantAction = vi.fn().mockResolvedValue(null);
    const selectLanguage = vi.fn();
    const updateTtsRate = vi.fn();
    const toggleWakeWord = vi.fn();

    const {
      wakeWordEnabled: initialWake = false,
      language: initialLang = 'en',
      ttsEnabled: initialTts = true,
      ...restOverrides
    } = overrides;

    const hook = renderHook(
      (props) =>
        useVoiceController({
          language: props.language ?? initialLang,
          autoDetectLanguage: true,
          selectLanguage,
          ttsEnabled: props.ttsEnabled ?? initialTts,
          ttsRate: 0.95,
          updateTtsRate,
          ttsVoiceURI: '',
          wakeWordEnabled: props.wakeWordEnabled ?? initialWake,
          toggleWakeWord,
          profile: { farmerId: 'test-f', defaultUnit: 'Quintal', defaultMandi: 'Local Mandi' },
          transactions: [],
          syncAssistantAction,
          ...restOverrides,
        }),
      { initialProps: { wakeWordEnabled: initialWake, language: initialLang, ttsEnabled: initialTts } }
    );
    return { ...hook, syncAssistantAction, selectLanguage, toggleWakeWord };
  }

  it('reports UNSUPPORTED cleanly when SpeechRecognition and MediaRecorder are unavailable', () => {
    window.SpeechRecognition = undefined;
    window.webkitSpeechRecognition = undefined;

    const { result } = setupController();
    expect(result.current.botState).toBe(BOT_STATES.UNSUPPORTED);
  });

  it('cancels in-flight API requests via AbortController so late responses never mutate UI state', async () => {
    let capturedSignal = null;
    let rejectOrResolveFetch;
    globalThis.fetch = vi.fn((_url, opts) => {
      capturedSignal = opts?.signal;
      return new Promise((resolve, reject) => {
        rejectOrResolveFetch = { resolve, reject };
        opts?.signal?.addEventListener('abort', () => {
          const e = new Error('Aborted');
          e.name = 'AbortError';
          reject(e);
        });
      });
    });

    const { result } = setupController();

    act(() => {
      result.current.submitUtterance('What is artificial intelligence?');
    });

    expect(result.current.botState).toBe(BOT_STATES.PROCESSING);
    expect(result.current.messages).toHaveLength(1);
    expect(capturedSignal?.aborted).toBe(false);

    // User cancels mid-flight (e.g. Clear Conversation / Stop)
    act(() => {
      result.current.clearConversation();
    });

    expect(capturedSignal?.aborted).toBe(true);
    expect(result.current.botState).toBe(BOT_STATES.CANCELLED);
    expect(result.current.messages).toHaveLength(0);

    // Cancel settles back to IDLE
    act(() => {
      vi.advanceTimersByTime(80);
    });
    expect(result.current.botState).toBe(BOT_STATES.IDLE);

    // Late resolution must never add stale assistant messages
    act(() => {
      rejectOrResolveFetch.resolve({
        ok: true,
        json: async () => ({ reply: 'Late stale answer', nextState: {}, cards: [] }),
      });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.messages).toHaveLength(0);
  });

  it('interrupts active SPEAKING immediately and starts a fresh LISTENING session', async () => {
    const { result } = setupController();

    await act(async () => {
      await result.current.submitUtterance('Tell me a joke');
    });

    expect(result.current.botState).toBe(BOT_STATES.SPEAKING);

    act(() => {
      result.current.handleInterrupt();
    });

    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    expect(result.current.botState).toBe(BOT_STATES.LISTENING);
    expect(mockRec.start).toHaveBeenCalled();
  });

  it('handles Hey Mitra wake-word lifecycle: bare wake -> ack -> command listening -> ambient recovery', async () => {
    const { result, rerender } = setupController({ wakeWordEnabled: false });
    expect(result.current.botState).toBe(BOT_STATES.IDLE);

    rerender({ wakeWordEnabled: true, language: 'en', ttsEnabled: true });
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(result.current.botState).toBe(BOT_STATES.WAKE_WORD_LISTENING);

    // Ambient speech WITHOUT wake phrase in waiting_wake mode -> ignored and re-armed
    act(() => {
      mockRec.onresult({
        results: [Object.assign([{ transcript: 'random background chatter' }], { isFinal: true })],
      });
      mockRec.stop();
    });
    // First flush 90ms processing timer -> React effect schedules 220ms re-arm
    act(() => {
      vi.advanceTimersByTime(120);
    });
    // Then flush 220ms re-arm timer -> restarts listening cleanly
    act(() => {
      vi.advanceTimersByTime(260);
    });
    expect(result.current.messages).toHaveLength(0);
    expect(result.current.botState).toBe(BOT_STATES.WAKE_WORD_LISTENING);

    // Bare "Hey Mitra" settles -> speaks ack -> opens LISTENING for actual question
    act(() => {
      mockRec.onresult({
        results: [Object.assign([{ transcript: 'Hey Mitra' }], { isFinal: false })],
      });
    });
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(result.current.wakePhase).toBe('awaiting_command');
    expect(result.current.botState).toBe(BOT_STATES.SPEAKING);

    // Simulate TTS ack completion -> transitions cleanly to command LISTENING
    const ackUtterance = window.speechSynthesis.speak.mock.calls.at(-1)?.[0];
    act(() => {
      ackUtterance?.onend?.();
    });
    act(() => {
      vi.advanceTimersByTime(250);
    });

    expect(result.current.botState).toBe(BOT_STATES.LISTENING);
  });

  it('speaks AI responses aloud for casual, farming, and confirmation replies and preserves text if TTS errors', async () => {
    globalThis.fetch = vi.fn(async (_url, opts) => {
      const body = JSON.parse(opts.body);
      if (body.utterance === 'Hello Mitra') {
        return {
          ok: true,
          json: async () => ({
            success: true,
            reply: 'Namaste! How can I help you today?',
            responseLanguage: 'en',
            nextState: {},
            cards: [],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          success: true,
          reply: '{"internal":"json"}',
          responseLanguage: 'en',
          nextState: {},
          cards: [],
        }),
      };
    });

    const { result } = setupController({ ttsEnabled: true });

    await act(async () => {
      await result.current.submitUtterance('Hello Mitra', { fromMic: true });
    });

    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    expect(window.speechSynthesis.speak.mock.calls[0][0].text).toBe(
      'Namaste! How can I help you today?'
    );
    expect(result.current.botState).toBe(BOT_STATES.SPEAKING);

    // JSON reply must NOT be spoken, and botState must return to IDLE cleanly
    await act(async () => {
      await result.current.submitUtterance('bad json test', { fromMic: true });
    });
    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    expect(result.current.botState).toBe(BOT_STATES.IDLE);

    // If TTS throws an error, visible message in chat must still be preserved
    window.speechSynthesis.speak.mockImplementationOnce((utterance) => {
      utterance.onerror?.({ error: 'synthesis-failed' });
    });
    await act(async () => {
      await result.current.submitUtterance('Hello Mitra', { fromMic: true });
    });
    expect(result.current.messages.at(-1)?.text).toBe('Namaste! How can I help you today?');
  });

  it('transitions to ERROR (never SPEAKING) when AI backend fails and returns false to preserve typed input', async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({
        ok: false,
        status: 500,
        json: () => Promise.resolve({ message: 'Service is temporarily unavailable.' }),
      })
    );

    const { result } = setupController();
    let ok = true;
    await act(async () => {
      ok = await result.current.submitUtterance('How can I improve wheat production?');
    });

    expect(ok).toBe(false);
    expect(result.current.botState).toBe(BOT_STATES.ERROR);
    expect(result.current.assistantBanner).toContain('Service is temporarily unavailable.');
    expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
  });
});
