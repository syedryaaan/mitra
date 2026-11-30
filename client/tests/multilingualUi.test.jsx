import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { renderHook, act } from '@testing-library/react';
import App from '../src/App';
import { LANGUAGES } from '../src/i18n/translations';
import { useSpeechRecognition } from '../src/hooks/useSpeechRecognition';

describe('12-Language Support, Settings UI & Hey Mitra Wake-Word Flows', () => {
  let originalSpeechRecognition;
  let originalMediaDevices;
  let originalMediaRecorder;
  let mockRec;

  beforeEach(() => {
    originalSpeechRecognition = window.SpeechRecognition;
    originalMediaDevices = navigator.mediaDevices;
    originalMediaRecorder = window.MediaRecorder;

    mockRec = {
      lang: '',
      continuous: false,
      interimResults: true,
      maxAlternatives: 1,
      start: vi.fn(() => {
        mockRec.onstart?.();
      }),
      stop: vi.fn(() => {
        mockRec.onend?.();
      }),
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
    window.SpeechRecognition = originalSpeechRecognition;
    window.MediaRecorder = originalMediaRecorder;
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: originalMediaDevices,
    });
  });

  it('displays all 12 native Indian/English languages on LanguageSelectPage & ProfileSettingsPage with Auto-Detect and Hey Mitra toggles', async () => {
    window.history.pushState({}, '', '/language');
    render(<App />);

    for (const lang of LANGUAGES) {
      expect(screen.getAllByText(lang.nativeName).length).toBeGreaterThan(0);
    }

    // Select Punjabi -> verify label switches -> enter Demo Mode
    fireEvent.click(screen.getByText('ਪੰਜਾਬੀ'));
    expect(screen.getByText('ਆਪਣੀ ਪਸੰਦੀਦਾ ਭਾਸ਼ਾ ਚੁਣੋ')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /ਡੈਮੋ ਦੇਖੋ/i }));
    await waitFor(() => {
      expect(screen.getAllByText('Profile').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText('Profile')[0]);
    await waitFor(() => {
      expect(screen.getByText('Profile & Settings')).toBeInTheDocument();
    });

    // Verify all 12 languages + Auto-Detect + Hey Mitra switches in Settings (Header select + Settings grid)
    expect(screen.getAllByText('ଓଡ଼ିଆ').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('தமிழ்').length).toBeGreaterThanOrEqual(2);
    const autoSwitch = screen.getByRole('switch', { name: /Auto-Detect Language/i });
    const wakeSwitch = screen.getByRole('switch', { name: /Hey Mitra Wake-Word/i });
    expect(autoSwitch).toHaveAttribute('aria-checked', 'true');
    expect(wakeSwitch).toHaveAttribute('aria-checked', 'false');

    fireEvent.click(autoSwitch);
    expect(autoSwitch).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(wakeSwitch);
    expect(wakeSwitch).toHaveAttribute('aria-checked', 'true');
  });

  it('activates Hey Mitra wake-word listening cleanly, responds to Hey Mitra, and stops immediately on Turn Off', async () => {
    localStorage.setItem('mandimitra_lang', 'en');
    localStorage.setItem('mandimitra_onboarded', 'true');
    localStorage.setItem('mandimitra_profile', JSON.stringify({ farmerId: 'f1', name: 'Ramesh' }));
    window.history.pushState({}, '', '/record');

    render(<App />);

    // Enable Hey Mitra Wake-Word explicitly
    const wakeBtn = screen.getByRole('button', { name: /Hey Mitra Wake-Word/i });
    fireEvent.click(wakeBtn);

    await waitFor(() => {
      expect(screen.getByText(/Listening for "Hey Mitra"/i)).toBeInTheDocument();
    });

    // Speak "Hey Mitra, what is the capital of India?" in one breath
    mockRec.onresult({
      results: [
        Object.assign([{ transcript: 'Hey Mitra, what is the capital of India?' }], {
          isFinal: true,
        }),
      ],
    });
    mockRec.stop();

    await waitFor(() => {
      expect(screen.getAllByText(/New Delhi/i).length).toBeGreaterThan(0);
    });

    // Turn off Hey Mitra cleanly
    fireEvent.click(screen.getByRole('button', { name: /Turn Off/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Listening for "Hey Mitra"/i)).not.toBeInTheDocument();
    });
  });

  it('falls back to MediaRecorder + backend Gemini Audio STT when Web Speech API is absent', async () => {
    window.SpeechRecognition = undefined;
    window.webkitSpeechRecognition = undefined;

    const fakeTrack = { stop: vi.fn() };
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn(() => Promise.resolve({ getTracks: () => [fakeTrack] })),
      },
    });

    let recorderInstance;
    window.MediaRecorder = class MockMediaRecorder {
      constructor() {
        this.state = 'inactive';
        this.mimeType = 'audio/webm';
        recorderInstance = this;
      }
      static isTypeSupported() {
        return true;
      }
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable?.({ data: new Blob(['audio-bytes'], { type: 'audio/webm' }) });
        this.onstop?.();
      }
    };

    globalThis.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            success: true,
            provider: 'gemini-audio-stt',
            transcript: 'ନମସ୍କାର',
            detectedLanguage: 'or',
          }),
      })
    );

    const { result } = renderHook(() => useSpeechRecognition({ lang: 'or' }));
    expect(result.current.isSupported).toBe(true);
    expect(result.current.speechProvider).toBe('gemini-audio');

    await act(async () => {
      result.current.startListening();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.status).toBe('listening');

    await act(async () => {
      result.current.stopListening();
      await new Promise((r) => setTimeout(r, 40));
    });

    expect(recorderInstance.state).toBe('inactive');
    expect(fakeTrack.stop).toHaveBeenCalled();
    expect(result.current.status).toBe('success');
    expect(result.current.transcript).toBe('ନମସ୍କାର');
  });
});
