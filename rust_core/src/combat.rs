//! Fair Combat Mitigation, Kill Rewards, and Weapon Stat Upgrades
//! (Damage, Range, Durability) matching `/src/game/rules.ts`.

use serde::{Deserialize, Serialize};

use crate::locomotion::{EnemyKind, WeaponId};

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct WeaponUpgradeLevels {
    pub damage: u8,
    pub range: u8,
    pub durability: u8,
}

impl Default for WeaponUpgradeLevels {
    fn default() -> Self {
        Self {
            damage: 0,
            range: 0,
            durability: 0,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct MitigatedDamageResult {
    pub next_health: f32,
    pub applied_damage: f32,
    pub triggered_iframes: bool,
    pub grit_saved: bool,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct EnemyKillReward {
    pub combat_points: u32,
    pub ammo_drop: u32,
    pub scrap_drop: u32,
    pub crystal_drop: u32,
}

/// Applies fair combat mitigation: post-hit invulnerability frames, maximum single-hit
/// cap (30% of max HP), and last-stand grit survival if player starts above 18 HP.
pub fn apply_mitigated_player_damage(
    current_health: f32,
    max_health: f32,
    raw_damage: f32,
    iframes_active: bool,
) -> MitigatedDamageResult {
    if iframes_active || raw_damage <= 0.0 {
        return MitigatedDamageResult {
            next_health: current_health,
            applied_damage: 0.0,
            triggered_iframes: false,
            grit_saved: false,
        };
    }

    let max_single_hit = (max_health * 0.30).max(10.0);
    let capped = raw_damage.min(max_single_hit);
    let mut next_health = (current_health - capped).max(0.0);
    let mut grit_saved = false;

    if current_health > 18.0 && next_health <= 0.0 {
        next_health = 1.0;
        grit_saved = true;
    }

    MitigatedDamageResult {
        next_health,
        applied_damage: (current_health - next_health).max(0.0),
        triggered_iframes: true,
        grit_saved,
    }
}

pub fn compute_enemy_kill_reward(kind: EnemyKind) -> EnemyKillReward {
    match kind {
        EnemyKind::Stalker => EnemyKillReward {
            combat_points: 35,
            ammo_drop: 6,
            scrap_drop: 2,
            crystal_drop: 0,
        },
        EnemyKind::Watcher => EnemyKillReward {
            combat_points: 45,
            ammo_drop: 9,
            scrap_drop: 2,
            crystal_drop: 1,
        },
        EnemyKind::Hollow => EnemyKillReward {
            combat_points: 50,
            ammo_drop: 7,
            scrap_drop: 1,
            crystal_drop: 1,
        },
        EnemyKind::Guardian => EnemyKillReward {
            combat_points: 160,
            ammo_drop: 18,
            scrap_drop: 5,
            crystal_drop: 3,
        },
    }
}

pub fn compute_weapon_stats(weapon: WeaponId, lv: WeaponUpgradeLevels) -> (f32, f32, f32) {
    let (base_dmg, base_range, base_dur) = match weapon {
        WeaponId::Crowbar => (22.0, 2.7, 100.0),
        WeaponId::PulsePistol => (28.0, 24.0, 110.0),
        WeaponId::PlasmaBlade => (38.0, 3.2, 120.0),
        WeaponId::ArcRifle => (46.0, 34.0, 125.0),
    };
    let damage = base_dmg * (1.0 + 0.22 * f32::from(lv.damage));
    let range = base_range * (1.0 + 0.16 * f32::from(lv.range));
    let durability = base_dur + 35.0 * f32::from(lv.durability);
    (damage, range, durability)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn single_hit_cannot_one_shot_healthy_player() {
        let res = apply_mitigated_player_damage(100.0, 100.0, 95.0, false);
        assert!(res.applied_damage <= 30.0);
        assert!(res.next_health >= 70.0);
        assert!(res.triggered_iframes);
    }

    #[test]
    fn weapon_upgrades_scale_damage_range_and_durability() {
        let base = compute_weapon_stats(WeaponId::ArcRifle, WeaponUpgradeLevels::default());
        let up = compute_weapon_stats(
            WeaponId::ArcRifle,
            WeaponUpgradeLevels {
                damage: 2,
                range: 2,
                durability: 2,
            },
        );
        assert!(up.0 > base.0 * 1.4);
        assert!(up.1 > base.1 * 1.3);
        assert!(up.2 >= base.2 + 70.0);
    }
}
