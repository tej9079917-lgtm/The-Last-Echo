import type { EchoMode, QualityPreset, WeatherKind } from '../types';

export interface GraphicsProfile {
  preset: QualityPreset;
  label: string;
  pixelRatioMax: number;
  shadowsEnabled: boolean;
  rimLightIntensity: number;
  exposureBase: number;
  fogDensityScale: number;
}

export interface LockOnCandidate {
  id: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  name: string;
}

export interface LockOnSelection {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  distance: number;
  yawToTarget: number;
}

export interface StealthNoiseInput {
  moving: boolean;
  sprinting: boolean;
  crouching: boolean;
  flashlightOn: boolean;
  echoMode: EchoMode;
  weather: WeatherKind;
  recentActionNoise: number; // 0..100 decaying burst from gunfire/melee/decoy
}

export interface StealthNoiseResult {
  level: number; // 0..100
  label: 'Silent' | 'Low' | 'Moderate' | 'Loud';
}

export function computeGraphicsProfile(
  preset: QualityPreset,
  isSoftwareGl: boolean,
): GraphicsProfile {
  if (isSoftwareGl) {
    return {
      preset,
      label: preset === 'high' ? 'High' : preset === 'medium' ? 'Med' : 'Low',
      pixelRatioMax: 1,
      shadowsEnabled: false,
      rimLightIntensity: preset === 'high' ? 2.8 : preset === 'medium' ? 2.1 : 1.3,
      exposureBase: preset === 'high' ? 1.16 : preset === 'medium' ? 1.12 : 1.06,
      fogDensityScale: preset === 'high' ? 0.92 : preset === 'medium' ? 1.0 : 1.18,
    };
  }

  switch (preset) {
    case 'low':
      return {
        preset: 'low',
        label: 'Low',
        pixelRatioMax: 1,
        shadowsEnabled: false,
        rimLightIntensity: 1.4,
        exposureBase: 1.06,
        fogDensityScale: 1.18,
      };
    case 'medium':
      return {
        preset: 'medium',
        label: 'Med',
        pixelRatioMax: 1.35,
        shadowsEnabled: true,
        rimLightIntensity: 2.2,
        exposureBase: 1.12,
        fogDensityScale: 1.0,
      };
    case 'high':
    default:
      return {
        preset: 'high',
        label: 'High',
        pixelRatioMax: 2,
        shadowsEnabled: true,
        rimLightIntensity: 3.1,
        exposureBase: 1.18,
        fogDensityScale: 0.9,
      };
  }
}

export function nextQualityPreset(current: QualityPreset): QualityPreset {
  if (current === 'low') return 'medium';
  if (current === 'medium') return 'high';
  return 'low';
}

/**
 * Computes yaw matching the game engine's camera forward convention (-sin(yaw), -cos(yaw)).
 */
export function computeLockOnYaw(
  playerX: number,
  playerZ: number,
  targetX: number,
  targetZ: number,
): number {
  const dx = targetX - playerX;
  const dz = targetZ - playerZ;
  return Math.atan2(-dx, -dz);
}

function wrapAngleRad(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Selects the best living enemy in front of the player (scoring alignment + distance).
 */
export function findLockOnTarget(
  playerX: number,
  playerZ: number,
  camYaw: number,
  candidates: LockOnCandidate[],
  maxRange = 22,
  excludeId?: string | null,
): LockOnSelection | null {
  let best: LockOnSelection | null = null;
  let bestScore = Infinity;

  for (const c of candidates) {
    if (c.hp <= 0) continue;
    if (excludeId && c.id === excludeId && candidates.length > 1) continue;

    const dx = c.x - playerX;
    const dz = c.z - playerZ;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.25 || dist > maxRange) continue;

    const yawToTarget = computeLockOnYaw(playerX, playerZ, c.x, c.z);
    const angleDiff = Math.abs(wrapAngleRad(yawToTarget - camYaw));
    // Prefer targets inside the forward 115-degree cone, fall back gracefully if closer
    if (angleDiff > 1.35 && dist > 9) continue;

    const score = dist + angleDiff * 10;
    if (score < bestScore) {
      bestScore = score;
      best = {
        id: c.id,
        name: c.name,
        hp: Math.max(0, Math.round(c.hp)),
        maxHp: c.maxHp,
        distance: dist,
        yawToTarget,
      };
    }
  }

  return best;
}

/**
 * Computes player acoustic stealth signature (0..100) accounting for stance, weather masking, and combat sounds.
 */
export function computeStealthNoiseLevel(input: StealthNoiseInput): StealthNoiseResult {
  let raw = 6; // quiet idle breathing

  if (input.moving) {
    if (input.crouching) {
      raw += 12;
    } else if (input.sprinting) {
      raw += 66;
    } else {
      raw += 34;
    }
  } else if (input.crouching) {
    raw = 2;
  }

  if (input.flashlightOn) raw += 6;
  if (input.echoMode !== 'off') raw += 10;

  // Rain & thunderstorm naturally mask player movement noise
  if (input.weather === 'thunderstorm') raw *= 0.62;
  else if (input.weather === 'echo_rain') raw *= 0.78;
  else if (input.weather === 'overcast_mist') raw *= 0.92;

  const combined = Math.max(0, Math.min(100, Math.round(Math.max(raw, input.recentActionNoise))));

  let label: StealthNoiseResult['label'] = 'Silent';
  if (combined >= 70) label = 'Loud';
  else if (combined >= 40) label = 'Moderate';
  else if (combined >= 16) label = 'Low';

  return { level: combined, label };
}
