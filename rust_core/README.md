# `the_last_echo_core` — Rust Engine Core

Complete Rust 2021 core simulation crate for **The Last Echo** (`rlib` + WebAssembly `cdylib`).

## Modules
- `src/locomotion.rs` — Procedural articulated human kinematics (weighted stride bounce, hip roll/yaw, turn/strafe banking, hip/knee/ankle flexion, guard stance, weapon recoil) and archetype-specific bot locomotion (Stalker gallop & pounce crouch, Watcher aerial hover banking & eye sweep, Guardian bipedal stride & overhead slam, Hollow spectral reach).
- `src/ai.rs` — Distinct `Patrol`, `Investigate`, and `Aggressive` enemy AI state machine using directional FOV cones, 2D AABB line-of-sight occlusion, weather acoustic masking, and environmental sound events.
- `src/echo_world.rs` — Persistent Echo memory alteration state & timeline ledger (`ArmoryBulkhead`, `SkybridgeSpan`, `PowerGrid`, `TunnelBypass`) with JSON serialization.
- `src/combat.rs` — Fair damage mitigation (I-frames, 30% max single-hit cap, grit survival), enemy kill rewards, and Damage/Range/Durability weapon upgrades.

## Building & Testing Locally

Run all Rust unit tests:
```bash
cd rust_core
cargo test
```

Build WebAssembly package for the browser frontend:
```bash
cd rust_core
wasm-pack build --target web --features wasm
```
