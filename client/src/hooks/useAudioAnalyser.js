import { useEffect, useRef, useState } from 'react';

/**
 * Captures real-time microphone audio amplitude (0..1) and 5 frequency bands
 * strictly while `active` is true, and immediately releases hardware on stop/unmount.
 */
export function useAudioAnalyser(active) {
  const [audioLevel, setAudioLevel] = useState(0);
  const [bands, setBands] = useState([0.2, 0.3, 0.25, 0.3, 0.2]);
  const [hasAnalyser, setHasAnalyser] = useState(false);

  const rafRef = useRef(null);
  const streamRef = useRef(null);
  const ctxRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const cleanup = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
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

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof window === 'undefined' ||
      (!window.AudioContext && !window.webkitAudioContext)
    ) {
      return undefined;
    }

    const startAnalyser = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const audioCtx = new AudioCtx();
        ctxRef.current = audioCtx;

        const source = audioCtx.createMediaStreamSource(stream);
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
          const normalized = Math.min(1, avg * 2.4);
          setAudioLevel(normalized);

          const step = Math.max(1, Math.floor(dataArray.length / 5));
          const nextBands = [0, 1, 2, 3, 4].map((idx) =>
            Math.max(0.18, Math.min(1, (dataArray[idx * step] || 0) / 180))
          );
          setBands(nextBands);
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        // Gracefully fall back if hardware stream cannot be shared with analyser
        setHasAnalyser(false);
      }
    };

    const startTimer = setTimeout(() => {
      if (!cancelled) {
        startAnalyser();
      }
    }, 120);

    return () => {
      cancelled = true;
      clearTimeout(startTimer);
      cleanup();
    };
  }, [active]);

  return { audioLevel, bands, hasAnalyser };
}
