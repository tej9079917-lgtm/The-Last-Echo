import { ENEMY_ARCHETYPES } from '../rules';
import type {
  Aabb2D,
  EchoMode,
  EnemyAiState,
  EnemyBehaviorTier,
  EnemyKind,
  EnvironmentalSoundEvent,
  EnvironmentalSoundKind,
  WeatherKind,
} from '../types';
import { isLineOfSightBlocked } from './MemoryAlterationSystem';

export function mapAiStateToBehavior(state: EnemyAiState): EnemyBehaviorTier {
  if (state === 'patrol' || state === 'ko') return 'patrol';
  if (state === 'investigate' || state === 'search' || state === 'stunned') return 'investigate';
  return 'aggressive';
}

export interface EnemyVisibilityInput {
  enemyX: number;
  enemyZ: number;
  enemyYaw: number; // Facing direction uses (-sin(yaw), -cos(yaw)) in Three.js world space
  playerX: number;
  playerZ: number;
  maxRange: number;
  occluders?: Aabb2D[];
  playerHiddenInCover?: boolean;
  playerFlashlightOn?: boolean;
  playerSprinting?: boolean;
  fovHalfAngleRad?: number;
}

export interface EnemyVisibilityResult {
  visible: boolean;
  inDirectCone: boolean;
  inPeripheralCone: boolean;
  losBlocked: boolean;
  effectiveRange: number;
  distance: number;
  angleDiffRad: number;
}

/**
 * Evaluates directional vision cone (FOV) + 2D AABB wall/cover line-of-sight occlusion.
 * Forward vector matches enemy.yaw = Math.atan2(-dx, -dz) -> forward = (-sin(yaw), -cos(yaw)).
 */
export function evaluateEnemyVisibility(input: EnemyVisibilityInput): EnemyVisibilityResult {
  const dx = input.playerX - input.enemyX;
  const dz = input.playerZ - input.enemyZ;
  const distance = Math.hypot(dx, dz);

  const forwardX = -Math.sin(input.enemyYaw);
  const forwardZ = -Math.cos(input.enemyYaw);

  let angleDiffRad = 0;
  if (distance > 1e-4) {
    const dot = Math.max(-1, Math.min(1, (dx * forwardX + dz * forwardZ) / distance));
    angleDiffRad = Math.acos(dot);
  }

  const directHalfAngle = input.fovHalfAngleRad ?? (68 * Math.PI) / 180;
  const peripheralHalfAngle = Math.min(Math.PI, directHalfAngle + (34 * Math.PI) / 180);

  const inDirectCone = angleDiffRad <= directHalfAngle;
  const inPeripheralCone = !inDirectCone && angleDiffRad <= peripheralHalfAngle;

  const losBlocked =
    input.occluders && input.occluders.length > 0
      ? isLineOfSightBlocked(input.enemyX, input.enemyZ, input.playerX, input.playerZ, input.occluders)
      : false;

  let coneMultiplier = 0.18; // Behind enemy's back: close proximity awareness only
  if (inDirectCone) {
    coneMultiplier = 1.0;
  } else if (inPeripheralCone) {
    coneMultiplier = 0.65;
  } else if (input.playerFlashlightOn || input.playerSprinting) {
    coneMultiplier = 0.34;
  }

  let effectiveRange = input.maxRange * coneMultiplier;
  if (losBlocked || input.playerHiddenInCover) {
    effectiveRange *= input.playerHiddenInCover ? 0.22 : 0.25;
  }

  // Point-blank bump (< 2.1m) alerts enemy regardless of facing angle if unobstructed by solid wall
  const pointBlankAwareness = distance <= 2.1 && !losBlocked;
  const visible = (distance <= effectiveRange && !losBlocked) || pointBlankAwareness;

  return {
    visible,
    inDirectCone,
    inPeripheralCone,
    losBlocked,
    effectiveRange,
    distance,
    angleDiffRad,
  };
}

