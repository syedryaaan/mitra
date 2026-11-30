import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpeechRecognition } from '../src/hooks/useSpeechRecognition';

describe('useSpeechRecognition hook', () => {
  let mockInstance;
  let originalSpeechRecognition;

  beforeEach(() => {
    originalSpeechRecognition = window.SpeechRecognition;

    mockInstance = {
      lang: '',
      continuous: false,
      interimResults: false,
      maxAlternatives: 1,
      start: vi.fn(() => {
        mockInstance.onstart?.();
      }),
      stop: vi.fn(() => {
        mockInstance.onend?.();
      }),
      abort: vi.fn(),
      onstart: null,
      onresult: null,
      onerror: null,
      onend: null,
      onnomatch: null,
    };

    window.SpeechRecognition = function MockSpeechRecognition() {
      return mockInstance;
    };
  });

  afterEach(() => {
    window.SpeechRecognition = originalSpeechRecognition;
    vi.useRealTimers();
  });

  it('transitions through idle -> listening -> processing -> success without duplicate interim/final text', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useSpeechRecognition({ lang: 'hi' }));

    expect(result.current.status).toBe('idle');
    expect(result.current.isSupported).toBe(true);
    expect(result.current.speechLangCode).toBe('hi-IN');

    act(() => {
      result.current.startListening();
    });

    expect(result.current.status).toBe('listening');
    expect(mockInstance.lang).toBe('hi-IN');

    // Simulate interim then final result at index 0
    act(() => {
      mockInstance.onresult({
        results: [
          Object.assign([{ transcript: 'मैंने 20' }], { isFinal: false }),
        ],
      });
    });
    expect(result.current.interimTranscript).toBe('मैंने 20');

    act(() => {
      mockInstance.onresult({
        results: [
          Object.assign([{ transcript: 'मैंने 20 क्विंटल गेहूं बेचा' }], {
            isFinal: true,
          }),
        ],
      });
    });

    act(() => {
      result.current.stopListening();
    });
    expect(result.current.status).toBe('processing');

    act(() => {
      vi.advanceTimersByTime(150);
    });

    expect(result.current.status).toBe('success');
    expect(result.current.transcript).toBe('मैंने 20 क्विंटल गेहूं बेचा');
  });

  it('handles permission denied, audio-capture (not found), and language-not-supported errors', () => {
    const { result } = renderHook(() => useSpeechRecognition({ lang: 'te' }));
    expect(result.current.speechLangCode).toBe('te-IN');

    // Permission denied
    mockInstance.start = vi.fn(() => {
      mockInstance.onerror?.({ error: 'not-allowed' });
      mockInstance.onend?.();
    });
    act(() => {
      result.current.startListening();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('permission-denied');

    // Audio capture / mic not found
    mockInstance.start = vi.fn(() => {
      mockInstance.onerror?.({ error: 'audio-capture' });
      mockInstance.onend?.();
    });
    act(() => {
      result.current.startListening();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('not-found');

    // Unsupported language
    mockInstance.start = vi.fn(() => {
      mockInstance.onerror?.({ error: 'language-not-supported' });
      mockInstance.onend?.();
    });
    act(() => {
      result.current.startListening();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('unsupported-language');
  });

  it('recovers via stop fallback timer if browser hangs on recognition.stop()', () => {
    vi.useFakeTimers();
    mockInstance.stop = vi.fn(); // Browser fails to fire onend

    const { result } = renderHook(() => useSpeechRecognition({ lang: 'en' }));
    act(() => {
      result.current.startListening();
    });
    act(() => {
      mockInstance.onresult({
        results: [
          Object.assign([{ transcript: 'I sold 20 quintals of wheat' }], { isFinal: false }),
        ],
      });
    });

    act(() => {
      result.current.stopListening();
    });
    expect(result.current.status).toBe('processing');

    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(result.current.status).toBe('success');
    expect(result.current.transcript).toBe('I sold 20 quintals of wheat');
  });

  it('reports unsupported cleanly when SpeechRecognition API is absent', () => {
    window.SpeechRecognition = undefined;
    window.webkitSpeechRecognition = undefined;

    const { result } = renderHook(() => useSpeechRecognition({ lang: 'en' }));
    expect(result.current.isSupported).toBe(false);

    act(() => {
      result.current.startListening();
    });

    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('unsupported');
  });

  it('cleans up active recognition on unmount and language change', () => {
    const { result, rerender, unmount } = renderHook(
      ({ lang }) => useSpeechRecognition({ lang }),
      { initialProps: { lang: 'en' } }
    );

    act(() => {
      result.current.startListening();
    });
    expect(result.current.status).toBe('listening');

    rerender({ lang: 'hi' });
    expect(mockInstance.abort).toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
    expect(result.current.speechLangCode).toBe('hi-IN');

    act(() => {
      result.current.startListening();
    });
    unmount();
    expect(mockInstance.abort).toHaveBeenCalledTimes(2);
  });

  it('supports multiple consecutive recording sessions, ignores duplicate starts, and recovers from InvalidStateError', () => {
    vi.useFakeTimers();
    let ctorCalls = 0;
    window.SpeechRecognition = function TrackingMock() {
      ctorCalls += 1;
      return mockInstance;
    };

    const { result } = renderHook(() => useSpeechRecognition({ lang: 'en' }));

    // Session 1
    act(() => {
      result.current.startListening();
      result.current.startListening(); // Duplicate simultaneous start must be ignored
    });
    expect(mockInstance.start).toHaveBeenCalledTimes(1);
    act(() => {
      mockInstance.onresult({
        results: [Object.assign([{ transcript: 'Hello MandiMitra' }], { isFinal: true })],
      });
      result.current.stopListening();
      vi.advanceTimersByTime(120);
    });
    expect(result.current.status).toBe('success');
    expect(result.current.transcript).toBe('Hello MandiMitra');

    // Session 2: Click microphone a second time right away
    act(() => {
      result.current.startListening();
    });
    expect(result.current.status).toBe('listening');
    expect(result.current.transcript).toBe('');
    expect(ctorCalls).toBe(1); // Reuses ref instance cleanly

    act(() => {
      mockInstance.onresult({
        results: [Object.assign([{ transcript: 'Tell me a joke' }], { isFinal: true })],
      });
      result.current.stopListening();
      vi.advanceTimersByTime(120);
    });
    expect(result.current.status).toBe('success');
    expect(result.current.transcript).toBe('Tell me a joke');

    // Session 3: Unexpected InvalidStateError recovers automatically after short release delay
    let attempt = 0;
    mockInstance.start = vi.fn(() => {
      attempt += 1;
      if (attempt === 1) {
        const err = new Error('already started');
        err.name = 'InvalidStateError';
        throw err;
      }
      mockInstance.onstart?.();
    });

    act(() => {
      result.current.startListening();
    });
    expect(result.current.status).toBe('requesting_permission');
    act(() => {
      vi.advanceTimersByTime(160);
    });
    expect(result.current.status).toBe('listening');

    // Session 4 after unexpected onend (no-speech -> error -> restart works)
    act(() => {
      mockInstance.onend?.();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('no-speech');

    mockInstance.start = vi.fn(() => mockInstance.onstart?.());
    act(() => {
      result.current.startListening();
    });
    expect(result.current.status).toBe('listening');
  });

  it('completes 10 consecutive recording sessions reliably and rejects empty whitespace transcripts', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useSpeechRecognition({ lang: 'hi' }));

    for (let i = 1; i <= 10; i += 1) {
      act(() => {
        result.current.startListening();
      });
      expect(result.current.status).toBe('listening');

      act(() => {
        mockInstance.onresult({
          results: [
            Object.assign([{ transcript: `मैंने ${i} क्विंटल गेहूं बेचा` }], { isFinal: true }),
          ],
        });
        result.current.stopListening();
        vi.advanceTimersByTime(120);
      });

      expect(result.current.status).toBe('success');
      expect(result.current.transcript).toBe(`मैंने ${i} क्विंटल गेहूं बेचा`);
    }

    // Session 11: Empty / whitespace-only speech -> recoverable no-speech error, then Session 12 works
    act(() => {
      result.current.startListening();
    });
    act(() => {
      mockInstance.onresult({
        results: [Object.assign([{ transcript: '   ' }], { isFinal: true })],
      });
      result.current.stopListening();
    });
    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('no-speech');

    act(() => {
      result.current.startListening();
    });
    expect(result.current.status).toBe('listening');
  });
});
