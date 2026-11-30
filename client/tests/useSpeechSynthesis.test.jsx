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
});
