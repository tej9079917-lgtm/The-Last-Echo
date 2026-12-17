import React from 'react';

interface TitleOverlayProps {
  hasSave: boolean;
  onNewGame: () => void;
  onContinue: () => void;
  onOpenSaveSlots: () => void;
  onOpenSettings: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  hasSave,
  onNewGame,
  onContinue,
  onOpenSaveSlots,
  onOpenSettings,
}) => {
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-14 pointer-events-none"
      style={{
        background:
          'linear-gradient(95deg, rgba(8,11,15,0.94) 0%, rgba(8,11,15,0.78) 36%, rgba(8,11,15,0.16) 62%, rgba(8,11,15,0.06) 100%)',
      }}
    >
      {/* Top quiet year & prototype metadata (unboxed text, zero pills) */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tracking-[0.22em] text-[#9fb1c4] uppercase">
        <span>Year 2189</span>
        <span aria-hidden="true">·</span>
        <span>Sector 07</span>
        <span aria-hidden="true">·</span>
        <span>Prototype 002 · Forgotten City</span>
      </div>

      {/* Left-third negative-space Title Lockup & Menu */}
      <div className="max-w-lg pointer-events-auto my-auto">
        {/* Bespoke inline SVG Title Emblem */}
        <svg
          viewBox="0 0 460 112"
          className="w-full max-w-[430px] h-auto mb-5"
          role="img"
          aria-label="The Last Echo"
        >
          <defs>
            <linearGradient id="echoLineGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#5eead4" stopOpacity="0.95" />
              <stop offset="55%" stopColor="#e09f3e" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#e09f3e" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* Subtle architectural resonance crest */}
          <g stroke="#5eead4" strokeWidth="1.25" fill="none" opacity="0.8">
            <circle cx="18" cy="24" r="11" />
            <circle cx="18" cy="24" r="5" stroke="#e09f3e" />
            <line x1="18" y1="7" x2="18" y2="41" opacity="0.5" />
            <line x1="1" y1="24" x2="35" y2="24" opacity="0.5" />
          </g>
          <text
            x="44"
            y="30"
            fill="#9fb1c4"
            fontSize="13"
            letterSpacing="6.5"
            fontFamily="Plus Jakarta Sans, sans-serif"
            fontWeight="600"
          >
            THE
          </text>
          <text
            x="2"
            y="84"
            fill="#eef4f9"
            fontSize="54"
            letterSpacing="4"
            fontFamily="Cinzel, Georgia, serif"
            fontWeight="600"
          >
            LAST ECHO
          </text>
          <rect x="2" y="99" width="380" height="1.5" fill="url(#echoLineGrad)" />
        </svg>

        <p className="text-[15px] leading-relaxed text-[#b9c6d4] max-w-md mb-8">
          Every place remembers. Every action leaves an echo. Awaken inside Sector 07, master Echo Projection, restore the Old Relay Safehouse, and uncover Eve’s unwritten future.
        </p>

        {/* Primary CTA Stack (<= 3 actions) */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onNewGame();
            }}
            className="px-7 py-3.5 text-sm font-semibold tracking-wider uppercase text-[#0a0d11] bg-[#e09f3e] hover:bg-[#ebb157] active:bg-[#cd8d2f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            New Game
          </button>

          {hasSave && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onContinue();
              }}
              className="px-6 py-3.5 text-sm font-medium tracking-wider uppercase text-[#eef4f9] bg-[#161d26] hover:bg-[#1f2936] border border-white/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Continue
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            className="px-5 py-3.5 text-sm font-medium tracking-wider uppercase text-[#b9c6d4] hover:text-white border border-white/10 hover:border-white/25 bg-[#0e1319]/80 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Settings
          </button>
        </div>

        <div className="mt-4">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSaveSlots();
            }}
            className="text-xs uppercase tracking-[0.18em] text-[#5eead4] hover:text-[#99f6e4] transition-colors cursor-pointer"
          >
            Save Slots & JSON Backups →
          </button>
        </div>
      </div>

      {/* Bottom single-line flat control hint */}
      <div className="text-xs text-[#8d9fae] tracking-wide flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>WASD Move</span>
        <span aria-hidden="true">·</span>
        <span>Mouse / Arrows Look</span>
        <span aria-hidden="true">·</span>
        <span>V Camera (1st / 3rd)</span>
        <span aria-hidden="true">·</span>
        <span>Q / 1–5 Echo Modes</span>
        <span aria-hidden="true">·</span>
        <span>E Interact</span>
        <span aria-hidden="true">·</span>
        <span>U Minimal HUD</span>
        <span aria-hidden="true">·</span>
        <span>Esc Pause</span>
      </div>
    </div>
  );
};
