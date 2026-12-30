import React, { useEffect, useRef, useState } from 'react';
import {
  WEATHER_LABELS,
  WEAPON_DEFS,
  WEAPON_ORDER,
  computeWeaponMaxDurability,
  formatKeyCode,
} from '../game/rules';
import type { EchoMode, HudSnapshot, KeyBindings, WeaponId } from '../game/types';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  keyBindings: KeyBindings;
  showWindowsActionBar: boolean;
  minimalHud: boolean;
  touchControlsActive: boolean;
  onToggleMinimalHud: () => void;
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
  onEnterPhotoMode: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onTriggerInteract: () => void;
  onToggleLockOn?: () => void;
  onCycleQuality?: () => void;
}

const ECHO_MODES: Array<{ mode: EchoMode; keyNum: string; label: string; color: string }> = [
  { mode: 'trace', keyNum: '1', label: 'Trace', color: '#5eead4' },
  { mode: 'memory', keyNum: '2', label: 'Memory', color: '#38bdf8' },
  { mode: 'resonance', keyNum: '3', label: 'Resonance', color: '#34d399' },
  { mode: 'fracture', keyNum: '4', label: 'Fracture', color: '#f59e0b' },
  { mode: 'projection', keyNum: '5', label: 'Project', color: '#2dd4bf' },
];

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  keyBindings,
  showWindowsActionBar,
  minimalHud,
  touchControlsActive,
  onToggleMinimalHud,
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
  onEnterPhotoMode,
  onToggleMute,
  onPause,
  onTriggerInteract,
  onToggleLockOn,
  onCycleQuality,
}) => {
  const ghostHealthRef = useRef(hud.survival.health);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const [actionBarExpanded, setActionBarExpanded] = useState(false);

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

    // Old Relay Safehouse footprint (West Plaza)
    const [shx1, shz1] = toMap(-19.5, -68.5);
    const [shx2, shz2] = toMap(-11.5, -58.5);
    ctx.fillStyle = hud.worldFlags.safehouseRepaired
      ? 'rgba(224, 159, 62, 0.26)'
      : 'rgba(148, 163, 184, 0.14)';
    ctx.fillRect(shx1, shz1, shx2 - shx1, shz2 - shz1);
    ctx.strokeStyle = hud.worldFlags.safehouseRepaired
      ? 'rgba(224, 159, 62, 0.85)'
      : 'rgba(148, 163, 184, 0.5)';
    ctx.strokeRect(shx1, shz1, shx2 - shx1, shz2 - shz1);

    // East Plaza Underground Maintenance Tunnel footprint
    const [tx1, tz1] = toMap(13.5, -73);
    const [tx2, tz2] = toMap(24.5, -54);
    ctx.fillStyle = hud.worldFlags.tunnelGateOpened
      ? 'rgba(45, 212, 191, 0.18)'
      : 'rgba(167, 139, 250, 0.12)';
    ctx.fillRect(tx1, tz1, tx2 - tx1, tz2 - tz1);
    ctx.strokeStyle = hud.worldFlags.tunnelGateOpened
      ? 'rgba(45, 212, 191, 0.65)'
      : 'rgba(167, 139, 250, 0.45)';
    ctx.strokeRect(tx1, tz1, tx2 - tx1, tz2 - tz1);

    // East Courtyard Shelter House (Safe Point refuge)
    const [ehx1, ehz1] = toMap(12.2, -44.2);
    const [ehx2, ehz2] = toMap(19.2, -36.2);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.fillRect(ehx1, ehz1, ehx2 - ehx1, ehz2 - ehz1);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
    ctx.strokeRect(ehx1, ehz1, ehx2 - ehx1, ehz2 - ehz1);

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
        ctx.fillStyle =
          ent.behavior === 'aggressive' || ent.alerted
            ? '#ef4444'
            : ent.behavior === 'investigate'
              ? '#f59e0b'
              : '#5eead4';
        ctx.beginPath();
        ctx.arc(clampedX, clampedY, ent.behavior === 'aggressive' ? 3.8 : 2.9, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.kind === 'sound') {
        const ringR = Math.min(24, Math.max(5, (ent.soundRadius ?? 12) * scale * 0.45));
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.58)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(clampedX, clampedY, ringR, 0, Math.PI * 2);
        ctx.stroke();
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
  }, [
    hud.playerPos,
    hud.minimapEntities,
    hud.worldFlags.vaultUnlocked,
    hud.worldFlags.memoryChoice,
    hud.worldFlags.safehouseRepaired,
    hud.worldFlags.tunnelGateOpened,
    hud.region,
    minimalHud,
  ]);

  const isEchoActive = hud.echoMode !== 'off';
  const activeWeapon = WEAPON_DEFS[hud.weaponId];
  const activeDurMax = computeWeaponMaxDurability(
    hud.weaponId,
    hud.weaponStatUpgrades[hud.weaponId]?.durability ?? 0,
  );
  const activeDurCur = hud.weaponDurability[hud.weaponId] ?? activeDurMax;
  const activeDurPct = Math.max(0, Math.min(100, (activeDurCur / Math.max(1, activeDurMax)) * 100));
  const healthPct = Math.max(0, Math.min(100, (hud.survival.health / hud.survival.maxHealth) * 100));
  const ghostPct = Math.max(healthPct, Math.min(100, (ghostHealthRef.current / hud.survival.maxHealth) * 100));
  const staminaPct = Math.max(0, Math.min(100, (hud.survival.stamina / hud.survival.maxStamina) * 100));
  const echoPct = Math.max(0, Math.min(100, (hud.survival.echoEnergy / hud.survival.maxEchoEnergy) * 100));
  const projectionPct =
    hud.projectionMaxTimer > 0
      ? Math.max(0, Math.min(100, (hud.projectionTimer / hud.projectionMaxTimer) * 100))
      : 0;
  const medkitCount = hud.inventory.medkit ?? 0;
  const decoyCount = hud.inventory.noise_distraction ?? 0;

  const regionLabel =
    hud.region === 'facility'
      ? 'Sector 07 · Research Facility'
      : hud.region === 'safehouse'
        ? 'Old Relay Safehouse · Sanctuary'
        : hud.region === 'underground_tunnel'
          ? 'East Plaza · Maintenance Tunnel'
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

      {/* TOP-CENTER: Dynamic World Event Banner */}
      {hud.worldEventBanner && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 ${
            boss ? 'top-28' : 'top-4'
          } max-w-md w-[88vw] sm:w-auto px-4 py-1.5 bg-[#0a1017]/90 border border-[#5eead4]/40 text-center`}
        >
          <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#5eead4]">
            {hud.worldEventBanner}
          </span>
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

      {/* TOP-LEFT CLUSTER: Region, Weather, Objective & Companion Marcus */}
      <div className="fixed top-12 left-3 right-3 sm:right-auto sm:top-5 sm:left-6 max-w-sm bg-[#0a0e13]/78 border border-white/10 px-2.5 py-2 sm:bg-transparent sm:border-0 sm:p-0">
        {!minimalHud && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-[11px] font-semibold tracking-[0.14em] sm:tracking-[0.16em] uppercase text-[#9fb1c4] hud-text-shadow">
            <span>{regionLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{hud.cameraMode === 'third' ? '3rd Person' : '1st Person'}</span>
            {(hud.region === 'forgotten_city' || hud.region === 'safehouse') && (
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
        )}
        <div className="mt-0.5 sm:mt-1 text-xs sm:text-sm md:text-[15px] font-semibold text-[#eef4f9] hud-text-shadow leading-snug">
          {hud.objectiveText}
        </div>
        {!minimalHud && (
          <div className="mt-0.5 text-[11px] sm:text-xs text-[#b5c4d3] hud-text-shadow leading-snug">
            {hud.objectiveHint}
          </div>
        )}
        {hud.companionStatus && hud.companionStatus.active && (
          <div className="mt-1.5 inline-flex items-center gap-2 px-2.5 py-1 text-[11px] font-semibold bg-[#0e151d]/90 border border-[#e09f3e]/45 text-[#eef4f9]">
            <span className="text-[#e09f3e] uppercase tracking-wider">{hud.companionStatus.name}</span>
            <span className="text-[#9fb1c4]" aria-hidden="true">·</span>
            <span className="text-[#5eead4]">{hud.companionStatus.stateLabel}</span>
          </div>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {hud.stealthStatus === 'safe_zone' && (
            <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-[#261c0f]/92 border border-[#f59e0b]/65 text-[#fcd34d]">
              Safe Point · {hud.activeSafePointName ?? 'Sanctuary'}
            </span>
          )}
          {hud.stealthStatus === 'hidden_cover' && (
            <span className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-[#0c242b]/92 border border-[#5eead4]/60 text-[#5eead4]">
              Hidden in Cover
            </span>
          )}
          {hud.nearestThreat && (
            <span
              className={`px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider border ${
                hud.nearestThreat.behavior === 'aggressive'
                  ? 'bg-[#3b1214]/92 border-[#ef4444]/65 text-[#fecaca]'
                  : hud.nearestThreat.behavior === 'investigate'
                    ? 'bg-[#2a1d0b]/92 border-[#f59e0b]/65 text-[#fde68a]'
                    : 'bg-[#0e1c22]/92 border-[#5eead4]/45 text-[#99f6e4]'
              }`}
            >
              {hud.nearestThreat.name} · {hud.nearestThreat.behavior} ({hud.nearestThreat.distance}m)
              {hud.nearestThreat.suspicion !== undefined && hud.nearestThreat.suspicion > 0
                ? ` · ${hud.nearestThreat.suspicion}%`
                : ''}
              {hud.nearestThreat.behavior !== 'patrol' && hud.nearestThreat.triggerReason
                ? ` · ${hud.nearestThreat.triggerReason}`
                : ''}
            </span>
          )}
        </div>
        {hud.activeEnemyWarning && (
          <div className="mt-1.5 inline-block px-2.5 py-1 text-xs font-semibold text-[#fef2f2] bg-[#7f1d1d]/90 border border-[#ef4444]/60">
            {hud.activeEnemyWarning}
          </div>
        )}
      </div>

      {/* TOP-RIGHT CLUSTER: Utility Buttons + Live Minimap */}
      <div className="fixed top-2.5 right-3 sm:top-5 sm:right-6 flex flex-col items-end gap-2.5">
        <div className="flex items-center gap-1 sm:gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label={minimalHud ? 'Show Full HUD (U)' : 'Toggle Minimal Immersive HUD (U)'}
            title={minimalHud ? 'Show Full HUD [U]' : 'Minimal HUD [U]'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMinimalHud();
            }}
            className={`h-8 sm:h-9 px-2 sm:px-2.5 flex items-center gap-1 text-[11px] sm:text-xs font-semibold border cursor-pointer whitespace-nowrap ${
              minimalHud
                ? 'text-[#0a0d11] bg-[#5eead4] border-[#5eead4]'
                : 'text-[#b5c4d3] bg-[#0e1319]/85 hover:bg-[#1a222d] border-white/12'
            }`}
          >
            <span>HUD</span>
            <span className="hidden sm:inline font-mono-num text-[10px] opacity-80">[U]</span>
          </button>

          {!minimalHud && (
            <>
              <button
                type="button"
                tabIndex={-1}
                aria-label={`Help and Story Journal (${formatKeyCode(keyBindings.journal)})`}
                title={`Help & Story Journal [${formatKeyCode(keyBindings.journal)}]`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenJournal();
                }}
                className="h-8 sm:h-9 px-2 sm:px-2.5 flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-[#5eead4] bg-[#0e1319]/88 hover:bg-[#1a222d] border border-[#5eead4]/35 cursor-pointer whitespace-nowrap"
              >
                <span>Help</span>
                <span className="hidden sm:inline font-mono-num text-[10px] opacity-80">[{formatKeyCode(keyBindings.journal)}]</span>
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
                className="h-8 sm:h-9 px-2 sm:px-2.5 flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-[#dde6ef] bg-[#0e1319]/85 hover:bg-[#1a222d] border border-white/12 cursor-pointer whitespace-nowrap"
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
                aria-label="Open Cinematic Photo Mode (O)"
                title="Cinematic Photo Mode [O]"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onEnterPhotoMode();
                }}
                className="h-8 sm:h-9 px-2 sm:px-2.5 flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-[#e09f3e] bg-[#0e1319]/88 hover:bg-[#1a222d] border border-[#e09f3e]/35 cursor-pointer whitespace-nowrap"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M4 7h4l2-2h4l2 2h4v12H4V7Z" />
                  <circle cx="12" cy="13" r="3.5" />
                </svg>
                <span>Photo</span>
                <span className="hidden md:inline font-mono-num text-[10px] opacity-80">[O]</span>
              </button>

              {onCycleQuality && (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Cycle Graphics Preset"
                  title="Cycle Graphics Quality (Low / Med / High)"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCycleQuality();
                  }}
                  className="hidden sm:flex h-8 sm:h-9 px-2 sm:px-2.5 items-center gap-1 text-[11px] font-semibold text-[#c8d5e2] bg-[#0e1319]/85 hover:bg-[#1a222d] border border-white/12 cursor-pointer whitespace-nowrap"
                >
                  <span className="text-[#8fa3b7]">GFX</span>
                  <span className="font-mono-num text-[#5eead4]">
                    {hud.qualityPreset === 'low' ? 'Low' : hud.qualityPreset === 'medium' ? 'Med' : 'High'}
                  </span>
                </button>
              )}

              <button
                type="button"
                tabIndex={-1}
                aria-label={`Open Inventory, Crafting and Weapon Workbench (${formatKeyCode(keyBindings.inventory)})`}
                title={`Inventory & Workbench [${formatKeyCode(keyBindings.inventory)}]`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenInventory();
                }}
                className="h-8 sm:h-9 px-2 sm:px-2.5 flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-[#dde6ef] bg-[#0e1319]/85 hover:bg-[#1a222d] border border-white/12 cursor-pointer whitespace-nowrap"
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
                className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center text-[#dde6ef] bg-[#0e1319]/85 hover:bg-[#1a222d] border border-white/12 cursor-pointer"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  {muted ? <line x1="22" y1="9" x2="16" y2="15" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7" />}
                </svg>
              </button>
            </>
          )}

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Game (Esc)"
            title="Pause [Esc]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center text-[#dde6ef] bg-[#0e1319]/85 hover:bg-[#1a222d] border border-white/12 cursor-pointer"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="9" y1="6" x2="9" y2="18" />
              <line x1="15" y1="6" x2="15" y2="18" />
            </svg>
          </button>
        </div>

        {/* Live Radar Minimap */}
        {!minimalHud && (
          <div className="hidden sm:block border border-white/15 bg-[#0a0e13]/90 p-0.5">
            <canvas ref={minimapRef} width={116} height={116} className="block w-[116px] h-[116px]" />
          </div>
        )}
      </div>

      {/* TOP-CENTER: Active Target Lock-On Readout ([Z]) */}
      {hud.lockedTarget && !minimalHud && (
        <div
          className="fixed top-4 left-1/2 -translate-x-1/2 w-56 bg-[#0a0f15]/92 border border-[#5eead4]/55 px-3 py-1.5 pointer-events-none"
          data-testid="lock-on-hud"
        >
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="font-semibold text-[#5eead4] truncate">{hud.lockedTarget.name}</span>
            <span className="font-mono-num text-[#c5d4e2] ml-2">
              {hud.lockedTarget.distance.toFixed(0)}m
            </span>
          </div>
          <div className="h-1.5 bg-[#1b242f]">
            <div
              className="h-full bg-[#e09f3e]"
              style={{
                width: `${Math.max(0, Math.min(100, (hud.lockedTarget.hp / Math.max(1, hud.lockedTarget.maxHp)) * 100))}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* BOTTOM-LEFT CLUSTER (Desktop) / COMPACT UPPER-LEFT STRIP (Mobile Touch Mode) */}
      <div
        className={`fixed ${
          touchControlsActive
            ? 'top-32 left-3 w-44 p-2 md:top-auto md:bottom-5 md:left-6 md:w-64 md:p-3'
            : minimalHud
              ? 'bottom-4 left-4 md:bottom-5 md:left-6 w-48 p-2.5'
              : 'bottom-4 left-4 md:bottom-5 md:left-6 w-64 p-3'
        } bg-[#0c1016]/88 border border-white/12`}
      >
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

        {/* Stealth Acoustic Noise Signature Bar */}
        {!minimalHud && (hud.crouching || (hud.noiseLevel ?? 0) >= 22) && (
          <div className="mb-2" data-testid="stealth-noise-meter">
            <div className="flex justify-between text-[10px] uppercase tracking-wider text-[#8d9fae] mb-1">
              <span>Noise</span>
              <span
                className={`font-mono-num font-semibold ${
                  (hud.noiseLevel ?? 0) >= 70
                    ? 'text-[#ef4444]'
                    : (hud.noiseLevel ?? 0) >= 40
                      ? 'text-[#e09f3e]'
                      : 'text-[#5eead4]'
                }`}
              >
                {hud.noiseLabel ?? 'Silent'}
              </span>
            </div>
            <div className="h-1 bg-[#1c232c]">
              <div
                className="h-full transition-all duration-150"
                style={{
                  width: `${Math.max(2, Math.min(100, hud.noiseLevel ?? 0))}%`,
                  backgroundColor:
                    (hud.noiseLevel ?? 0) >= 70
                      ? '#ef4444'
                      : (hud.noiseLevel ?? 0) >= 40
                        ? '#e09f3e'
                        : '#5eead4',
                }}
              />
            </div>
          </div>
        )}

        {!minimalHud && (
          <div className={touchControlsActive ? 'hidden md:block' : ''}>
            {/* Hunger, Temperature, Combat Points & Pulse Cells */}
            <div className="flex items-center justify-between pt-2 pb-1.5 border-t border-white/10 text-[11px] text-[#9fb1c4]">
              <div className="flex items-center gap-1.5 font-mono-num">
                <span title="Hunger">FED {Math.round(hud.survival.hunger)}%</span>
                <span aria-hidden="true">·</span>
                <span title="Combat Points earned from defeated enemies" className="text-[#5eead4] font-semibold">
                  {hud.combatPoints} CP
                </span>
              </div>
              <span className="font-mono-num text-[#e09f3e] font-semibold">Cells {hud.ammo}</span>
            </div>

            {/* Active Weapon Durability Bar */}
            <div className="pb-2">
              <div className="flex items-center justify-between text-[10px] text-[#8d9fae] mb-1">
                <span className="uppercase tracking-wider">{activeWeapon.shortName} Durability</span>
                <span className="font-mono-num text-[#cbd5e1]">{Math.round(activeDurPct)}%</span>
              </div>
              <div className="h-1 bg-[#1c232c]">
                <div
                  className="h-full"
                  style={{
                    width: `${activeDurPct}%`,
                    backgroundColor: activeDurPct < 25 ? '#ef4444' : '#5eead4',
                  }}
                />
              </div>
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
        )}
      </div>

      {/* BOTTOM-CENTER: Contextual Interact Prompt, Subtitles & Echo Mode Strip */}
      <div
        className={`fixed ${
          touchControlsActive
            ? 'bottom-40 md:bottom-4'
            : minimalHud
              ? 'bottom-32 md:bottom-4'
              : 'bottom-[242px] md:bottom-4'
        } left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-xl w-[92vw] md:w-auto`}
      >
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

        {hud.projectionTimer > 0 && (
          <div className="w-64 bg-[#0b1318]/92 border border-[#2dd4bf]/55 px-3 py-1.5">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#2dd4bf] mb-1">
              <span>Echo Projection Active</span>
              <span className="font-mono-num font-bold">{hud.projectionTimer.toFixed(1)}s</span>
            </div>
            <div className="h-1 bg-[#16252c]">
              <div className="h-full bg-[#2dd4bf]" style={{ width: `${projectionPct}%` }} />
            </div>
          </div>
        )}

        {hud.hasEchoDevice && !minimalHud && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1 p-1 bg-[#0c1016]/90 border border-white/12">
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
                  className={`px-2 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap transition-colors ${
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

      {/* BOTTOM-RIGHT CLUSTER: Collapsible Windows Quick-Action Buttons */}
      {showWindowsActionBar && !minimalHud && (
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

          {!actionBarExpanded ? (
            <div className="flex items-center gap-1 bg-[#0c1016]/88 border border-white/12 p-1">
              {onToggleLockOn && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleLockOn();
                  }}
                  className={`px-2.5 py-1.5 border text-[11px] font-semibold cursor-pointer flex items-center gap-1.5 ${
                    hud.lockedTarget
                      ? 'bg-[#12303c] border-[#5eead4] text-[#5eead4]'
                      : 'bg-[#141c25] hover:bg-[#1e2936] border-white/12 text-[#dde6ef]'
                  }`}
                >
                  <span>Lock</span>
                  <span className="font-mono-num text-[10px] opacity-80">[Z]</span>
                </button>
              )}
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerAttack();
                }}
                className="px-2.5 py-1.5 bg-[#1b2430] hover:bg-[#263242] border border-[#e09f3e]/50 text-[#f3f7fb] text-[11px] font-semibold cursor-pointer flex items-center gap-1.5"
              >
                <span>Attack</span>
                <span className="font-mono-num text-[10px] text-[#e09f3e]">[{formatKeyCode(keyBindings.attack)}]</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTriggerBlockParry();
                }}
                className={`px-2.5 py-1.5 border text-[11px] font-semibold cursor-pointer flex items-center gap-1.5 ${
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
                aria-label="Expand Windows Action Bar"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setActionBarExpanded(true);
                }}
                className="px-2.5 py-1.5 bg-[#111922] hover:bg-[#1d2836] border border-[#5eead4]/35 text-[#5eead4] text-[11px] font-semibold cursor-pointer"
              >
                More +
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-end gap-1">
              <button
                type="button"
                tabIndex={-1}
                aria-label="Collapse Windows Action Bar"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setActionBarExpanded(false);
                }}
                className="px-2.5 py-0.5 bg-[#0c1016]/90 hover:bg-[#1a222d] border border-white/14 text-[10px] font-semibold text-[#9fb1c4] hover:text-white cursor-pointer"
              >
                Compact −
              </button>
              <div className="grid grid-cols-5 gap-1 bg-[#0c1016]/90 border border-white/12 p-1.5">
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
      )}
    </div>
  );
};

