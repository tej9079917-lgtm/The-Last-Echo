//! Enemy AI System: Distinct Patrol, Investigate, and Aggressive Behavioral Tiers
//! driven by directional field-of-view checks, 2D AABB wall/cover line-of-sight
//! occlusion, weather acoustic masking, and environmental sound events.

use serde::{Deserialize, Serialize};

use crate::locomotion::{EnemyAiState, EnemyKind};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AiBehaviorTier {
    Patrol,
    Investigate,
    Aggressive,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EnvironmentalSoundKind {
    Footstep,
    Gunshot,
    PhysicsImpact,
    Decoy,
    EchoPulse,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WeatherKind {
    ClearDusk,
    LightRain,
    AshFog,
    EchoStorm,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Aabb2D {
    pub min_x: f32,
    pub max_x: f32,
    pub min_z: f32,
    pub max_z: f32,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnvironmentalSoundEvent {
    pub id: String,
    pub kind: EnvironmentalSoundKind,
    pub x: f32,
    pub z: f32,
    pub radius: f32,
    pub loudness: f32,
    pub remaining: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerceptionInput {
    pub kind: EnemyKind,
    pub current_state: EnemyAiState,
    pub enemy_x: f32,
    pub enemy_z: f32,
    pub enemy_yaw: f32,
    pub player_x: f32,
    pub player_z: f32,
    pub player_crouching: bool,
    pub player_sprinting: bool,
    pub player_flashlight_on: bool,
    pub player_echo_active: bool,
    pub player_in_safe_point: bool,
    pub player_hidden_in_cover: bool,
    pub can_acquire_attack_token: bool,
    pub suspicion: f32,
    pub search_timer: f32,
    pub has_last_known_pos: bool,
    pub dt: f32,
    pub weather: WeatherKind,
    pub occluders: Vec<Aabb2D>,
    pub sound_events: Vec<EnvironmentalSoundEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerceptionOutput {
    pub next_state: EnemyAiState,
    pub behavior: AiBehaviorTier,
    pub suspicion: f32,
    pub investigate_target: Option<(f32, f32)>,
    pub trigger_label: String,
}

pub fn map_ai_state_to_behavior(state: EnemyAiState) -> AiBehaviorTier {
    match state {
        EnemyAiState::Chase
        | EnemyAiState::Telegraph
        | EnemyAiState::Attack
        | EnemyAiState::Recover => AiBehaviorTier::Aggressive,
        EnemyAiState::Investigate | EnemyAiState::Search => AiBehaviorTier::Investigate,
        EnemyAiState::Patrol | EnemyAiState::Stunned | EnemyAiState::Ko => AiBehaviorTier::Patrol,
    }
}

/// Slab intersection test for 2D XZ line-of-sight occlusion against structural walls & cover.
pub fn is_line_of_sight_blocked(
    ax: f32,
    az: f32,
    bx: f32,
    bz: f32,
    occluders: &[Aabb2D],
) -> bool {
    let dx = bx - ax;
    let dz = bz - az;
    for box2d in occluders {
        if !box2d.active {
            continue;
        }
        let mut tmin = 0.0_f32;
        let mut tmax = 1.0_f32;

        if dx.abs() < 1e-6 {
            if ax < box2d.min_x || ax > box2d.max_x {
                continue;
            }
        } else {
            let inv = 1.0 / dx;
            let mut t1 = (box2d.min_x - ax) * inv;
            let mut t2 = (box2d.max_x - ax) * inv;
            if t1 > t2 {
                std::mem::swap(&mut t1, &mut t2);
            }
            tmin = tmin.max(t1);
            tmax = tmax.min(t2);
            if tmin > tmax {
                continue;
            }
        }

        if dz.abs() < 1e-6 {
            if az < box2d.min_z || az > box2d.max_z {
                continue;
            }
        } else {
            let inv = 1.0 / dz;
            let mut t1 = (box2d.min_z - az) * inv;
            let mut t2 = (box2d.max_z - az) * inv;
            if t1 > t2 {
                std::mem::swap(&mut t1, &mut t2);
            }
            tmin = tmin.max(t1);
            tmax = tmax.min(t2);
            if tmin > tmax {
                continue;
            }
        }

        if tmax > 0.02 && tmin < 0.98 {
            return true;
        }
    }
    false
}

/// Evaluates directional field-of-view cone check from an enemy toward a target point.
pub fn is_within_fov(
    enemy_x: f32,
    enemy_z: f32,
    enemy_yaw: f32,
    target_x: f32,
    target_z: f32,
    half_angle_rad: f32,
) -> bool {
    let dx = target_x - enemy_x;
    let dz = target_z - enemy_z;
    let dist = dx.hypot(dz);
    if dist < 2.2 {
        return true;
    }
    let fwd_x = -enemy_yaw.sin();
    let fwd_z = -enemy_yaw.cos();
    let dot = (dx * fwd_x + dz * fwd_z) / dist;
    dot >= half_angle_rad.cos()
}

pub fn evaluate_perception(input: &PerceptionInput) -> PerceptionOutput {
    if input.player_in_safe_point {
        let next_susp = (input.suspicion - 28.0 * input.dt).max(0.0);
        return PerceptionOutput {
            next_state: EnemyAiState::Patrol,
            behavior: AiBehaviorTier::Patrol,
            suspicion: next_susp,
            investigate_target: None,
            trigger_label: "Safe Point sanctuary — patrols holding".to_string(),
        };
    }

    let (base_sight, attack_range, fov_half_rad) = match input.kind {
        EnemyKind::Stalker => (14.5_f32, 2.3_f32, 1.12_f32),
        EnemyKind::Watcher => (17.5_f32, 9.5_f32, 1.25_f32),
        EnemyKind::Hollow => (13.5_f32, 2.6_f32, 1.05_f32),
        EnemyKind::Guardian => (16.5_f32, 3.2_f32, 1.18_f32),
    };

    let weather_sight_mul = match input.weather {
        WeatherKind::ClearDusk => 1.0,
        WeatherKind::LightRain => 0.88,
        WeatherKind::AshFog => 0.72,
        WeatherKind::EchoStorm => 0.82,
    };
    let weather_sound_mul = match input.weather {
        WeatherKind::ClearDusk => 1.0,
        WeatherKind::LightRain => 0.82,
        WeatherKind::AshFog => 0.95,
        WeatherKind::EchoStorm => 0.72,
    };

    let dist_to_player = (input.player_x - input.enemy_x).hypot(input.player_z - input.enemy_z);
    let los_blocked = is_line_of_sight_blocked(
        input.enemy_x,
        input.enemy_z,
        input.player_x,
        input.player_z,
        &input.occluders,
    );
    let in_fov = is_within_fov(
        input.enemy_x,
        input.enemy_z,
        input.enemy_yaw,
        input.player_x,
        input.player_z,
        fov_half_rad,
    );

    let mut effective_sight = base_sight * weather_sight_mul;
    if input.player_crouching {
        effective_sight *= 0.62;
    }
    if input.player_hidden_in_cover {
        effective_sight *= 0.40;
    }
    if input.player_flashlight_on {
        effective_sight *= 1.32;
    }

    let can_see_player = !los_blocked && in_fov && dist_to_player <= effective_sight;
    let senses_echo = input.player_echo_active
        && dist_to_player <= if input.kind == EnemyKind::Hollow { 16.0 } else { 11.5 };

    // Evaluate loudest audible environmental sound event
    let mut best_sound: Option<(&EnvironmentalSoundEvent, f32)> = None;
    for ev in &input.sound_events {
        if ev.remaining <= 0.0 {
            continue;
        }
        let d = (ev.x - input.enemy_x).hypot(ev.z - input.enemy_z);
        let eff_r = ev.radius * weather_sound_mul;
        if d <= eff_r {
            let score = (1.0 - d / eff_r.max(0.1)) * ev.loudness;
            if best_sound.map_or(true, |(_, best)| score > best) {
                best_sound = Some((ev, score));
            }
        }
    }

    // Immediate visual or close-range aggressive lock
    if can_see_player || senses_echo {
        let next_susp = (input.suspicion + 85.0 * input.dt).min(100.0);
        let next_state = if dist_to_player <= attack_range && input.can_acquire_attack_token {
            EnemyAiState::Telegraph
        } else {
            EnemyAiState::Chase
        };
        let label = if senses_echo && !can_see_player {
            "Sensed Echo resonance signature"
        } else if input.player_flashlight_on {
            "Visual contact (flashlight beam)"
        } else {
            "Direct visual contact"
        };
        return PerceptionOutput {
            next_state,
            behavior: map_ai_state_to_behavior(next_state),
            suspicion: next_susp,
            investigate_target: Some((input.player_x, input.player_z)),
            trigger_label: label.to_string(),
        };
    }

    // Heard an environmental sound -> Investigate sound origin
    if let Some((sound, score)) = best_sound {
        let next_susp = (input.suspicion + (36.0 + score * 42.0) * input.dt).min(95.0);
        let label = match sound.kind {
            EnvironmentalSoundKind::Gunshot => "Investigating gunshot report",
            EnvironmentalSoundKind::Decoy => "Investigating Echo decoy lure",
            EnvironmentalSoundKind::PhysicsImpact => "Investigating knocked debris",
            EnvironmentalSoundKind::Footstep => "Investigating sprinting footsteps",
            EnvironmentalSoundKind::EchoPulse => "Investigating Echo pulse ripple",
        };
        return PerceptionOutput {
            next_state: EnemyAiState::Investigate,
            behavior: AiBehaviorTier::Investigate,
            suspicion: next_susp,
            investigate_target: Some((sound.x, sound.z)),
            trigger_label: label.to_string(),
        };
    }

    // Continue searching last known area before decaying back to Patrol
    if input.has_last_known_pos && input.search_timer > 0.0 {
        let next_susp = (input.suspicion - 12.0 * input.dt).max(20.0);
        return PerceptionOutput {
            next_state: EnemyAiState::Search,
            behavior: AiBehaviorTier::Investigate,
            suspicion: next_susp,
            investigate_target: None,
            trigger_label: "Sweeping last known coordinates".to_string(),
        };
    }

    let next_susp = (input.suspicion - 18.0 * input.dt).max(0.0);
    PerceptionOutput {
        next_state: EnemyAiState::Patrol,
        behavior: AiBehaviorTier::Patrol,
        suspicion: next_susp,
        investigate_target: None,
        trigger_label: "Patrolling sector".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn base_input() -> PerceptionInput {
        PerceptionInput {
            kind: EnemyKind::Stalker,
            current_state: EnemyAiState::Patrol,
            enemy_x: 0.0,
            enemy_z: 0.0,
            enemy_yaw: 0.0, // facing -Z
            player_x: 0.0,
            player_z: -8.0,
            player_crouching: false,
            player_sprinting: false,
            player_flashlight_on: false,
            player_echo_active: false,
            player_in_safe_point: false,
            player_hidden_in_cover: false,
            can_acquire_attack_token: true,
            suspicion: 0.0,
            search_timer: 0.0,
            has_last_known_pos: false,
            dt: 0.1,
            weather: WeatherKind::ClearDusk,
            occluders: vec![],
            sound_events: vec![],
        }
    }

    #[test]
    fn wall_blocks_visual_detection_keeping_patrol() {
        let mut inp = base_input();
        inp.occluders.push(Aabb2D {
            min_x: -2.0,
            max_x: 2.0,
            min_z: -5.0,
            max_z: -3.5,
            active: true,
        });
        let out = evaluate_perception(&inp);
        assert_eq!(out.behavior, AiBehaviorTier::Patrol);
    }

    #[test]
    fn environmental_sound_triggers_investigate() {
        let mut inp = base_input();
        inp.player_z = 20.0; // out of sight behind enemy
        inp.sound_events.push(EnvironmentalSoundEvent {
            id: "snd_1".to_string(),
            kind: EnvironmentalSoundKind::PhysicsImpact,
            x: 4.0,
            z: 3.0,
            radius: 16.0,
            loudness: 0.9,
            remaining: 3.0,
        });
        let out = evaluate_perception(&inp);
        assert_eq!(out.behavior, AiBehaviorTier::Investigate);
        assert_eq!(out.investigate_target, Some((4.0, 3.0)));
    }

    #[test]
    fn clear_sight_transitions_to_aggressive() {
        let inp = base_input();
        let out = evaluate_perception(&inp);
        assert_eq!(out.behavior, AiBehaviorTier::Aggressive);
        assert_eq!(out.next_state, EnemyAiState::Chase);
    }
}
