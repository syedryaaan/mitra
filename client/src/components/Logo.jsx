import React from 'react';

export function Logo({ size = 38, showText = true, darkText = false }) {
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className="flex items-center justify-center rounded-xl bg-[#14532D] text-[#FACC15] shadow-sm shrink-0"
        style={{ width: size, height: size }}
      >
        <svg
          width={Math.round(size * 0.65)}
          height={Math.round(size * 0.65)}
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M12 21V9"
            stroke="#22C55E"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M12 13C12 9 8.5 6 4.5 6C4.5 10 7.5 13 12 13Z"
            fill="#22C55E"
          />
          <path
            d="M12 11C12 7 15.5 4 19.5 4C19.5 8 16.5 11 12 11Z"
            fill="#FACC15"
          />
          <circle cx="12" cy="18" r="2.2" fill="#FACC15" />
        </svg>
      </div>
      {showText && (
        <div className="leading-tight">
          <span
            className={`font-extrabold tracking-tight text-lg ${
              darkText ? 'text-[#14532D]' : 'text-white'
            }`}
          >
            Mandi<span className="text-[#22C55E]">Mitra</span>
          </span>
        </div>
      )}
    </div>
  );
}
