//! Persistent Echo World-Alteration System.
//!
//! Interacting with past-memory anchors permanently reshapes the present world
//! (opening sealed bulkheads, restoring collapsed bridges, rerouting sector power,
//! and unlocking underground tunnel shortcuts) and serializes cleanly for saves.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EchoAlterationId {
    ArmoryBulkhead,
    SkybridgeSpan,
    PowerGrid,
    TunnelBypass,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EchoAlterationRecord {
    pub id: EchoAlterationId,
    pub title: String,
    pub past_action: String,
    pub present_effect: String,
    pub applied_at_sec: f32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct EchoWorldState {
    pub armory_bulkhead_opened: bool,
    pub bridge_restored: bool,
    pub power_rerouted: bool,
    pub tunnel_gate_unlocked: bool,
    pub ledger: Vec<EchoAlterationRecord>,
}

impl EchoWorldState {
    pub fn new() -> Self {
        Self::default()
    }

    /// Applies a permanent past-memory alteration into the present world timeline.
    /// Returns `true` if newly applied, or `false` if already present (idempotent).
    pub fn apply_alteration(&mut self, id: EchoAlterationId, elapsed_sec: f32) -> bool {
        if self.ledger.iter().any(|r| r.id == id) {
            return false;
        }

        let (title, past_action, present_effect) = match id {
            EchoAlterationId::ArmoryBulkhead => {
                self.armory_bulkhead_opened = true;
                (
                    "Sector 07 Armory Bulkhead",
                    "Reversed the 2189 magnetic containment latch inside a past memory.",
                    "Bulkhead door permanently retracted in the present, exposing the Plasma Blade.",
                )
            }
            EchoAlterationId::SkybridgeSpan => {
                self.bridge_restored = true;
                (
                    "Overpass Skybridge Span",
                    "Stabilized pre-collapse magnetic lock bolts at the past bridge anchor.",
                    "Collapsed overpass permanently bridged for direct high-ground Spire approach.",
                )
            }
            EchoAlterationId::PowerGrid => {
                self.power_rerouted = true;
                (
                    "Sector Power Grid Reroute",
                    "Redirected backup fusion bus breakers during the evacuation echo.",
                    "Safehouse sanctuaries recharge +35% faster and Spire Vault conduits stay lit.",
                )
            }
            EchoAlterationId::TunnelBypass => {
                self.tunnel_gate_unlocked = true;
                (
                    "East Tunnel Bypass Gate",
                    "Overrode the emergency floodgate interlock in Dr. Anya's memory echo.",
                    "Maintenance tunnel shortcut remains permanently open in the present.",
                )
            }
        };

        self.ledger.push(EchoAlterationRecord {
            id,
            title: title.to_string(),
            past_action: past_action.to_string(),
            present_effect: present_effect.to_string(),
            applied_at_sec: elapsed_sec,
        });
        true
    }

    pub fn is_applied(&self, id: EchoAlterationId) -> bool {
        self.ledger.iter().any(|r| r.id == id)
    }

    pub fn to_json(&self) -> Result<String, serde_json::Error> {
        serde_json::to_string(self)
    }

    pub fn from_json(data: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(data)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn alterations_persist_idempotently_across_serialization() {
        let mut world = EchoWorldState::new();
        assert!(world.apply_alteration(EchoAlterationId::SkybridgeSpan, 42.5));
        assert!(!world.apply_alteration(EchoAlterationId::SkybridgeSpan, 50.0));
        assert!(world.apply_alteration(EchoAlterationId::ArmoryBulkhead, 61.0));
        assert!(world.bridge_restored);
        assert!(world.armory_bulkhead_opened);

        let json = world.to_json().expect("serialize echo world");
        let restored = EchoWorldState::from_json(&json).expect("deserialize echo world");
        assert_eq!(restored.ledger.len(), 2);
        assert!(restored.is_applied(EchoAlterationId::SkybridgeSpan));
        assert!(restored.is_applied(EchoAlterationId::ArmoryBulkhead));
    }
}
