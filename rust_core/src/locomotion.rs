//! Procedural Articulated Locomotion Solver for Human & Bot Rigs.
//!
//! Mirrors `/src/game/systems/LocomotionSolver.ts` so both native Rust builds and
//! WebAssembly targets compute identical weighted stride bounce, banking lean,
//! vestibulo-ocular head stabilization, hip/knee/ankle flexion, and archetype-specific
//! bot articulation (Stalker gallop & pounce, Watcher hover banking, Guardian heavy
//! bipedal stride & overhead slam, Hollow spectral reach).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeaponKind {
    Melee,
    Ranged,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeaponId {
    Crowbar,
    PulsePistol,
    PlasmaBlade,
    ArcRifle,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EnemyKind {
    Stalker,
    Watcher,
    Hollow,
    Guardian,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EnemyAiState {
    Patrol,
    Investigate,
    Search,
    Chase,
    Telegraph,
    Attack,
    Recover,
    Stunned,
    Ko,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct HumanLocomotionInput {
    pub speed_norm: f32,
    pub strafe_norm: f32,
    pub turn_rate: f32,
    pub stride_phase: f32,
    pub time_sec: f32,
    pub grounded: bool,
    pub crouching: bool,
    pub sprinting: bool,
    pub dashing: bool,
    pub blocking: bool,
    pub landing_dip: f32,
    pub pitch: f32,
    pub weapon_id: WeaponId,
    pub weapon_kind: WeaponKind,
    pub swing_ratio: f32,
    pub heavy_attack: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct HumanPoseTargets {
    pub pelvis_y: f32,
    pub pelvis_roll: f32,
    pub pelvis_yaw: f32,
    pub torso_y: f32,
    pub torso_pitch: f32,
    pub torso_yaw: f32,
    pub torso_roll: f32,
    pub head_yaw: f32,
    pub head_pitch: f32,
    pub left_hip_x: f32,
    pub right_hip_x: f32,
    pub left_knee_x: f32,
    pub right_knee_x: f32,
    pub left_ankle_x: f32,
    pub right_ankle_x: f32,
    pub left_shoulder_x: f32,
    pub left_shoulder_z: f32,
    pub left_elbow_x: f32,
    pub right_shoulder_x: f32,
    pub right_shoulder_z: f32,
    pub right_elbow_x: f32,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct BotLocomotionInput {
    pub kind: EnemyKind,
    pub state: EnemyAiState,
    pub move_speed: f32,
    pub stride_phase: f32,
    pub time_sec: f32,
    pub turn_rate: f32,
    pub telegraph_progress: f32,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct BotPoseTargets {
    pub body_offset_y: f32,
    pub body_pitch: f32,
    pub body_roll: f32,
    pub torso_yaw: f32,
    pub head_yaw: f32,
    pub head_pitch: f32,
    pub leg_angles: [f32; 4],
    pub arm_angles: [f32; 2],
}

pub fn solve_human_locomotion(input: &HumanLocomotionInput) -> HumanPoseTargets {
    let speed = input.speed_norm.clamp(0.0, 1.5);
    let moving = speed > 0.06;
    let phase = input.stride_phase;
    let sin_p = phase.sin();
    let cos_p = phase.cos();
    let speed_unit = speed.min(1.0);

    let stride_bounce = if moving && input.grounded {
        sin_p.abs() * if input.sprinting { 0.068 } else { 0.04 } * speed_unit
    } else {
        0.0
    };
    let idle_shift = if !moving && input.grounded {
        (input.time_sec * 1.45).sin() * 0.008
    } else {
        0.0
    };
    let pelvis_y =
        if input.crouching { 0.72 } else { 0.92 } + stride_bounce + idle_shift - input.landing_dip;

    let stride_hip_roll = if moving && input.grounded {
        sin_p * 0.055 * speed_unit
    } else {
        0.0
    };
    let strafe_bank = (input.strafe_norm * -0.09 + input.turn_rate * -0.045).clamp(-0.18, 0.18);
    let pelvis_roll = stride_hip_roll + strafe_bank * 0.45;
    let pelvis_yaw = if moving && input.grounded {
        -sin_p * if input.sprinting { 0.09 } else { 0.05 }
    } else {
        0.0
    };

    let breath = (input.time_sec * if input.sprinting { 4.4 } else { 2.1 }).sin()
        * if input.sprinting { 0.018 } else { 0.012 };
    let torso_y = 0.09 + breath;

    let mut torso_pitch = if input.dashing {
        -0.38
    } else if input.crouching {
        -0.27
    } else if input.sprinting {
        -0.20
    } else if moving {
        -0.075 * speed_unit
    } else {
        0.0
    };

    let mut torso_yaw = if moving && input.grounded {
        sin_p * if input.sprinting { 0.16 } else { 0.095 } * speed_unit
    } else {
        0.0
    };
    let torso_roll = strafe_bank * 0.65 - stride_hip_roll * 0.5;

    if input.blocking {
        torso_yaw += 0.28;
        torso_pitch -= 0.08;
    }

    if input.weapon_kind == WeaponKind::Melee && input.swing_ratio > 0.0 {
        let torque = (input.swing_ratio * std::f32::consts::PI).sin()
            * if input.heavy_attack { 0.55 } else { 0.34 };
        torso_yaw -= torque;
        torso_pitch -= torque * 0.3;
    }

    let head_yaw = if moving {
        (-torso_yaw * 0.68 + (input.turn_rate * 0.08).clamp(-0.22, 0.22)).clamp(-0.35, 0.35)
    } else {
        (input.time_sec * 0.72).sin() * 0.11
    };
    let head_pitch = (input.pitch * 0.46 - torso_pitch * 0.32).clamp(-0.34, 0.34);

    let (left_hip_x, right_hip_x, left_knee_x, right_knee_x, left_ankle_x, right_ankle_x) =
        if !input.grounded {
            (0.52, -0.24, -0.92, -0.58, -0.25, -0.18)
        } else if moving {
            let stride_amp = if input.sprinting {
                0.78
            } else if input.crouching {
                0.44
            } else {
                0.56
            } * speed.min(1.15);
            let base_crouch_hip = if input.crouching { 0.36 } else { 0.0 };
            let base_crouch_knee = if input.crouching { -0.66 } else { 0.0 };

            let l_hip = base_crouch_hip + sin_p * stride_amp;
            let r_hip = base_crouch_hip - sin_p * stride_amp;

            let left_lift = (-cos_p).max(0.0);
            let right_lift = cos_p.max(0.0);
            let knee_flex = if input.sprinting { 1.02 } else { 0.68 };
            let l_knee = base_crouch_knee - left_lift * knee_flex - 0.07;
            let r_knee = base_crouch_knee - right_lift * knee_flex - 0.07;

            let l_ankle = cos_p * 0.22 - left_lift * 0.26;
            let r_ankle = -cos_p * 0.22 - right_lift * 0.26;
            (l_hip, r_hip, l_knee, r_knee, l_ankle, r_ankle)
        } else if input.crouching {
            (0.44, 0.36, -0.82, -0.74, 0.28, 0.25)
        } else {
            (0.04, -0.04, -0.08, -0.06, 0.03, 0.02)
        };

    let arm_swing = if moving && input.grounded {
        sin_p * if input.sprinting { 0.72 } else { 0.44 } * speed.min(1.1)
    } else {
        0.0
    };

    let mut left_shoulder_x = -arm_swing;
    let mut left_shoulder_z = 0.07;
    let mut left_elbow_x = if input.sprinting {
        0.96
    } else if moving {
        0.50
    } else {
        0.24
    };

    let mut right_shoulder_x = arm_swing;
    let mut right_shoulder_z = -0.07;
    let mut right_elbow_x = if input.sprinting {
        0.90
    } else if moving {
        0.46
    } else {
        0.30
    };

    if input.blocking {
        left_shoulder_x = 1.08;
        left_shoulder_z = -0.34;
        left_elbow_x = 1.15;
        right_shoulder_x = 1.16;
        right_shoulder_z = 0.36;
        right_elbow_x = 1.18;
    } else if input.weapon_kind == WeaponKind::Ranged {
        let recoil = if input.swing_ratio > 0.0 {
            (input.swing_ratio * std::f32::consts::PI).sin()
                * if input.weapon_id == WeaponId::ArcRifle {
                    0.40
                } else {
                    0.26
                }
        } else {
            0.0
        };
        right_shoulder_x = 1.30 + recoil;
        right_elbow_x = 0.24;
        if input.weapon_id == WeaponId::ArcRifle {
            left_shoulder_x = 1.18 + recoil * 0.68;
            left_shoulder_z = -0.36;
            left_elbow_x = 0.76;
        } else {
            left_shoulder_x = 0.86 + recoil * 0.35;
            left_shoulder_z = -0.22;
            left_elbow_x = 0.62;
        }
    } else if input.swing_ratio > 0.0 {
        let sweep = (input.swing_ratio * std::f32::consts::PI).sin();
        let heavy_mul = if input.heavy_attack { 1.28 } else { 1.0 };
        right_shoulder_x = 1.52 * sweep * heavy_mul - 0.36;
        right_shoulder_z = -0.38 * (1.0 - input.swing_ratio);
        right_elbow_x = 0.52 + sweep * 0.52;
        left_shoulder_x = -0.32 * sweep;
        left_elbow_x = 0.68;
    } else if input.weapon_id == WeaponId::PlasmaBlade {
        right_shoulder_x = 0.36 + arm_swing * 0.45;
        right_elbow_x = 0.62;
    }

    HumanPoseTargets {
        pelvis_y,
        pelvis_roll,
        pelvis_yaw,
        torso_y,
        torso_pitch,
        torso_yaw,
        torso_roll,
        head_yaw,
        head_pitch,
        left_hip_x,
        right_hip_x,
        left_knee_x,
        right_knee_x,
        left_ankle_x,
        right_ankle_x,
        left_shoulder_x,
        left_shoulder_z,
        left_elbow_x,
        right_shoulder_x,
        right_shoulder_z,
        right_elbow_x,
    }
}

pub fn solve_bot_locomotion(input: &BotLocomotionInput) -> BotPoseTargets {
    let spd = (input.move_speed / 4.2).clamp(0.0, 1.4);
    let phase = input.stride_phase;
    let sin_p = phase.sin();
    let cos_p = phase.cos();
    let is_telegraph = input.state == EnemyAiState::Telegraph;
    let is_investigate = matches!(input.state, EnemyAiState::Investigate | EnemyAiState::Search);
    let is_aggressive = matches!(input.state, EnemyAiState::Chase | EnemyAiState::Attack);
    let is_stunned = input.state == EnemyAiState::Stunned;
    let is_recover = input.state == EnemyAiState::Recover;

    match input.kind {
        EnemyKind::Stalker => {
            let amp = if is_stunned {
                0.08
            } else {
                (0.28 + spd * 0.56) * if is_investigate { 0.72 } else { 1.0 }
            };
            let fl = phase.sin() * amp;
            let fr = (phase + if is_aggressive { 0.45 } else { std::f32::consts::PI }).sin() * amp;
            let rl = (phase + std::f32::consts::PI).sin() * amp;
            let rr = (phase + if is_aggressive { std::f32::consts::PI + 0.45 } else { 0.0 }).sin()
                * amp;

            let mut body_offset_y = sin_p.abs() * 0.11 * spd;
            let mut body_pitch = sin_p * 0.14 * spd;
            let mut head_pitch = if is_investigate { 0.18 } else { 0.0 };
            let head_yaw = if is_investigate {
                (input.time_sec * 2.8).sin() * 0.42
            } else {
                (input.turn_rate * 0.14).clamp(-0.30, 0.30)
            };

            if is_telegraph {
                body_offset_y = -0.22;
                body_pitch = 0.28;
                head_pitch = -0.22;
            } else if is_stunned {
                body_offset_y = -0.06;
                body_pitch = -0.18;
            } else if is_recover {
                body_offset_y = (input.time_sec * 6.5).sin() * 0.03;
                body_pitch = -0.10;
            }

            BotPoseTargets {
                body_offset_y,
                body_pitch,
                body_roll: (input.turn_rate * -0.12).clamp(-0.25, 0.25),
                torso_yaw: sin_p * 0.12 * spd,
                head_yaw,
                head_pitch,
                leg_angles: [fl, fr, rl, rr],
                arm_angles: [0.0, 0.0],
            }
        }
        EnemyKind::Watcher => {
            let hover_bob = (input.time_sec * 2.6 + phase * 0.2).sin() * 0.16;
            let forward_tilt = if is_telegraph {
                -0.34
            } else if is_aggressive {
                -0.22
            } else {
                -0.10 * spd
            };
            let bank_roll =
                (input.turn_rate * -0.18 + (input.time_sec * 1.4).sin() * 0.05).clamp(-0.32, 0.32);
            let eye_sweep = if is_investigate {
                (input.time_sec * 3.1).sin() * 0.55
            } else if is_aggressive {
                0.0
            } else {
                (input.time_sec * 1.3).sin() * 0.28
            };

            BotPoseTargets {
                body_offset_y: hover_bob + if is_stunned { -0.35 } else { 0.0 },
                body_pitch: if is_stunned { 0.42 } else { forward_tilt },
                body_roll: bank_roll,
                torso_yaw: 0.0,
                head_yaw: eye_sweep,
                head_pitch: if is_telegraph { 0.24 } else { 0.06 },
                leg_angles: [0.0; 4],
                arm_angles: [0.0, 0.0],
            }
        }
        EnemyKind::Guardian => {
            let amp = if is_stunned {
                0.04
            } else {
                0.46 * spd.min(1.1)
            };
            let l_leg = sin_p * amp;
            let r_leg = -sin_p * amp;
            let heavy_bob = sin_p.abs() * 0.10 * spd.min(1.0);
            let shoulder_sway = cos_p * 0.08 * spd.min(1.0);

            let mut l_arm = -sin_p * amp * 0.85 + 0.18;
            let mut r_arm = sin_p * amp * 0.85 + 0.18;
            let mut body_pitch = -0.06 * spd;

            if is_telegraph {
                let wind = input.telegraph_progress.clamp(0.0, 1.0);
                l_arm = 2.05 * wind + 0.40;
                r_arm = 2.20 * wind + 0.40;
                body_pitch = 0.14;
            } else if is_recover {
                l_arm = -0.35;
                r_arm = -0.35;
                body_pitch = -0.24;
            } else if is_stunned {
                l_arm = -0.20;
                r_arm = -0.20;
                body_pitch = 0.18;
            }

            BotPoseTargets {
                body_offset_y: heavy_bob,
                body_pitch,
                body_roll: shoulder_sway,
                torso_yaw: -sin_p * 0.14 * spd.min(1.0),
                head_yaw: if is_investigate {
                    (input.time_sec * 2.2).sin() * 0.38
                } else {
                    0.0
                },
                head_pitch: if is_telegraph { -0.14 } else { 0.0 },
                leg_angles: [l_leg, r_leg, 0.0, 0.0],
                arm_angles: [l_arm, r_arm],
            }
        }
        EnemyKind::Hollow => {
            let float_y = (input.time_sec * 3.0).sin() * 0.14;
            let reach = if is_telegraph {
                1.55
            } else if is_aggressive {
                0.95 + phase.sin() * 0.25
            } else {
                0.32 + (input.time_sec * 1.9).sin() * 0.16
            };
            BotPoseTargets {
                body_offset_y: float_y,
                body_pitch: if is_telegraph {
                    -0.32
                } else if is_aggressive {
                    -0.18
                } else {
                    -0.05
                },
                body_roll: (input.time_sec * 1.7).sin() * 0.09,
                torso_yaw: (input.time_sec * 1.4).sin() * 0.14,
                head_yaw: if is_investigate {
                    (input.time_sec * 3.5).sin() * 0.48
                } else {
                    (input.time_sec * 1.1).sin() * 0.12
                },
                head_pitch: if is_telegraph { 0.20 } else { 0.0 },
                leg_angles: [0.0; 4],
                arm_angles: [reach, reach * 0.92 + (input.time_sec * 2.4).cos() * 0.14],
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn human_block_raises_both_arms_into_guard() {
        let pose = solve_human_locomotion(&HumanLocomotionInput {
            speed_norm: 0.0,
            strafe_norm: 0.0,
            turn_rate: 0.0,
            stride_phase: 0.0,
            time_sec: 1.0,
            grounded: true,
            crouching: false,
            sprinting: false,
            dashing: false,
            blocking: true,
            landing_dip: 0.0,
            pitch: 0.0,
            weapon_id: WeaponId::PlasmaBlade,
            weapon_kind: WeaponKind::Melee,
            swing_ratio: 0.0,
            heavy_attack: false,
        });
        assert!(pose.left_shoulder_x > 1.0);
        assert!(pose.right_shoulder_x > 1.0);
        assert!(pose.torso_yaw > 0.2);
    }

    #[test]
    fn stalker_coils_down_for_telegraph_pounce() {
        let pose = solve_bot_locomotion(&BotLocomotionInput {
            kind: EnemyKind::Stalker,
            state: EnemyAiState::Telegraph,
            move_speed: 0.0,
            stride_phase: 0.0,
            time_sec: 2.0,
            turn_rate: 0.0,
            telegraph_progress: 0.8,
        });
        assert!(pose.body_offset_y < -0.15);
        assert!(pose.body_pitch > 0.2);
    }

    #[test]
    fn guardian_raises_both_war_arms_during_telegraph() {
        let pose = solve_bot_locomotion(&BotLocomotionInput {
            kind: EnemyKind::Guardian,
            state: EnemyAiState::Telegraph,
            move_speed: 0.0,
            stride_phase: 0.0,
            time_sec: 2.0,
            turn_rate: 0.0,
            telegraph_progress: 0.9,
        });
        assert!(pose.arm_angles[0] > 2.0);
        assert!(pose.arm_angles[1] > 2.0);
    }
}
