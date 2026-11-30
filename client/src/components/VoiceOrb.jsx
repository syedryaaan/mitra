import React from 'react';
import { Mic, Square, Sparkles, Volume2, AlertTriangle, Loader2 } from 'lucide-react';

/**
 * Original MandiMitra Siri-inspired animated voice orb.
 * States: idle | requesting | listening | thinking | speaking | error
 */
export function VoiceOrb({
  state = 'idle',
  audioLevel = 0,
  bands = [0.2, 0.3, 0.25, 0.3, 0.2],
  hasAnalyser = false,
  onClick,
  ariaLabel,
}) {
  const isListening = state === 'listening';
  const isThinking = state === 'thinking';
  const isSpeaking = state === 'speaking';
  const isRequesting = state === 'requesting';
  const isError = state === 'error';

  const dynamicScale = isListening
    ? hasAnalyser
      ? 1 + audioLevel * 0.28
      : 1.08
    : isSpeaking
    ? 1.06
    : 1;

  const haloColor = isError
    ? 'from-rose-500/40 via-red-500/20 to-transparent'
    : isListening
    ? 'from-[#22C55E]/55 via-[#FACC15]/30 to-transparent'
    : isSpeaking
    ? 'from-[#FACC15]/50 via-[#22C55E]/35 to-transparent'
    : isThinking
    ? 'from-[#4ADE80]/45 via-[#FACC15]/30 to-transparent'
    : 'from-[#22C55E]/30 via-[#16A34A]/15 to-transparent';

  const coreGradient = isError
    ? 'from-rose-600 via-red-600 to-rose-800 border-rose-300/60'
    : isListening
    ? 'from-[#22C55E] via-[#16A34A] to-[#14532D] border-[#86EFAC]/80'
    : isSpeaking
    ? 'from-[#16A34A] via-[#15803D] to-[#14532D] border-[#FACC15]/80'
    : isThinking
    ? 'from-[#14532D] via-[#166534] to-[#15803D] border-[#FACC15]/60'
    : 'from-[#16A34A] via-[#15803D] to-[#14532D] border-[#4ADE80]/40';

  return (
    <div className="relative flex flex-col items-center justify-center select-none">
      {/* Ambient Radial Aura */}
      <div className="relative flex items-center justify-center w-48 h-48 sm:w-56 sm:h-56">
        <div
          className={`absolute inset-0 rounded-full bg-gradient-radial ${haloColor} blur-2xl transition-all duration-300`}
          style={{
            transform: `scale(${isListening ? 1.05 + audioLevel * 0.45 : isSpeaking ? 1.15 : 0.95})`,
          }}
        />

        {/* Animated Outer Rings for Listening / Speaking / Thinking */}
        {isListening && (
          <>
            <span className="absolute inset-3 rounded-full border-2 border-[#4ADE80]/50 animate-pulse-ring" />
            <span
              className="absolute inset-6 rounded-full border border-[#FACC15]/40 animate-pulse-ring"
              style={{ animationDelay: '450ms' }}
            />
          </>
        )}

        {isSpeaking && (
          <>
            <span className="absolute inset-4 rounded-full border-2 border-[#FACC15]/55 animate-pulse-ring" />
            <span
              className="absolute inset-7 rounded-full border border-[#4ADE80]/45 animate-pulse-ring"
              style={{ animationDelay: '350ms' }}
            />
          </>
        )}

        {isThinking && (
          <span className="absolute inset-4 rounded-full border-2 border-t-[#FACC15] border-r-[#4ADE80] border-b-transparent border-l-transparent animate-spin" />
        )}

        {/* Interactive Core Orb */}
        <button
          type="button"
          onClick={onClick}
          disabled={isRequesting}
          aria-label={ariaLabel}
          className={`relative w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-gradient-to-br ${coreGradient} border-2 shadow-[0_0_50px_rgba(34,197,94,0.4)] flex items-center justify-center text-white transition-transform duration-150 focus:outline-none focus:ring-4 focus:ring-[#FACC15]/50 active:scale-95 disabled:opacity-80`}
          style={{ transform: `scale(${dynamicScale})` }}
        >
          {/* Inner glossy highlight */}
          <span className="absolute inset-2 rounded-full bg-gradient-to-b from-white/20 to-transparent pointer-events-none" />

          {isRequesting || isThinking ? (
            <Loader2 className="w-11 h-11 text-[#FACC15] animate-spin relative z-10" />
          ) : isListening ? (
            <Square className="w-10 h-10 text-white relative z-10" />
          ) : isSpeaking ? (
            <Volume2 className="w-12 h-12 text-[#FACC15] relative z-10 animate-pulse" />
          ) : isError ? (
            <AlertTriangle className="w-11 h-11 text-white relative z-10" />
          ) : (
            <div className="relative z-10 flex flex-col items-center">
              <Mic className="w-12 h-12 text-white" />
              <Sparkles className="w-4 h-4 text-[#FACC15] -mt-1" />
            </div>
          )}
        </button>
      </div>

      {/* Real-time Audio Waveform Bars when Listening or Speaking */}
      {(isListening || isSpeaking) && (
        <div
          aria-hidden="true"
          className="flex items-center justify-center gap-1.5 h-8 -mt-2"
        >
          {bands.map((level, idx) => (
            <span
              key={idx}
              className={`w-1.5 rounded-full transition-all duration-100 ${
                isSpeaking ? 'bg-[#FACC15] animate-wave-bar' : 'bg-[#4ADE80]'
              }`}
              style={{
                height: isListening && hasAnalyser ? `${Math.round(8 + level * 24)}px` : '22px',
                animationDelay: `${idx * 110}ms`,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
