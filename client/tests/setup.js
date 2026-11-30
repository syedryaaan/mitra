import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Polyfill ResizeObserver for Recharts ResponsiveContainer in jsdom
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver = MockResizeObserver;

const DEFAULT_VOICES = [
  { name: 'Google हिन्दी', lang: 'hi-IN', voiceURI: 'Google हिन्दी' },
  { name: 'Google తెలుగు', lang: 'te-IN', voiceURI: 'Google తెలుగు' },
  { name: 'Rishi', lang: 'en-IN', voiceURI: 'Rishi' },
];

// Mock speechSynthesis in jsdom
const mockSpeechSynthesis = {
  speaking: false,
  paused: false,
  pending: false,
  speak: vi.fn((utterance) => {
    mockSpeechSynthesis.speaking = true;
    utterance.onstart?.();
  }),
  cancel: vi.fn(() => {
    mockSpeechSynthesis.speaking = false;
    mockSpeechSynthesis.paused = false;
  }),
  pause: vi.fn(() => {
    mockSpeechSynthesis.paused = true;
  }),
  resume: vi.fn(() => {
    mockSpeechSynthesis.paused = false;
  }),
  getVoices: vi.fn(() => DEFAULT_VOICES),
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
};

Object.defineProperty(window, 'speechSynthesis', {
  writable: true,
  value: mockSpeechSynthesis,
});

window.SpeechSynthesisUtterance = function MockUtterance(text) {
  this.text = text;
  this.lang = 'en-IN';
  this.rate = 1;
  this.pitch = 1;
  this.voice = null;
};

// Default fetch mock simulates offline/unreachable backend cleanly in unit tests;
// tests covering server 503/400 responses explicitly override globalThis.fetch.
const defaultOfflineFetch = () => Promise.reject(new TypeError('Failed to fetch'));
globalThis.fetch = vi.fn(defaultOfflineFetch);

afterEach(() => {
  cleanup();
  localStorage.clear();
  mockSpeechSynthesis.speaking = false;
  mockSpeechSynthesis.paused = false;
  mockSpeechSynthesis.pending = false;
  globalThis.fetch = vi.fn(defaultOfflineFetch);
  vi.clearAllMocks();
});
