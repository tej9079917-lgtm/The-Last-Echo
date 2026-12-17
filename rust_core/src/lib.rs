//! `the_last_echo_core` — Rust Core Simulation & Kinematics Engine for *The Last Echo*.
//!
//! Compiles as:
//! - A native Rust library (`rlib`) for desktop/mobile Rust engines (Bevy / wgpu / Fyrox)
//! - A WebAssembly module (`cdylib` with `--features wasm`) callable directly from Three.js

pub mod ai;
pub mod combat;
pub mod echo_world;
pub mod locomotion;

pub use ai::{
    evaluate_perception, is_line_of_sight_blocked, is_within_fov, map_ai_state_to_behavior,
    Aabb2D, AiBehaviorTier, EnvironmentalSoundEvent, EnvironmentalSoundKind, PerceptionInput,
    PerceptionOutput, WeatherKind,
};
pub use combat::{
    apply_mitigated_player_damage, compute_enemy_kill_reward, compute_weapon_stats,
    EnemyKillReward, MitigatedDamageResult, WeaponUpgradeLevels,
};
pub use echo_world::{EchoAlterationId, EchoAlterationRecord, EchoWorldState};
pub use locomotion::{
    solve_bot_locomotion, solve_human_locomotion, BotLocomotionInput, BotPoseTargets, EnemyAiState,
    EnemyKind, HumanLocomotionInput, HumanPoseTargets, WeaponId, WeaponKind,
};

#[cfg(feature = "wasm")]
use wasm_bindgen::prelude::*;

#[cfg(feature = "wasm")]
#[wasm_bindgen]
pub fn wasm_solve_human_locomotion(input_json: &str) -> Result<String, JsValue> {
    let input: HumanLocomotionInput =
        serde_json::from_str(input_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let pose = solve_human_locomotion(&input);
    serde_json::to_string(&pose).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[cfg(feature = "wasm")]
#[wasm_bindgen]
pub fn wasm_solve_bot_locomotion(input_json: &str) -> Result<String, JsValue> {
    let input: BotLocomotionInput =
        serde_json::from_str(input_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let pose = solve_bot_locomotion(&input);
    serde_json::to_string(&pose).map_err(|e| JsValue::from_str(&e.to_string()))
}

#[cfg(feature = "wasm")]
#[wasm_bindgen]
pub fn wasm_evaluate_perception(input_json: &str) -> Result<String, JsValue> {
    let input: PerceptionInput =
        serde_json::from_str(input_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let output = evaluate_perception(&input);
    serde_json::to_string(&output).map_err(|e| JsValue::from_str(&e.to_string()))
}
