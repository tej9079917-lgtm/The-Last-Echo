import React, { useRef, useState } from 'react';
import type { TouchLayoutPreset } from '../game/types';

interface TouchControlsProps {
  hasEchoDevice: boolean;
  buttonScale: number;
  layout: TouchLayoutPreset;
  haptics: boolean;
  onMove: (dx: number, dy: number) => void;
  onLookDelta: (deltaYaw: number, deltaPitch: number) => void;
  onAttack: () => void;
  onParry: () => void;
  onJump: () => void;
  onInteract: () => void;
  onToggleEcho: () => void;
  onToggleCrouch: () => void;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  hasEchoDevice,
  buttonScale,
  layout,
  haptics,
  onMove,
  onLookDelta,
  onAttack,
  onParry,
  onJump,
  onInteract,
  onToggleEcho,
  onToggleCrouch,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const lastLookRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [lookActive, setLookActive] = useState(false);

  const clampedScale = Math.max(0.8, Math.min(1.35, buttonScale || 1));
  const isLeftHanded = layout === 'left_handed';
  const isCompact = layout === 'compact';

  const pulseHaptic = (ms = 12) => {
    if (!haptics) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
      }
    } catch {
      // Ignore unsupported vibration APIs
    }
  };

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

  const btnPx = Math.round((isCompact ? 42 : 48) * clampedScale);
  const stickPx = Math.round((isCompact ? 98 : 112) * clampedScale);
  const knobPx = Math.round(stickPx * 0.38);

  const joystickBlock = (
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
      className="pointer-events-auto relative rounded-full bg-[#0c1016]/78 border border-white/22 touch-none shrink-0"
      style={{ width: `${stickPx}px`, height: `${stickPx}px` }}
    >
      <div
        className="absolute left-1/2 top-1/2 rounded-full bg-[#e09f3e]/85 border border-white/35"
        style={{
          width: `${knobPx}px`,
          height: `${knobPx}px`,
          marginLeft: `${-knobPx / 2}px`,
          marginTop: `${-knobPx / 2}px`,
          transform: `translate(${knob.x}px, ${knob.y}px)`,
        }}
      />
    </div>
  );

  const actionCluster = (
    <div
      className={`pointer-events-auto grid grid-cols-3 ${isCompact ? 'gap-1.5' : 'gap-2'} items-center`}
      aria-label="Touch Action Controls"
    >
      <button
        type="button"
        onClick={() => {
          pulseHaptic(14);
          onInteract();
        }}
        style={{ width: `${btnPx}px`, height: `${btnPx}px` }}
        className="rounded-full bg-[#e09f3e] text-[#0b0e12] text-[11px] font-bold uppercase cursor-pointer"
      >
        Use
      </button>
      <button
        type="button"
        onClick={() => {
          pulseHaptic(16);
          onAttack();
        }}
        style={{ width: `${btnPx}px`, height: `${btnPx}px` }}
        className="rounded-full bg-[#1a222d]/92 border border-[#e09f3e]/60 text-white text-[11px] font-semibold uppercase cursor-pointer"
      >
        Hit
      </button>
      <button
        type="button"
        onClick={() => {
          pulseHaptic(14);
          onParry();
        }}
        style={{ width: `${btnPx}px`, height: `${btnPx}px` }}
        className="rounded-full bg-[#122630]/92 border border-[#5eead4]/55 text-[#5eead4] text-[10px] font-semibold uppercase cursor-pointer"
      >
        Parry
      </button>
      <button
        type="button"
        onClick={() => {
          pulseHaptic(10);
          onJump();
        }}
        style={{ width: `${btnPx}px`, height: `${btnPx}px` }}
        className="rounded-full bg-[#1a222d]/90 border border-white/22 text-[#dde6ef] text-[10px] font-semibold uppercase cursor-pointer"
      >
        Jump
      </button>
      <button
        type="button"
        onClick={() => {
          pulseHaptic(10);
          onToggleCrouch();
        }}
        style={{ width: `${btnPx}px`, height: `${btnPx}px` }}
        className="rounded-full bg-[#1a222d]/90 border border-white/20 text-[#c5d2df] text-[10px] font-semibold uppercase cursor-pointer"
      >
        Sneak
      </button>
      {hasEchoDevice ? (
        <button
          type="button"
          onClick={() => {
            pulseHaptic(16);
            onToggleEcho();
          }}
          style={{ width: `${btnPx}px`, height: `${btnPx}px` }}
          className="rounded-full bg-[#12303c]/92 border border-[#5eead4]/60 text-[#5eead4] text-[10px] font-bold uppercase cursor-pointer"
        >
          Echo
        </button>
      ) : (
        <div style={{ width: `${btnPx}px`, height: `${btnPx}px` }} aria-hidden="true" />
      )}
    </div>
  );

  return (
    <>
      {/* Dedicated Touch Camera Look Pad — positioned away from top utility buttons and bottom HUD */}
      <div
        aria-label="Touch Camera Look Pad"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          lastLookRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          setLookActive(true);
        }}
        onPointerMove={(e) => {
          const prev = lastLookRef.current;
          if (!prev || prev.id !== e.pointerId) return;
          const dx = e.clientX - prev.x;
          const dy = e.clientY - prev.y;
          lastLookRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          onLookDelta(dx * 0.0052, dy * 0.0042);
        }}
        onPointerUp={(e) => {
          if (lastLookRef.current?.id === e.pointerId) {
            lastLookRef.current = null;
            setLookActive(false);
          }
        }}
        onPointerCancel={() => {
          lastLookRef.current = null;
          setLookActive(false);
        }}
        className={`fixed top-36 bottom-64 z-15 w-[42vw] max-w-[260px] touch-none select-none flex items-end justify-end p-2 border transition-colors ${
          isLeftHanded ? 'left-3' : 'right-3'
        } ${
          lookActive
            ? 'border-[#5eead4]/35 bg-[#0b1016]/20'
            : 'border-white/8 bg-[#0b1016]/8'
        }`}
      >
        <span className="text-[10px] uppercase tracking-[0.14em] text-[#9fb1c4]/65 pointer-events-none">
          Drag Look
        </span>
      </div>

      {/* Bottom Joystick & Action Cluster */}
      <div
        data-testid="touch-controls"
        className={`fixed inset-x-0 ${
          isCompact ? 'bottom-3 px-3' : 'bottom-4 px-4'
        } z-20 flex items-end justify-between pointer-events-none`}
      >
        {isLeftHanded ? (
          <>
            {actionCluster}
            {joystickBlock}
          </>
        ) : (
          <>
            {joystickBlock}
            {actionCluster}
          </>
        )}
      </div>
    </>
  );
};
