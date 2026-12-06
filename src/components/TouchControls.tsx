import React, { useRef, useState } from 'react';

interface TouchControlsProps {
  hasEchoDevice: boolean;
  onMove: (dx: number, dy: number) => void;
  onAttack: () => void;
  onInteract: () => void;
  onToggleEcho: () => void;
  onToggleCrouch: () => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  hasEchoDevice,
  onMove,
  onAttack,
  onInteract,
  onToggleEcho,
  onToggleCrouch,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const handleStick = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setKnob({ x: dx, y: dy });
    onMove(dx / maxR, dy / maxR);
  };

  const resetStick = () => {
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  return (
    <div className="fixed inset-x-0 bottom-20 z-20 flex items-end justify-between px-5 pointer-events-none">
      {/* Left Virtual Joystick */}
      <div
        ref={padRef}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          handleStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.buttons > 0) handleStick(e.clientX, e.clientY);
        }}
        onPointerUp={resetStick}
        onPointerCancel={resetStick}
        aria-label="Movement Joystick"
        className="pointer-events-auto relative w-28 h-28 rounded-full bg-[#0c1016]/75 border border-white/20 touch-none"
      >
        <div
          className="absolute left-1/2 top-1/2 w-11 h-11 -ml-5.5 -mt-5.5 rounded-full bg-[#e09f3e]/85 border border-white/30"
          style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
        />
      </div>

      {/* Right Action Cluster */}
      <div className="pointer-events-auto grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={onInteract}
          className="w-12 h-12 rounded-full bg-[#e09f3e] text-[#0b0e12] text-xs font-bold uppercase cursor-pointer"
        >
          Use
        </button>
        <button
          type="button"
          onClick={onAttack}
          className="w-12 h-12 rounded-full bg-[#1a222d]/90 border border-white/25 text-white text-xs font-semibold uppercase cursor-pointer"
        >
          Hit
        </button>
        <button
          type="button"
          onClick={onToggleCrouch}
          className="w-12 h-12 rounded-full bg-[#1a222d]/90 border border-white/20 text-[#c5d2df] text-[11px] font-semibold uppercase cursor-pointer"
        >
          Sneak
        </button>
        {hasEchoDevice && (
          <button
            type="button"
            onClick={onToggleEcho}
            className="w-12 h-12 rounded-full bg-[#12303c]/90 border border-[#5eead4]/55 text-[#5eead4] text-[11px] font-bold uppercase cursor-pointer"
          >
            Echo
          </button>
        )}
      </div>
    </div>
  );
};
