import { getSpeechLangCode, isTTSSupported, speechService } from '../services/speechService';

export { getSpeechLangCode, isTTSSupported };

export function isSpeechRecognitionSupported() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function getSpeechRecognitionConstructor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export function mapMediaErrorToCode(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'permission-denied';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'not-found';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'in-use';
  }
  if (name === 'AbortError') {
    return 'cancelled';
  }
  return 'audio-capture';
}

export function mapSpeechErrorToCode(eventError) {
  switch (eventError) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'permission-denied';
    case 'audio-capture':
      return 'not-found';
    case 'no-speech':
      return 'no-speech';
    case 'network':
      return 'network';
    case 'aborted':
      return 'cancelled';
    case 'language-not-supported':
      return 'unsupported-language';
    default:
      return 'service-unavailable';
  }
}

export function speakText(text, lang = 'en', enabled = true) {
  if (!enabled || !isTTSSupported() || !text) return false;
  return speechService.speak(text, { lang });
}

export function stopSpeaking() {
  speechService.stop();
}