export interface AudibleSoundEvaluation {
  event: EnvironmentalSoundEvent;
  distance: number;
  score: number;
}

const HEARING_SENSITIVITY: Record<EnemyKind, number> = {
  stalker: 1.35,
  guardian: 1.15,
  watcher: 1.0,
  hollow: 0.9,
};

/**
 * Evaluates environmental sound events by distance attenuation, enemy hearing sensitivity,
 * sound priority/loudness, and weather ambient masking (rain/thunder dampens distant sounds).
 */
export function evaluateBestAudibleSound(params: {
  kind: EnemyKind;
  enemyX: number;
  enemyZ: number;
  soundEvents: EnvironmentalSoundEvent[];
  weather?: WeatherKind;
}): AudibleSoundEvaluation | null {
  if (!params.soundEvents || params.soundEvents.length === 0) return null;

  const hearingScale = HEARING_SENSITIVITY[params.kind] ?? 1.0;
  const weatherMask =
    params.weather === 'thunderstorm' ? 0.72 : params.weather === 'echo_rain' ? 0.82 : 1.0;

  let best: AudibleSoundEvaluation | null = null;
  for (let i = 0; i < params.soundEvents.length; i++) {
    const ev = params.soundEvents[i];
    if (ev.remaining <= 0) continue;

    // Acoustic decoys have extra priority for sound-tracking enemies
    const decoyBoost = ev.kind === 'decoy' && ENEMY_ARCHETYPES[params.kind].respondsToNoise ? 1.45 : 1.0;
    const effectiveRadius = ev.radius * hearingScale * weatherMask * decoyBoost;
    const distance = Math.hypot(ev.x - params.enemyX, ev.z - params.enemyZ);
    if (distance > effectiveRadius) continue;

    const falloff = 1 - distance / Math.max(0.1, effectiveRadius);
    const score = ev.loudness * (0.45 + falloff * 0.85) * decoyBoost;
    if (!best || score > best.score) {
      best = { event: ev, distance, score };
    }
  }
  return best;
}

function mapSoundKindToAlertSource(
  kind: EnvironmentalSoundKind,
): ReactivePerceptionResult['alertSource'] {
  if (kind === 'decoy') return 'decoy';
  if (kind === 'gunshot') return 'gunshot';
  if (kind === 'physics_impact') return 'physics_noise';
  if (kind === 'footstep') return 'footsteps';
  if (kind === 'echo_pulse') return 'echo';
  return 'physics_noise';
}

export interface ReactivePerceptionParams {
  kind: EnemyKind;
  distToPlayer: number;
  playerCrouching: boolean;
  playerSprinting: boolean;
  playerFlashlightOn: boolean;
  playerEchoMode: EchoMode;
  hasNoiseDistraction: boolean;
  distToNoise: number;
  weaponNoiseActive: boolean;
  distToWeaponNoise: number;
  physicsNoiseActive?: boolean;
  distToPhysicsNoise?: number;
  footstepNoiseActive?: boolean;
  distToFootstepNoise?: number;
  /** Structured environmental sound queue (preferred over legacy single-source flags when provided) */
  soundEvents?: EnvironmentalSoundEvent[];
  enemyX?: number;
  enemyZ?: number;
  enemyYaw?: number;
  playerX?: number;
  playerZ?: number;
  /** Optional combined cover + wall AABBs for directional FOV + LOS visibility checks */
  occluders?: Aabb2D[];
  currentState: EnemyAiState;
  hasLastKnownPos: boolean;
  searchTimer: number;
  suspicion?: number; // 0..100
  dt?: number;
  weather?: WeatherKind;
  playerInSafehouse?: boolean;
  playerInSafePoint?: boolean;
  playerHiddenInCover?: boolean;
  lineOfSightBlocked?: boolean;
  canAcquireAttackToken?: boolean;
}

