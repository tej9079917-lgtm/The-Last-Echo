import type { EnemyAiState, EnemyKind, WeaponId } from '../types';

/**
 * Pure Procedural Locomotion & Articulated Kinematics Solver.
 * Mirrors the exact mathematical model in `/rust_core/src/locomotion.rs` so both
 * the WebGL live engine and the Rust/WASM core produce identical physically grounded
 * human and bot joint motion (weighted stride, banking lean, guard stance, lunge & recoil).
 */

export interface HumanLocomotionInput {
  speedNorm: number; // 0..1.4 (0 = idle, 1 = walk, 1.4 = sprint)
  strafeNorm: number; // -1 (left) .. +1 (right)
  turnRate: number; // rad/s yaw angular velocity
  stridePhase: number;
  timeSec: number;
  grounded: boolean;
  crouching: boolean;
  sprinting: boolean;
  dashing: boolean;
  blocking: boolean;
  landingDip: number;
  pitch: number;
  weaponId: WeaponId;
  weaponKind: 'melee' | 'ranged';
  swingRatio: number; // 0..1 active attack/recoil curve
  heavyAttack: boolean;
}

export interface HumanPoseTargets {
  pelvisY: number;
  pelvisRoll: number;
  pelvisYaw: number;
  torsoY: number;
  torsoPitch: number;
  torsoYaw: number;
  torsoRoll: number;
  headYaw: number;
  headPitch: number;
  leftHipX: number;
  rightHipX: number;
  leftKneeX: number;
  rightKneeX: number;
  leftAnkleX: number;
  rightAnkleX: number;
  leftShoulderX: number;
  leftShoulderZ: number;
  leftElbowX: number;
  rightShoulderX: number;
  rightShoulderZ: number;
  rightElbowX: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function solveHumanLocomotion(input: HumanLocomotionInput): HumanPoseTargets {
  const speed = clamp(input.speedNorm, 0, 1.5);
  const moving = speed > 0.06;
  const phase = input.stridePhase;
  const sinP = Math.sin(phase);
  const cosP = Math.cos(phase);

  // Double-frequency vertical center-of-mass bounce (peaks mid-stance, dips at heel strike)
  const strideBounce =
    moving && input.grounded
      ? Math.abs(sinP) * (input.sprinting ? 0.068 : 0.04) * Math.min(1, speed)
      : 0;
  const idleShift = !moving && input.grounded ? Math.sin(input.timeSec * 1.45) * 0.008 : 0;
  const pelvisY = (input.crouching ? 0.72 : 0.92) + strideBounce + idleShift - input.landingDip;

  // Natural hip drop/roll during stride + subtle banking lean during strafe/turns
  const strideHipRoll = moving && input.grounded ? sinP * 0.055 * Math.min(1, speed) : 0;
  const strafeBank = clamp(input.strafeNorm * -0.09 + input.turnRate * -0.045, -0.18, 0.18);
  const pelvisRoll = strideHipRoll + strafeBank * 0.45;
  const pelvisYaw = moving && input.grounded ? -sinP * (input.sprinting ? 0.09 : 0.05) : 0;

  // Breathing chest expansion + forward athletic lean + counter-rotation torso twist
  const breath = Math.sin(input.timeSec * (input.sprinting ? 4.4 : 2.1)) * (input.sprinting ? 0.018 : 0.012);
  const torsoY = 0.09 + breath;
  let torsoPitch = input.dashing
    ? -0.38
    : input.crouching
      ? -0.27
      : input.sprinting
        ? -0.2
        : moving
          ? -0.075 * Math.min(1, speed)
          : 0;
  let torsoYaw = moving && input.grounded ? sinP * (input.sprinting ? 0.16 : 0.095) * Math.min(1, speed) : 0;
  const torsoRoll = strafeBank * 0.65 - strideHipRoll * 0.5;

  // Guard stance twists lead shoulder forward to absorb strikes
  if (input.blocking) {
    torsoYaw += 0.28;
    torsoPitch -= 0.08;
  }

  // Heavy / melee strike torso follow-through torque
  if (input.weaponKind === 'melee' && input.swingRatio > 0) {
    const torque = Math.sin(input.swingRatio * Math.PI) * (input.heavyAttack ? 0.55 : 0.34);
    torsoYaw -= torque;
    torsoPitch -= torque * 0.3;
  }

  // Head stabilization (vestibulo-ocular counter-rotation) + gentle idle situational scan
  const headYaw = moving
    ? clamp(-torsoYaw * 0.68 + clamp(input.turnRate * 0.08, -0.22, 0.22), -0.35, 0.35)
    : Math.sin(input.timeSec * 0.72) * 0.11;
  const headPitch = clamp(input.pitch * 0.46 - torsoPitch * 0.32, -0.34, 0.34);

  // Articulated legs: hip swing + asymmetrical swing-phase knee flexion + ankle heel-strike/toe-off
  let leftHipX = 0.04;
  let rightHipX = -0.04;
  let leftKneeX = -0.08;
  let rightKneeX = -0.06;
  let leftAnkleX = 0.03;
  let rightAnkleX = 0.02;

  if (!input.grounded) {
    // Athletic airborne tuck
    leftHipX = 0.52;
    leftKneeX = -0.92;
    leftAnkleX = -0.25;
    rightHipX = -0.24;
    rightKneeX = -0.58;
    rightAnkleX = -0.18;
  } else if (moving) {
    const strideAmp = (input.sprinting ? 0.78 : input.crouching ? 0.44 : 0.56) * Math.min(1.15, speed);
    const baseCrouchHip = input.crouching ? 0.36 : 0;
    const baseCrouchKnee = input.crouching ? -0.66 : 0;

    leftHipX = baseCrouchHip + sinP * strideAmp;
    rightHipX = baseCrouchHip - sinP * strideAmp;

    // Knee bends strongly as trailing foot lifts off ground, straightens slightly for heel strike
    const leftLift = Math.max(0, -cosP);
    const rightLift = Math.max(0, cosP);
    const kneeFlex = input.sprinting ? 1.02 : 0.68;
    leftKneeX = baseCrouchKnee - leftLift * kneeFlex - 0.07;
    rightKneeX = baseCrouchKnee - rightLift * kneeFlex - 0.07;

    // Ankle dorsiflexion at heel strike, plantarflexion at toe push-off
    leftAnkleX = cosP * 0.22 - leftLift * 0.26;
    rightAnkleX = -cosP * 0.22 - rightLift * 0.26;
  } else if (input.crouching) {
    leftHipX = 0.44;
    rightHipX = 0.36;
    leftKneeX = -0.82;
    rightKneeX = -0.74;
    leftAnkleX = 0.28;
    rightAnkleX = 0.25;
  }

  // Arms: natural counter-swing + weapon posture + defensive block guard + recoil/slash
  const armSwing = moving && input.grounded ? sinP * (input.sprinting ? 0.72 : 0.44) * Math.min(1.1, speed) : 0;
  let leftShoulderX = -armSwing;
  let leftShoulderZ = 0.07;
  let leftElbowX = input.sprinting ? 0.96 : moving ? 0.5 : 0.24;

  let rightShoulderX = armSwing;
  let rightShoulderZ = -0.07;
  let rightElbowX = input.sprinting ? 0.9 : moving ? 0.46 : 0.3;

  if (input.blocking) {
    // Raised defensive melee guard / parry brace
    leftShoulderX = 1.08;
    leftShoulderZ = -0.34;
    leftElbowX = 1.15;
    rightShoulderX = 1.16;
    rightShoulderZ = 0.36;
    rightElbowX = 1.18;
  } else if (input.weaponKind === 'ranged') {
    const recoil =
      input.swingRatio > 0
        ? Math.sin(input.swingRatio * Math.PI) * (input.weaponId === 'arc_rifle' ? 0.4 : 0.26)
        : 0;
    rightShoulderX = 1.3 + recoil;
    rightElbowX = 0.24;
    if (input.weaponId === 'arc_rifle') {
      leftShoulderX = 1.18 + recoil * 0.68;
      leftShoulderZ = -0.36;
      leftElbowX = 0.76;
    } else {
      leftShoulderX = 0.86 + recoil * 0.35;
      leftShoulderZ = -0.22;
      leftElbowX = 0.62;
    }
  } else if (input.swingRatio > 0) {
    const sweep = Math.sin(input.swingRatio * Math.PI);
    const heavyMul = input.heavyAttack ? 1.28 : 1.0;
    rightShoulderX = 1.52 * sweep * heavyMul - 0.36;
    rightShoulderZ = -0.38 * (1 - input.swingRatio);
    rightElbowX = 0.52 + sweep * 0.52;
    leftShoulderX = -0.32 * sweep;
    leftElbowX = 0.68;
  } else if (input.weaponId === 'plasma_blade') {
    rightShoulderX = 0.36 + armSwing * 0.45;
    rightElbowX = 0.62;
  }

  return {
    pelvisY,
    pelvisRoll,
    pelvisYaw,
    torsoY,
    torsoPitch,
    torsoYaw,
    torsoRoll,
    headYaw,
    headPitch,
    leftHipX,
    rightHipX,
    leftKneeX,
    rightKneeX,
    leftAnkleX,
    rightAnkleX,
    leftShoulderX,
    leftShoulderZ,
    leftElbowX,
    rightShoulderX,
    rightShoulderZ,
    rightElbowX,
  };
}

export interface BotLocomotionInput {
  kind: EnemyKind;
  state: EnemyAiState;
  moveSpeed: number; // world m/s
  stridePhase: number;
  timeSec: number;
  turnRate: number;
  telegraphProgress?: number; // 0..1 during telegraph windup
}

export interface BotPoseTargets {
  bodyOffsetY: number;
  bodyPitch: number;
  bodyRoll: number;
  torsoYaw: number;
  headYaw: number;
  headPitch: number;
  /** Up to 4 leg pitch angles: [FL/L, FR/R, RL, RR] */
  legAngles: [number, number, number, number];
  /** Left & right arm pitch angles (used by Guardian / Hollow) */
  armAngles: [number, number];
}

export function solveBotLocomotion(input: BotLocomotionInput): BotPoseTargets {
  const spd = clamp(input.moveSpeed / 4.2, 0, 1.4);
  const phase = input.stridePhase;
  const sinP = Math.sin(phase);
  const cosP = Math.cos(phase);
  const isTelegraph = input.state === 'telegraph';
  const isInvestigate = input.state === 'investigate' || input.state === 'search';
  const isAggressive = input.state === 'chase' || input.state === 'attack';
  const isStunned = input.state === 'stunned';
  const isRecover = input.state === 'recover';

  if (input.kind === 'stalker') {
    // Quadruped predatory gallop (diagonal pairs when walking, bounding pairs when chasing)
    const gallopBlend = isAggressive ? 1 : 0;
    const amp = isStunned ? 0.08 : (0.28 + spd * 0.56) * (isInvestigate ? 0.72 : 1.0);
    const fl = Math.sin(phase) * amp;
    const fr = Math.sin(phase + (gallopBlend > 0.5 ? 0.45 : Math.PI)) * amp;
    const rl = Math.sin(phase + (gallopBlend > 0.5 ? Math.PI : Math.PI)) * amp;
    const rr = Math.sin(phase + (gallopBlend > 0.5 ? Math.PI + 0.45 : 0)) * amp;

    let bodyOffsetY = Math.abs(sinP) * 0.11 * spd;
    let bodyPitch = sinP * 0.14 * spd;
    let headPitch = isInvestigate ? 0.18 : 0;
    const headYaw = isInvestigate
      ? Math.sin(input.timeSec * 2.8) * 0.42
      : clamp(input.turnRate * 0.14, -0.3, 0.3);

    if (isTelegraph) {
      // Deep predatory pounce coil before strike
      bodyOffsetY = -0.22;
      bodyPitch = 0.28;
      headPitch = -0.22;
    } else if (isStunned) {
      bodyOffsetY = -0.06;
      bodyPitch = -0.18;
    } else if (isRecover) {
      bodyOffsetY = Math.sin(input.timeSec * 6.5) * 0.03;
      bodyPitch = -0.1;
    }

    return {
      bodyOffsetY,
      bodyPitch,
      bodyRoll: clamp(input.turnRate * -0.12, -0.25, 0.25),
      torsoYaw: sinP * 0.12 * spd,
      headYaw,
      headPitch,
      legAngles: [fl, fr, rl, rr],
      armAngles: [0, 0],
    };
  }

  if (input.kind === 'watcher') {
    // Aerial hover drone: harmonic levitation + aerodynamic pitch/roll banking + eye sweep
    const hoverBob = Math.sin(input.timeSec * 2.6 + phase * 0.2) * 0.16;
    const forwardTilt = isTelegraph ? -0.34 : isAggressive ? -0.22 : -0.1 * spd;
    const bankRoll = clamp(input.turnRate * -0.18 + Math.sin(input.timeSec * 1.4) * 0.05, -0.32, 0.32);
    const eyeSweep = isInvestigate
      ? Math.sin(input.timeSec * 3.1) * 0.55
      : isAggressive
        ? 0
        : Math.sin(input.timeSec * 1.3) * 0.28;

    return {
      bodyOffsetY: hoverBob + (isStunned ? -0.35 : 0),
      bodyPitch: isStunned ? 0.42 : forwardTilt,
      bodyRoll: bankRoll,
      torsoYaw: 0,
      headYaw: eyeSweep,
      headPitch: isTelegraph ? 0.24 : 0.06,
      legAngles: [0, 0, 0, 0],
      armAngles: [0, 0],
    };
  }

  if (input.kind === 'guardian') {
    // Towering heavy armored bipedal Colossus: earth-shaking stride + overhead war-arm slam
    const amp = isStunned ? 0.04 : 0.46 * Math.min(1.1, spd);
    const lLeg = sinP * amp;
    const rLeg = -sinP * amp;
    const heavyBob = Math.abs(sinP) * 0.1 * Math.min(1, spd);
    const shoulderSway = cosP * 0.08 * Math.min(1, spd);

    let lArm = -sinP * amp * 0.85 + 0.18;
    let rArm = sinP * amp * 0.85 + 0.18;
    let bodyPitch = -0.06 * spd;

    if (isTelegraph) {
      // Raise both armored gauntlets high for dramatic readable slam telegraph
      const wind = clamp(input.telegraphProgress ?? 0.65, 0, 1);
      lArm = 2.05 * wind + 0.4;
      rArm = 2.2 * wind + 0.4;
      bodyPitch = 0.14;
    } else if (isRecover) {
      lArm = -0.35;
      rArm = -0.35;
      bodyPitch = -0.24;
    } else if (isStunned) {
      lArm = -0.2;
      rArm = -0.2;
      bodyPitch = 0.18;
    }

    return {
      bodyOffsetY: heavyBob,
      bodyPitch,
      bodyRoll: shoulderSway,
      torsoYaw: -sinP * 0.14 * Math.min(1, spd),
      headYaw: isInvestigate ? Math.sin(input.timeSec * 2.2) * 0.38 : 0,
      headPitch: isTelegraph ? -0.14 : 0,
      legAngles: [lLeg, rLeg, 0, 0],
      armAngles: [lArm, rArm],
    };
  }

  // Memory Hollow: eerie spectral levitation + reaching arms + predatory forward lunge
  const floatY = Math.sin(input.timeSec * 3.0) * 0.14;
  const reach = isTelegraph ? 1.55 : isAggressive ? 0.95 + Math.sin(phase) * 0.25 : 0.32 + Math.sin(input.timeSec * 1.9) * 0.16;
  return {
    bodyOffsetY: floatY,
    bodyPitch: isTelegraph ? -0.32 : isAggressive ? -0.18 : -0.05,
    bodyRoll: Math.sin(input.timeSec * 1.7) * 0.09,
    torsoYaw: Math.sin(input.timeSec * 1.4) * 0.14,
    headYaw: isInvestigate ? Math.sin(input.timeSec * 3.5) * 0.48 : Math.sin(input.timeSec * 1.1) * 0.12,
    headPitch: isTelegraph ? 0.2 : 0,
    legAngles: [0, 0, 0, 0],
    armAngles: [reach, reach * 0.92 + Math.cos(input.timeSec * 2.4) * 0.14],
  };
}
