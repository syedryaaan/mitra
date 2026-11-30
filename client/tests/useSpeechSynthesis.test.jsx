import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSpeechSynthesis } from '../src/hooks/useSpeechSynthesis';
import { selectBestVoice, speechService } from '../src/services/speechService';

describe('speechService & useSpeechSynthesis', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('selects matching regional voices for hi-IN, te-IN, and en-IN', () => {
    expect(selectBestVoice('hi')?.lang).toBe('hi-IN');
    expect(selectBestVoice('te')?.lang).toBe('te-IN');
    expect(selectBestVoice('en')?.lang).toBe('en-IN');
  });

  it('supports Play, Pause, Resume, Stop and cancels overlapping utterances', () => {
    const { result } = renderHook(() =>
      useSpeechSynthesis({ lang: 'hi', enabled: true, rate: 0.95 })
    );

    expect(result.current.isSupported).toBe(true);
    expect(result.current.hasMatchingVoice).toBe(true);

    act(() => {
      result.current.speak('नमस्ते! आज आपने कौनसी फसल बेची?');
    });

    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    const firstUtterance = window.speechSynthesis.speak.mock.calls[0][0];
    expect(firstUtterance.lang).toBe('hi-IN');
    expect(result.current.status).toBe('speaking');

    act(() => {
      result.current.pause();
    });
    expect(window.speechSynthesis.pause).toHaveBeenCalled();
    expect(result.current.status).toBe('paused');

    act(() => {
      result.current.resume();
    });
    expect(window.speechSynthesis.resume).toHaveBeenCalled();
    expect(result.current.status).toBe('speaking');

    // Speaking a new prompt cancels previous and speaks after Chrome cancel-delay
    act(() => {
      result.current.speak('अगला सवाल');
    });
    expect(window.speechSynthesis.cancel).toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(60);
    });
    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(2);

    act(() => {
      result.current.stop();
    });
    expect(result.current.status).toBe('idle');
    speechService.stop();
    vi.useRealTimers();
  });

  it('detects autoplay not-allowed error and surfaces autoplayBlocked flag', () => {
    window.speechSynthesis.speak.mockImplementationOnce((utterance) => {
      utterance.onerror?.({ error: 'not-allowed' });
    });

    const { result } = renderHook(() =>
      useSpeechSynthesis({ lang: 'en', enabled: true })
    );

    act(() => {
      result.current.speak('Hello farmer');
    });

    expect(result.current.autoplayBlocked).toBe(true);
    expect(result.current.status).toBe('idle');
    vi.useRealTimers();
  });

  it('reports missing voice accurately when no matching OS voice is installed', () => {
    window.speechSynthesis.getVoices.mockReturnValue([
      { name: 'English US', lang: 'en-US', voiceURI: 'en-US' },
    ]);

    const { result } = renderHook(() =>
      useSpeechSynthesis({ lang: 'te', enabled: true })
    );

    expect(result.current.hasMatchingVoice).toBe(false);
    vi.useRealTimers();
  });

  it('rejects empty text, raw JSON, and internal stack traces without calling speechSynthesis.speak', () => {
    const { result } = renderHook(() =>
      useSpeechSynthesis({ lang: 'en', enabled: true })
    );

    let ok1, ok2, ok3;
    act(() => {
      ok1 = result.current.speak('   ');
      ok2 = result.current.speak('{"status":"ok","reply":"hidden"}');
      ok3 = result.current.speak('TypeError: bad\n    at fn (app.js:10:2)');
    });

    expect(ok1).toBe(false);
    expect(ok2).toBe(false);
    expect(ok3).toBe(false);
    expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
    expect(result.current.status).toBe('idle');
    vi.useRealTimers();
  });

  it('completes speech cleanly on onend and surfaces non-autoplay synthesis errors', () => {
    const { result } = renderHook(() =>
      useSpeechSynthesis({ lang: 'en', enabled: true })
    );

    act(() => {
      result.current.speak('Wheat price is 2200 rupees per quintal.');
    });
    expect(result.current.status).toBe('speaking');

    const firstUtterance = window.speechSynthesis.speak.mock.calls[0][0];
    act(() => {
      window.speechSynthesis.speaking = false;
      firstUtterance.onend?.();
    });
    expect(result.current.status).toBe('idle');

    window.speechSynthesis.speak.mockImplementationOnce((utterance) => {
      utterance.onstart?.();
      utterance.onerror?.({ error: 'synthesis-failed' });
    });

    act(() => {
      result.current.speak('Next answer');
    });
    expect(result.current.status).toBe('error');
    expect(result.current.errorCode).toBe('synthesis-failed');
    vi.useRealTimers();
  });

  it('updates matchedVoice when voiceschanged fires for Telugu', () => {
    let voicesChangedCb = null;
    window.speechSynthesis.getVoices.mockReturnValue([
      { name: 'Rishi', lang: 'en-IN', voiceURI: 'Rishi' },
    ]);
    window.speechSynthesis.addEventListener.mockImplementation((event, cb) => {
      if (event === 'voiceschanged') voicesChangedCb = cb;
    });

    const { result } = renderHook(() =>
      useSpeechSynthesis({ lang: 'te', enabled: true })
    );
    expect(result.current.hasMatchingVoice).toBe(false);

    window.speechSynthesis.getVoices.mockReturnValue([
      { name: 'Rishi', lang: 'en-IN', voiceURI: 'Rishi' },
      { name: 'Google తెలుగు', lang: 'te-IN', voiceURI: 'Google తెలుగు' },
    ]);
    act(() => {
      voicesChangedCb?.();
    });

    expect(result.current.hasMatchingVoice).toBe(true);
    expect(result.current.matchedVoice?.lang).toBe('te-IN');
    vi.useRealTimers();
  });
});