export interface ReactivePerceptionResult {
  nextState: EnemyAiState;
  behavior: EnemyBehaviorTier;
  alertSource:
    | 'none'
    | 'sight'
    | 'flashlight'
    | 'echo'
    | 'decoy'
    | 'gunshot'
    | 'physics_noise'
    | 'footsteps'
    | 'search';
  effectiveDetectRange: number;
  suspicion: number; // 0..100
  investigateTarget?: { x: number; z: number };
  triggerLabel?: string;
}

export function evaluateReactivePerception(
  params: ReactivePerceptionParams,
): ReactivePerceptionResult {
  const prevSuspicion = Math.max(0, Math.min(100, params.suspicion ?? 0));
  const dt = Math.max(0.016, params.dt ?? 0.05);

  if (params.currentState === 'ko' || params.currentState === 'stunned') {
    return {
      nextState: params.currentState,
      behavior: mapAiStateToBehavior(params.currentState),
      alertSource: 'none',
      effectiveDetectRange: 0,
      suspicion: prevSuspicion,
    };
  }

  const cfg = ENEMY_ARCHETYPES[params.kind];

  // Safe Points & Enclosed Shelter Houses protect the player completely from Aggressive pursuit
  if (params.playerInSafePoint || (params.playerInSafehouse && params.distToPlayer > 3.5)) {
    const cooledSuspicion = Math.max(0, prevSuspicion - dt * 28);
    const fallbackState: EnemyAiState =
      params.hasLastKnownPos && params.searchTimer > 0 ? 'investigate' : 'patrol';
    return {
      nextState: fallbackState,
      behavior: mapAiStateToBehavior(fallbackState),
      alertSource: fallbackState === 'investigate' ? 'search' : 'none',
      effectiveDetectRange: 0,
      suspicion: cooledSuspicion,
      triggerLabel: fallbackState === 'investigate' ? 'Lost target at Sanctuary' : undefined,
    };
  }

  // Acoustic Decoy lure has top priority for sound-hunting Stalkers
  if (cfg.respondsToNoise && params.hasNoiseDistraction && params.distToNoise < 18) {
    return {
      nextState: 'investigate',
      behavior: 'investigate',
      alertSource: 'decoy',
      effectiveDetectRange: cfg.detectRange,
      suspicion: Math.max(prevSuspicion, 62),
      triggerLabel: 'Lured by acoustic decoy',
    };
  }

  // Calculate base visual detection range adjusted by posture, light, Echo, and weather
  let effectiveDetect = cfg.detectRange;
  let alertSource: ReactivePerceptionResult['alertSource'] = 'sight';

  if (params.playerCrouching) effectiveDetect *= 0.55;
  else if (params.playerSprinting) effectiveDetect *= 1.25;

  if (params.playerFlashlightOn) {
    effectiveDetect *= 1.32;
    alertSource = 'flashlight';
  }

  if (params.playerEchoMode !== 'off') {
    if (params.kind === 'hollow') {
      effectiveDetect *= 1.4;
      alertSource = 'echo';
    } else if (
      params.playerEchoMode === 'resonance' ||
      params.playerEchoMode === 'projection'
    ) {
      effectiveDetect *= 1.15;
      alertSource = 'echo';
    }
  }

  if (params.weather === 'echo_rain' || params.weather === 'thunderstorm') {
    effectiveDetect *= 0.82;
  }

  // Visibility check: use directional FOV + solid wall/cover occlusion when spatial coordinates are supplied
  let canSeePlayer = false;
  let peripheralOnly = false;
  if (
    params.enemyX !== undefined &&
    params.enemyZ !== undefined &&
    params.enemyYaw !== undefined &&
    params.playerX !== undefined &&
    params.playerZ !== undefined
  ) {
    const vis = evaluateEnemyVisibility({
      enemyX: params.enemyX,
      enemyZ: params.enemyZ,
      enemyYaw: params.enemyYaw,
      playerX: params.playerX,
      playerZ: params.playerZ,
      maxRange: effectiveDetect,
      occluders: params.occluders,
      playerHiddenInCover: params.playerHiddenInCover,
      playerFlashlightOn: params.playerFlashlightOn,
      playerSprinting: params.playerSprinting,
    });
    const combinedBlocked = vis.losBlocked || Boolean(params.lineOfSightBlocked);
    canSeePlayer = vis.visible && (!combinedBlocked || params.distToPlayer <= 2.1);
    peripheralOnly = canSeePlayer && !vis.inDirectCone && params.distToPlayer > 3.6;
    effectiveDetect = vis.effectiveRange;
  } else {
    const sightOccluded = Boolean(params.lineOfSightBlocked || params.playerHiddenInCover);
    if (sightOccluded) {
      effectiveDetect *= params.playerHiddenInCover ? 0.24 : 0.3;
    }
    canSeePlayer =
      params.distToPlayer <= effectiveDetect &&
      (!params.lineOfSightBlocked || params.distToPlayer <= 2.2);
  }

  // Peripheral glimpse while patrolling escalates into Investigate first unless already alert
  if (
    canSeePlayer &&
    peripheralOnly &&
    params.currentState === 'patrol' &&
    prevSuspicion < 60 &&
    !params.playerFlashlightOn
  ) {
    const nextSusp = Math.min(100, prevSuspicion + dt * 55);
    return {
      nextState: 'investigate',
      behavior: 'investigate',
      alertSource,
      effectiveDetectRange: effectiveDetect,
      suspicion: nextSusp,
      investigateTarget:
        params.playerX !== undefined && params.playerZ !== undefined
          ? { x: params.playerX, z: params.playerZ }
          : undefined,
      triggerLabel: 'Spotted movement in peripheral vision',
    };
  }

  // Direct Aggressive engagement (requires unblocked line of sight or point-blank contact)
  if (canSeePlayer && params.distToPlayer <= cfg.attackRange) {
    if (params.canAcquireAttackToken === false) {
      return {
        nextState: 'chase',
        behavior: 'aggressive',
        alertSource,
        effectiveDetectRange: effectiveDetect,
        suspicion: 100,
        triggerLabel: 'Visual lock — flanking',
      };
    }
    return {
      nextState: 'telegraph',
      behavior: 'aggressive',
      alertSource,
      effectiveDetectRange: effectiveDetect,
      suspicion: 100,
      triggerLabel: 'Visual lock — striking',
    };
  }

  if (canSeePlayer) {
    const visualLabel =
      alertSource === 'flashlight'
        ? 'Spotted flashlight beam'
        : alertSource === 'echo'
          ? 'Detected Echo signature'
          : 'Visual lock';
    return {
      nextState: 'chase',
      behavior: 'aggressive',
      alertSource,
      effectiveDetectRange: effectiveDetect,
      suspicion: 100,
      triggerLabel: visualLabel,
    };
  }

  // Environmental Sound Evaluation -> Investigate state
  // Preferred path: structured sound event queue with distance attenuation & weather masking
  if (
    params.soundEvents &&
    params.soundEvents.length > 0 &&
    params.enemyX !== undefined &&
    params.enemyZ !== undefined
  ) {
    const bestSound = evaluateBestAudibleSound({
      kind: params.kind,
      enemyX: params.enemyX,
      enemyZ: params.enemyZ,
      soundEvents: params.soundEvents,
      weather: params.weather,
    });
    if (bestSound) {
      const mappedSource = mapSoundKindToAlertSource(bestSound.event.kind);
      const soundLabel =
        bestSound.event.kind === 'gunshot'
          ? 'Heard gunfire'
          : bestSound.event.kind === 'decoy'
            ? 'Heard acoustic decoy'
            : bestSound.event.kind === 'physics_impact'
              ? 'Heard falling debris'
              : bestSound.event.kind === 'echo_pulse'
                ? 'Heard Echo shockwave'
                : bestSound.event.kind === 'door_slam'
                  ? 'Heard heavy bulkhead'
                  : 'Heard running footsteps';
      const gain = Math.min(85, Math.max(52, Math.round(bestSound.score * 68)));
      return {
        nextState: 'investigate',
        behavior: 'investigate',
        alertSource: mappedSource,
        effectiveDetectRange: effectiveDetect,
        suspicion: Math.max(prevSuspicion, gain),
        investigateTarget: { x: bestSound.event.x, z: bestSound.event.z },
        triggerLabel: soundLabel,
      };
    }
  }

  // Backward-compatible legacy environmental sound flags
  const weaponHearing =
    params.kind === 'stalker' ? 24 : params.kind === 'watcher' ? 19 : params.kind === 'hollow' ? 16 : 21;
  if (params.weaponNoiseActive && params.distToWeaponNoise <= weaponHearing) {
    return {
      nextState: 'investigate',
      behavior: 'investigate',
      alertSource: 'gunshot',
      effectiveDetectRange: effectiveDetect,
      suspicion: Math.max(prevSuspicion, 78),
      triggerLabel: 'Heard gunfire',
    };
  }

  const physicsHearing = params.kind === 'stalker' ? 18 : 14;
  if (
    params.physicsNoiseActive &&
    params.distToPhysicsNoise !== undefined &&
    params.distToPhysicsNoise <= physicsHearing
  ) {
    return {
      nextState: 'investigate',
      behavior: 'investigate',
      alertSource: 'physics_noise',
      effectiveDetectRange: effectiveDetect,
      suspicion: Math.max(prevSuspicion, 64),
      triggerLabel: 'Heard falling debris',
    };
  }

  const stepHearing = params.kind === 'stalker' ? 14 : 9.5;
  if (
    params.footstepNoiseActive &&
    params.distToFootstepNoise !== undefined &&
    params.distToFootstepNoise <= stepHearing
  ) {
    return {
      nextState: 'investigate',
      behavior: 'investigate',
      alertSource: 'footsteps',
      effectiveDetectRange: effectiveDetect,
      suspicion: Math.max(prevSuspicion, 54),
      triggerLabel: 'Heard running footsteps',
    };
  }

  // Recently lost sight (e.g. player ducked behind cover) -> Investigate Last Known Position
  if (
    (params.currentState === 'chase' ||
      params.currentState === 'search' ||
      params.currentState === 'investigate' ||
      params.currentState === 'telegraph') &&
    params.hasLastKnownPos &&
    params.searchTimer > 0
  ) {
    const decayingSusp = Math.max(25, prevSuspicion - dt * 11);
    return {
      nextState: 'search',
      behavior: 'investigate',
      alertSource: 'search',
      effectiveDetectRange: effectiveDetect,
      suspicion: decayingSusp,
      triggerLabel: 'Searching last known position',
    };
  }

  return {
    nextState: 'patrol',
    behavior: 'patrol',
    alertSource: 'none',
    effectiveDetectRange: effectiveDetect,
    suspicion: Math.max(0, prevSuspicion - dt * 20),
    triggerLabel: 'Patrolling sector',
  };
}

export interface CompanionDecision {
  mode: 'hold' | 'follow' | 'engage';
  shouldFire: boolean;
  stateLabel: string;
}

export function evaluateCompanionDecision(params: {
  following: boolean;
  distToPlayer: number;
  nearestThreatDist: number | null;
  fireCooldown: number;
  inCombatRegion: boolean;
}): CompanionDecision {
  if (!params.following || !params.inCombatRegion) {
    return {
      mode: 'hold',
      shouldFire: false,
      stateLabel: 'Camp Watch',
    };
  }

  if (params.nearestThreatDist !== null && params.nearestThreatDist <= 16.5) {
    return {
      mode: 'engage',
      shouldFire: params.fireCooldown <= 0,
      stateLabel: 'Engaging Threat',
    };
  }

  if (params.distToPlayer > 4.2) {
    return {
      mode: 'follow',
      shouldFire: false,
      stateLabel: 'Regrouping',
    };
  }

  return {
    mode: 'follow',
    shouldFire: false,
    stateLabel: 'Covering Flank',
  };
}
