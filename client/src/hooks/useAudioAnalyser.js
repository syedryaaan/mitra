import { useEffect, useRef, useState } from 'react';

/**
 * Analyses microphone audio amplitude (0..1) and 5 frequency bands using an
 * existing shared MediaStream (e.g. from MediaRecorder) without opening a second
 * competing getUserMedia() hardware capture stream alongside Web Speech API.
 */
export function useAudioAnalyser(active, { mediaStream = null, isSpeechActive = false } = {}) {
  const [audioLevel, setAudioLevel] = useState(0);
  const [bands, setBands] = useState([0.2, 0.3, 0.25, 0.3, 0.2]);
  const [hasAnalyser, setHasAnalyser] = useState(false);

  const rafRef = useRef(null);
  const ctxRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const cleanup = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (ctxRef.current) {
        ctxRef.current.close().catch(() => {});
        ctxRef.current = null;
      }
      setHasAnalyser(false);
      setAudioLevel(0);
      setBands([0.2, 0.3, 0.25, 0.3, 0.2]);
    };

    if (!active) {
      cleanup();
      return undefined;
    }

    // Only use WebAudio on an already-acquired shared MediaStream so we never race
    // Chrome's Web Speech API for exclusive microphone hardware access.
    if (
      mediaStream &&
      typeof window !== 'undefined' &&
      (window.AudioContext || window.webkitAudioContext)
    ) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const audioCtx = new AudioCtx();
        ctxRef.current = audioCtx;

        const source = audioCtx.createMediaStreamSource(mediaStream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.75;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        setHasAnalyser(true);

        const tick = () => {
          if (cancelled) return;
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i += 1) {
            sum += dataArray[i];
          }
          const avg = sum / (dataArray.length * 255);
          setAudioLevel(Math.min(1, avg * 2.4));

          const step = Math.max(1, Math.floor(dataArray.length / 5));
          setBands(
            [0, 1, 2, 3, 4].map((idx) =>
              Math.max(0.18, Math.min(1, (dataArray[idx * step] || 0) / 180))
            )
          );
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);

        return () => {
          cancelled = true;
          cleanup();
        };
      } catch {
        setHasAnalyser(false);
      }
    }

    return () => {
      cancelled = true;
      cleanup();
    };
  }, [active, mediaStream]);

  // Smooth reactive fallback amplitude when interim speech transcripts arrive
  useEffect(() => {
    if (!active || mediaStream) return;
    if (isSpeechActive) {
      setAudioLevel(0.65);
      setBands([0.45, 0.75, 0.9, 0.7, 0.5]);
    } else {
      setAudioLevel(0.22);
      setBands([0.22, 0.34, 0.28, 0.34, 0.22]);
    }
  }, [active, mediaStream, isSpeechActive]);

  return { audioLevel, bands, hasAnalyser };
}
