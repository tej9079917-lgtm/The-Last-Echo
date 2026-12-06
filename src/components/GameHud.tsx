import React, { useEffect, useRef } from 'react';
import { WEATHER_LABELS, WEAPON_DEFS, WEAPON_ORDER, formatKeyCode } from '../game/rules';
import type { EchoMode, HudSnapshot, KeyBindings, WeaponId } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  keyBindings: KeyBindings;
  showWindowsActionBar: boolean;
  onToggleCamera: () => void;
  onToggleEcho: () => void;
  onSelectEchoMode: (mode: EchoMode) => void;
  onSelectWeapon: (weaponId: WeaponId) => void;
  onCycleWeapon: () => void;
  onTriggerAttack: () => void;
  onTriggerHeavyAttack: () => void;
  onTriggerBlockParry: () => void;
  onTriggerJump: () => void;
  onTriggerDash: () => void;
  onToggleFlashlight: () => void;
  onQuickHeal: () => void;
  onThrowDecoy: () => void;
  onOpenInventory: () => void;
  onOpenJournal: () => void;
  onOpenKeybinds: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onTriggerInteract: () => void;
}

const ECHO_MODES: Array<{ mode: EchoMode; keyNum: string; label: string; color: string }> = [
  { mode: 'trace', keyNum: '1', label: 'Trace', color: '#5eead4' },
  { mode: 'memory', keyNum: '2', label: 'Memory', color: '#38bdf8' },
  { mode: 'resonance', keyNum: '3', label: 'Resonance', color: '#34d399' },
  { mode: 'fracture', keyNum: '4', label: 'Fracture', color: '#f59e0b' },
];

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  keyBindings,
  showWindowsActionBar,
  onToggleCamera,
  onToggleEcho,
  onSelectEchoMode,
  onSelectWeapon,
  onCycleWeapon,
  onTriggerAttack,
  onTriggerHeavyAttack,
  onTriggerBlockParry,
  onTriggerJump,
  onTriggerDash,
  onToggleFlashlight,
  onQuickHeal,
  onThrowDecoy,
  onOpenInventory,
  onOpenJournal,
  onOpenKeybinds,
  onToggleMute,
  onPause,
  onTriggerInteract,
}) => {
  const ghostHealthRef = useRef(hud.survival.health);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  if (hud.survival.health >= ghostHealthRef.current) {
    ghostHealthRef.current = hud.survival.health;
  } else {
    ghostHealthRef.current += (hud.survival.health - ghostHealthRef.current) * 0.22;
  }

  // Project live navigable world geometry onto compact corner minimap
  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(10, 14, 19, 0.88)';
    ctx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const scale = 2.05;
    const px = hud.playerPos.x;
    const pz = hud.playerPos.z;

    const toMap = (wx: number, wz: number): [number, number] => [
      cx + (wx - px) * scale,
      cy + (wz - pz) * scale,
    ];

    // Sector 07 Lab footprint
    const [fx1, fz1] = toMap(-14.4, -19.8);
    const [fx2, fz2] = toMap(14.4, 16.2);
    ctx.strokeStyle = 'rgba(159, 177, 196, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(fx1, fz1, fx2 - fx1, fz2 - fz1);

    // Broadcast Spire footprint
    const [sx1, sz1] = toMap(-4.8, -84);
    const [sx2, sz2] = toMap(4.8, -76);
    ctx.fillStyle = 'rgba(224, 159, 62, 0.25)';
    ctx.fillRect(sx1, sz1, sx2 - sx1, sz2 - sz1);
    ctx.strokeStyle = 'rgba(224, 159, 62, 0.7)';
    ctx.strokeRect(sx1, sz1, sx2 - sx1, sz2 - sz1);

    // Act 2 Echo Core Vault chamber north of Spire
    if (hud.worldFlags.vaultUnlocked || hud.region === 'echo_vault') {
      const [vx1, vz1] = toMap(-11, -114);
      const [vx2, vz2] = toMap(11, -92);
      ctx.fillStyle = 'rgba(94, 234, 212, 0.14)';
      ctx.fillRect(vx1, vz1, vx2 - vx1, vz2 - vz1);
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.55)';
      ctx.strokeRect(vx1, vz1, vx2 - vx1, vz2 - vz1);
    }

    // Reconstructed Skybridge indicator on minimap
    if (hud.worldFlags.memoryChoice === 'bridge_restored') {
      const [bx1, bz1] = toMap(-10.4, -50.6);
      const [bx2, bz2] = toMap(10.4, -46.4);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.fillRect(bx1, bz1, bx2 - bx1, bz2 - bz1);
    }

    // Main highway spine
    const [rx, rz1] = toMap(0, -28);
    const [, rz2] = toMap(0, -75);
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(rx, rz1);
    ctx.lineTo(rx, rz2);
    ctx.stroke();

    for (const ent of hud.minimapEntities) {
      const [ex, ey] = toMap(ent.x, ent.z);
      const clampedX = Math.max(6, Math.min(w - 6, ex));
      const clampedY = Math.max(6, Math.min(h - 6, ey));

      if (ent.kind === 'objective') {
        ctx.fillStyle = '#5eead4';
        ctx.save();
        ctx.translate(clampedX, clampedY);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-3.5, -3.5, 7, 7);
        ctx.restore();
      } else if (ent.kind === 'boss') {
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 1.4;
        ctx.save();
        ctx.translate(clampedX, clampedY);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-4.5, -4.5, 9, 9);
        ctx.strokeRect(-4.5, -4.5, 9, 9);
        ctx.restore();
      } else if (ent.kind === 'npc') {
        ctx.fillStyle = '#e09f3e';
        ctx.beginPath();
        ctx.arc(clampedX, clampedY, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'enemy') {
        ctx.fillStyle = ent.alerted ? '#ef4444' : '#f97316';
        ctx.beginPath();
        ctx.arc(clampedX, clampedY, ent.alerted ? 3.8 : 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-hud.playerPos.yaw);
    ctx.fillStyle = 'rgba(94, 234, 212, 0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-12, -24);
    ctx.lineTo(12, -24);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#eef4f9';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(-3.5, 4);
    ctx.lineTo(3.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [hud.playerPos, hud.minimapEntities, hud.worldFlags.vaultUnlocked, hud.worldFlags.memoryChoice, hud.region]);

  const isEchoActive = hud.echoMode !== 'off';
  const activeWeapon = WEAPON_DEFS[hud.weaponId];
  const healthPct = Math.max(0, Math.min(100, (hud.survival.health / hud.survival.maxHealth) * 100));
  const ghostPct = Math.max(healthPct, Math.min(100, (ghostHealthRef.current / hud.survival.maxHealth) * 100));
  const staminaPct = Math.max(0, Math.min(100, (hud.survival.stamina / hud.survival.maxStamina) * 100));
  const echoPct = Math.max(0, Math.min(100, (hud.survival.echoEnergy / hud.survival.maxEchoEnergy) * 100));
  const medkitCount = hud.inventory.medkit ?? 0;
  const decoyCount = hud.inventory.noise_distraction ?? 0;

  const regionLabel =
    hud.region === 'facility'
      ? 'Sector 07 · Research Facility'
      : hud.region === 'echo_vault'
        ? 'Act 2 · Echo Core Vault'
        : 'Forgotten City · Surface';

  const boss = hud.bossStatus && hud.bossStatus.active ? hud.bossStatus : null;
  const bossHpPct = boss ? Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Subtle Echo Vision spectral edge framing */}
      {isEchoActive && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-200"
          style={{
            boxShadow: 'inset 0 0 84px rgba(56, 189, 248, 0.28)',
            border: '1px solid rgba(94, 234, 212, 0.26)',
          }}
        />
      )}

      {/* Perfect Parry cyan-gold flash vignette */}
      {hud.parryFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 110px rgba(94, 234, 212, ${Math.min(0.65, hud.parryFlash * 0.65)})`,
            border: '2px solid rgba(224, 159, 62, 0.55)',
          }}
        />
      )}

      {/* Damage & low-HP peripheral vignette */}
      {(hud.damageFlash > 0.02 || hud.survival.health <= 30) && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 90px rgba(220, 38, 38, ${Math.min(0.65, hud.damageFlash * 0.55 + (hud.survival.health <= 30 ? 0.25 : 0))})`,
          }}
        />
      )}

      {/* TOP-CENTER: Spire Guardian Mini-Boss Health & Shield Bar */}
      {boss && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 w-[90vw] max-w-md bg-[#0a0e13]/92 border border-[#e09f3e]/60 px-4 py-2.5 shadow-xl">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-display font-semibold uppercase tracking-[0.14em] text-[#eef4f9] truncate">
                {boss.name}
              </span>
              <span className="text-[10px] font-mono-num font-bold uppercase px-1.5 py-0.5 bg-[#e09f3e]/20 text-[#e09f3e] border border-[#e09f3e]/40 shrink-0">
                Phase {boss.phase}
              </span>
            </div>
            <span className="font-mono-num text-xs font-semibold text-[#eef4f9] shrink-0">
              {Math.ceil(boss.hp)} / {boss.maxHp}
            </span>
          </div>
          <div className="h-2.5 bg-[#1a222d] overflow-hidden border border-white/10">
            <div
              className="h-full transition-all duration-150"
              style={{
                width: `${bossHpPct}%`,
                backgroundColor: boss.shielded ? '#e09f3e' : '#ef4444',
              }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold">
            {boss.shielded ? (
              <span className="text-[#fbbf24]">
                Resonance Shield Active — Pulse [3], Parry [{formatKeyCode(keyBindings.blockParry)}], or Heavy [{formatKeyCode(keyBindings.heavyAttack)}]
              </span>
            ) : (
              <span className="text-[#5eead4]">
                Shield Shattered — Strike Now ({boss.shieldTimer.toFixed(1)}s)
              </span>
            )}
          </div>
        </div>
      )}

      {/* Exact Center Reticle (0, 0) */}
      <div
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          {hud.blocking ? (
            <>
              <path d="M5 7L12 3L19 7V13C19 17 15.8 20 12 21C8.2 20 5 17 5 13V7Z" stroke="#5eead4" strokeWidth="1.5" opacity="0.92" />
              <circle cx="12" cy="12" r="1.5" fill="#e09f3e" />
            </>
          ) : isEchoActive ? (
            <>
              <circle cx="12" cy="12" r="7" stroke="#5eead4" strokeWidth="1.2" opacity="0.85" />
              <circle cx="12" cy="12" r="1.5" fill="#5eead4" />
            </>
          ) : (
            <>
              <circle
                cx="12"
                cy="12"
                r={hud.interactPrompt ? 4.5 : 2}
                stroke={hud.interactPrompt ? '#e09f3e' : '#e7edf3'}
                strokeWidth="1.4"
                opacity="0.85"
              />
              {activeWeapon.kind === 'ranged' && (
                <>
                  <line x1="12" y1="2.5" x2="12" y2="7" stroke={activeWeapon.accentColor} strokeWidth="1.3" />
                  <line x1="12" y1="17" x2="12" y2="21.5" stroke={activeWeapon.accentColor} strokeWidth="1.3" />
                  <line x1="2.5" y1="12" x2="7" y2="12" stroke={activeWeapon.accentColor} strokeWidth="1.3" />
                  <line x1="17" y1="12" x2="21.5" y2="12" stroke={activeWeapon.accentColor} strokeWidth="1.3" />
                </>
              )}
            </>
          )}
        </svg>
      </div>

      {/* TOP-LEFT CLUSTER: Region, Weather & Objective */}
      <div className="fixed top-4 left-4 md:top-5 md:left-6 max-w-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-semibold tracking-[0.16em] uppercase text-[#9fb1c4] hud-text-shadow">
          <span>{regionLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{hud.cameraMode === 'third' ? '3rd Person' : '1st Person'}</span>
          {hud.region === 'forgotten_city' && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#5eead4]">{WEATHER_LABELS[hud.weather]}</span>
            </>
          )}
          {hud.gamepadConnected && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#e09f3e]">Gamepad</span>
            </>
          )}
        </div>
        <div className="mt-1 text-sm md:text-[15px] font-semibold text-[#eef4f9] hud-text-shadow leading-snug">
          {hud.objectiveText}
        </div>
        <div className="mt-0.5 text-xs text-[#b5c4d3] hud-text-shadow leading-snug">
          {hud.objectiveHint}
        </div>
        {hud.activeEnemyWarning && (
          <div className="mt-2 inline-block px-2.5 py-1 text-xs font-semibold text-[#fef2f2] bg-[#7f1d1d]/90 border border-[#ef4444]/60">
            {hud.activeEnemyWarning}
          </div>
        )}
      </div>

      {/* TOP-RIGHT CLUSTER: Utility Buttons + Live Minimap */}
      <div className="fixed top-4 right-4 md:top-5 md:right-6 flex flex-col items-end gap-2.5">
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Help and Story Journal (${formatKeyCode(keyBindings.journal)})`}
            title={`Help & Story Journal [${formatKeyCode(keyBindings.journal)}]`}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenJournal();
            }}
            className="h-9 px-2.5 flex items-center gap-1.5 text-xs font-semibold text-[#5eead4] bg-[#0e1319]/88 hover:bg-[#1a222d] border border-[#5eead4]/35 cursor-pointer whitespace-nowrap"
          >
            <span>Help</span>
            <span className="font-mono-num text-[10px] opacity-80">[{formatKeyCode(keyBindings.journal)}]</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={`Switch Camera Perspective (${formatKeyCode(keyBindings.cameraSwitch)})`}
            title={`Switch Camera [${formatKeyCode(keyBindings.cameraSwitch)}]`}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCamera();
            }}
            className="h-9 px-2.5 flex items-center gap-1.5 text-xs font-medium text-[#dde6ef] bg-[#0e1319]/85 hover:bg-[#1a222d] border border-white/12 cursor-pointer whitespace-nowrap"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
              <circle cx="12" cy="12" r="2.5" />
            </svg>
            <span className="font-mono-num">{hud.cameraMode === 'third' ? '3P' : '1P'}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={`Open Inventory, Crafting and Weapon Workbench (${formatKeyCode(keyBindings.inventory)})`}
            title={`Inventory & Workbench [${formatKeyCode(keyBindings.inventory)}]`}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenInventory();
            }}
            className="h-9 px-2.5 flex items-center gap-1.5 text-xs font-medium text-[#dde6ef] bg-[#0e1319]/85 hover:bg-[#1a222d] border border-white/12 cursor-pointer whitespace-nowrap"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M5 9h14l-1 11H6L5 9Z" />
              <path d="M9 9V6a3 3 0 0 1 6 0v3" />
            </svg>
            <span>Bag</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
            title={muted ? 'Unmute [M]' : 'Mute [M]'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 flex items-center justify-center text-[#dde6ef] bg-[#0e1319]/85 hover:bg-[#1a222d] border border-white/12 cursor-pointer"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              {muted ? <line x1="22" y1="9" x2="16" y2="15" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7" />}
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game (Esc)"
            title="Pause [Esc]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-9 h-9 flex items-center justify-center text-[#dde6ef] bg-[#0e1319]/85 hover:bg-[#1a222d] border border-white/12 cursor-pointer"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="9" y1="6" x2="9" y2="18" />
              <line x1="15" y1="6" x2="15" y2="18" />
            </svg>
          </button>
        </div>

        {/* Live Radar Minimap */}
        <div className="hidden sm:block border border-white/15 bg-[#0a0e13]/90 p-0.5">
          <canvas ref={minimapRef} width={116} height={116} className="block w-[116px] h-[116px]" />
        </div>
      </div>

      {/* BOTTOM-LEFT CLUSTER: Survival Indicators & 4-Weapon Arsenal Strip */}
      <div className="fixed bottom-4 left-4 md:bottom-5 md:left-6 w-64 bg-[#0c1016]/88 border border-white/12 p-3">
        {/* Health Bar with Ghost Drain */}
        <div className="flex items-baseline justify-between text-[11px] mb-1">
          <span className="uppercase tracking-wider text-[#9fb1c4] font-semibold">Health</span>
          <span className="font-mono-num text-sm font-semibold text-[#eef4f9]">
            {Math.round(hud.survival.health)}
          </span>
        </div>
        <div className="relative h-2 bg-[#1c232c] overflow-hidden mb-2.5">
          <div
            className="absolute inset-y-0 left-0 bg-[#ef4444]/60 transition-all duration-300"
            style={{ width: `${ghostPct}%` }}
          />
          <div className="absolute inset-y-0 left-0 bg-[#e09f3e]" style={{ width: `${healthPct}%` }} />
        </div>

        {/* Stamina & Echo Energy */}
        <div className="grid grid-cols-2 gap-2.5 mb-2">
          <div>
            <div className="flex justify-between text-[10px] uppercase tracking-wider text-[#8d9fae] mb-1">
              <span>Stamina</span>
              <span className="font-mono-num text-[#d4dfe9]">{Math.round(hud.survival.stamina)}</span>
            </div>
            <div className="h-1.5 bg-[#1c232c]">
              <div className="h-full bg-[#cbd5e1]" style={{ width: `${staminaPct}%` }} />
            </div>
          </div>
          <div>
            <div className="flex justify-between text-[10px] uppercase tracking-wider text-[#8d9fae] mb-1">
              <span>Echo</span>
              <span className="font-mono-num text-[#5eead4]">{Math.round(hud.survival.echoEnergy)}</span>
            </div>
            <div className="h-1.5 bg-[#1c232c]">
              <div className="h-full bg-[#38bdf8]" style={{ width: `${echoPct}%` }} />
            </div>
          </div>
        </div>

        {/* Hunger, Temperature & Pulse Cell Count */}
        <div className="flex items-center justify-between pt-2 pb-2 border-t border-white/10 text-[11px] text-[#9fb1c4]">
          <div className="flex items-center gap-2 font-mono-num">
            <span title="Hunger">FED {Math.round(hud.survival.hunger)}%</span>
            <span aria-hidden="true">·</span>
            <span title="Body Temperature">{hud.survival.temperature.toFixed(1)}°</span>
          </div>
          <span className="font-mono-num text-[#e09f3e] font-semibold">Cells {hud.ammo}</span>
        </div>

        {/* 4-Weapon Arsenal Selector with Upgrade Tiers */}
        <div className="grid grid-cols-2 gap-1 pt-2 border-t border-white/10 pointer-events-auto">
          {WEAPON_ORDER.map((wid) => {
            const def = WEAPON_DEFS[wid];
            const unlocked = hud.unlockedWeapons.includes(wid);
            const equipped = hud.weaponId === wid;
            const tier = hud.weaponUpgrades[wid] ?? 0;
            return (
              <button
                key={wid}
                type="button"
                tabIndex={-1}
                disabled={!unlocked}
                title={
                  unlocked
                    ? `${def.name}${tier > 0 ? ` +${tier}` : ''} — ${def.role}`
                    : 'Locked — Explore Sector 07 or Forgotten City to unlock'
                }
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectWeapon(wid);
                }}
                className={`px-2 py-1 text-[11px] font-medium text-left border transition-colors whitespace-nowrap flex items-center justify-between gap-1 ${
                  equipped
                    ? 'bg-[#1a2430] text-[#f4f8fc] border-[#e09f3e]'
                    : unlocked
                      ? 'bg-[#111720] text-[#9fb1c4] border-white/10 hover:text-white hover:border-white/25 cursor-pointer'
                      : 'bg-[#0c1016] text-[#4b5a69] border-white/5 cursor-not-allowed'
                }`}
              >
                <span className="truncate">
                  <span
                    className="inline-block w-1.5 h-1.5 mr-1.5 align-middle"
                    style={{ backgroundColor: unlocked ? def.accentColor : '#334155' }}
                  />
                  {def.shortName}
                </span>
                {unlocked && tier > 0 && (
                  <span className="font-mono-num text-[10px] font-bold text-[#5eead4] shrink-0">+{tier}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* BOTTOM-CENTER: Contextual Interact Prompt, Subtitles & Echo Mode Strip */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2.5 max-w-xl w-[92vw] md:w-auto">
        {hud.interactPrompt && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onTriggerInteract();
            }}
            className="pointer-events-auto flex items-center gap-3 px-4 py-2 bg-[#0e1319]/92 border border-[#e09f3e]/65 hover:border-[#e09f3e] text-left cursor-pointer"
          >
            <span className="font-mono-num text-xs font-bold px-2 py-0.5 bg-[#e09f3e] text-[#0b0e12]">
              {formatKeyCode(keyBindings.interact)}
            </span>
            <div>
              <div className="text-xs font-semibold text-[#f1f6fa]">{hud.interactPrompt.label}</div>
              {hud.interactPrompt.sublabel && (
                <div className="text-[11px] text-[#9fb1c4]">{hud.interactPrompt.sublabel}</div>
              )}
            </div>
          </button>
        )}

        {hud.subtitle && (
          <div className="px-4 py-2.5 bg-[#0a0d12]/90 border border-white/10 text-center max-w-lg">
            <div
              className="text-[11px] font-semibold uppercase tracking-[0.16em] mb-0.5"
              style={{
                color:
                  hud.subtitle.accent === 'echo'
                    ? '#5eead4'
                    : hud.subtitle.accent === 'architect'
                      ? '#f59e0b'
                      : hud.subtitle.accent === 'npc'
                        ? '#e09f3e'
                        : '#9fb1c4',
              }}
            >
              {hud.subtitle.speaker}
            </div>
            <div className="text-xs md:text-[13px] text-[#eef4f9] leading-relaxed">{hud.subtitle.text}</div>
          </div>
        )}

        {hud.hasEchoDevice && (
          <div className="pointer-events-auto flex items-center gap-1 p-1 bg-[#0c1016]/90 border border-white/12">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleEcho();
              }}
              className={`px-2.5 py-1.5 text-xs font-semibold tracking-wide cursor-pointer whitespace-nowrap transition-colors ${
                isEchoActive ? 'bg-[#12303c] text-[#5eead4]' : 'text-[#9fb1c4] hover:text-white'
              }`}
            >
              Echo [{formatKeyCode(keyBindings.echoToggle)}]
            </button>
            <div className="w-px h-4 bg-white/10" aria-hidden="true" />
            {ECHO_MODES.map((m) => {
              const active = hud.echoMode === m.mode;
              return (
                <button
                  key={m.mode}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectEchoMode(m.mode);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
                    active ? 'bg-white/12 text-white' : 'text-[#8d9fae] hover:text-[#dde6ef]'
                  }`}
                  style={active ? { color: m.color } : undefined}
                >
                  <span className="font-mono-num opacity-70 mr-1">{m.keyNum}</span>
                  {m.label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* BOTTOM-RIGHT CLUSTER: Windows Custom Quick-Action Buttons */}
      {showWindowsActionBar && (
        <div className="hidden md:flex fixed bottom-5 right-6 flex-col items-end gap-1.5 pointer-events-auto">
          <div className="flex items-center gap-3">
            {hud.blocking && (
              <span className="text-[11px] text-[#e09f3e] font-semibold hud-text-shadow">
                Guard / Parry Active [{formatKeyCode(keyBindings.blockParry)}]
              </span>
            )}
            {hud.crouching && (
              <span className="text-[11px] text-[#5eead4] font-semibold hud-text-shadow">
                Stealth Crouch [{formatKeyCode(keyBindings.crouch)}]
              </span>
            )}
          </div>
          <div className="grid grid-cols-5 gap-1 bg-[#0c1016]/88 border border-white/12 p-1.5">
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerAttack();
              }}
              className="px-2 py-1.5 bg-[#1b2430] hover:bg-[#263242] border border-[#e09f3e]/50 text-[#f3f7fb] text-[11px] font-semibold cursor-pointer flex flex-col items-center min-w-[52px]"
            >
              <span>Attack</span>
              <span className="font-mono-num text-[10px] text-[#e09f3e]">[{formatKeyCode(keyBindings.attack)}]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerHeavyAttack();
              }}
              className="px-2 py-1.5 bg-[#201c16] hover:bg-[#2d251b] border border-[#e09f3e]/45 text-[#fde68a] text-[11px] font-semibold cursor-pointer flex flex-col items-center min-w-[52px]"
            >
              <span>Heavy</span>
              <span className="font-mono-num text-[10px] text-[#e09f3e]">[{formatKeyCode(keyBindings.heavyAttack)}]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerBlockParry();
              }}
              className={`px-2 py-1.5 border text-[11px] font-semibold cursor-pointer flex flex-col items-center min-w-[52px] ${
                hud.blocking
                  ? 'bg-[#12303c] border-[#5eead4] text-[#5eead4]'
                  : 'bg-[#141c25] hover:bg-[#1e2936] border-[#5eead4]/40 text-[#d4f5ee]'
              }`}
            >
              <span>Parry</span>
              <span className="font-mono-num text-[10px] text-[#5eead4]">[{formatKeyCode(keyBindings.blockParry)}]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerJump();
              }}
              className="px-2 py-1.5 bg-[#141c25] hover:bg-[#1e2936] border border-white/12 text-[#dde6ef] text-[11px] font-medium cursor-pointer flex flex-col items-center min-w-[52px]"
            >
              <span>Jump</span>
              <span className="font-mono-num text-[10px] text-[#9fb1c4]">[{formatKeyCode(keyBindings.jump)}]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerDash();
              }}
              className={`px-2 py-1.5 border text-[11px] font-medium cursor-pointer flex flex-col items-center min-w-[52px] ${
                hud.dashReady
                  ? 'bg-[#141c25] hover:bg-[#1e2936] border-white/12 text-[#dde6ef]'
                  : 'bg-[#0e1319] border-white/5 text-[#5b6b7a]'
              }`}
            >
              <span>Dash</span>
              <span className="font-mono-num text-[10px] text-[#9fb1c4]">[{formatKeyCode(keyBindings.dash)}]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleWeapon();
              }}
              className="px-2 py-1.5 bg-[#141c25] hover:bg-[#1e2936] border border-white/12 text-[#dde6ef] text-[11px] font-medium cursor-pointer flex flex-col items-center min-w-[52px]"
            >
              <span>Weapon</span>
              <span className="font-mono-num text-[10px] text-[#9fb1c4]">[{formatKeyCode(keyBindings.weaponNext)}]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleFlashlight();
              }}
              className={`px-2 py-1.5 border text-[11px] font-medium cursor-pointer flex flex-col items-center min-w-[52px] ${
                hud.flashlightOn
                  ? 'bg-[#1a2b34] border-[#5eead4]/60 text-[#5eead4]'
                  : 'bg-[#141c25] hover:bg-[#1e2936] border-white/12 text-[#dde6ef]'
              }`}
            >
              <span>Light</span>
              <span className="font-mono-num text-[10px] opacity-80">[{formatKeyCode(keyBindings.flashlight)}]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onQuickHeal();
              }}
              className="px-2 py-1.5 bg-[#141c25] hover:bg-[#1e2936] border border-white/12 text-[#dde6ef] text-[11px] font-medium cursor-pointer flex flex-col items-center min-w-[52px]"
            >
              <span>Heal ({medkitCount})</span>
              <span className="font-mono-num text-[10px] text-[#9fb1c4]">[{formatKeyCode(keyBindings.quickHeal)}]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onThrowDecoy();
              }}
              className="px-2 py-1.5 bg-[#141c25] hover:bg-[#1e2936] border border-white/12 text-[#dde6ef] text-[11px] font-medium cursor-pointer flex flex-col items-center min-w-[52px]"
            >
              <span>Decoy ({decoyCount})</span>
              <span className="font-mono-num text-[10px] text-[#9fb1c4]">[{formatKeyCode(keyBindings.throwDecoy)}]</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenKeybinds();
              }}
              className="px-2 py-1.5 bg-[#111922] hover:bg-[#1d2836] border border-[#5eead4]/35 text-[#5eead4] text-[11px] font-semibold cursor-pointer flex flex-col items-center min-w-[52px]"
            >
              <span>Keys</span>
              <span className="text-[10px] opacity-80">Edit</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

