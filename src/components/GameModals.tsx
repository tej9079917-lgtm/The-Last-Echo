import React, { useEffect, useState } from 'react';
import {
  ACTION_LABELS,
  CRAFTING_RECIPES,
  DEFAULT_KEY_BINDINGS,
  ITEM_DEFS,
  MARCUS_DIALOGUE_CHOICES,
  MAX_WEAPON_UPGRADE_LEVEL,
  STORY_LOGS,
  WEATHER_LABELS,
  WEAPON_DEFS,
  WEAPON_ORDER,
  canCraftRecipe,
  canUpgradeWeapon,
  computeWeaponCooldown,
  computeWeaponDamage,
  formatKeyCode,
  getContextualHelp,
  getInventoryCount,
  getWeaponUpgradeCost,
  rebindKeyAction,
  resolveEndingOutcome,
} from '../game/rules';
import type {
  BindableAction,
  EndingId,
  GameSettings,
  HudSnapshot,
  ItemId,
  MemoryAlterationChoice,
  QualityPreset,
  WeaponId,
  WeatherKind,
} from '../game/types';

/* ============================================================================
 * 1. SECTOR 07 BLAST DOOR KEYPAD MODAL
 * ========================================================================== */
interface KeypadModalProps {
  powerRestored: boolean;
  discoveredCode: boolean;
  onSubmit: (code: string) => { unlocked: boolean; reason: string };
  onClose: () => void;
}

export const KeypadModal: React.FC<KeypadModalProps> = ({
  powerRestored,
  discoveredCode,
  onSubmit,
  onClose,
}) => {
  const [digits, setDigits] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const pressDigit = (d: string) => {
    setError(false);
    setFeedback(null);
    setDigits((prev) => (prev.length < 4 ? prev + d : prev));
  };

  const handleConfirm = () => {
    const res = onSubmit(digits);
    setFeedback(res.reason);
    setError(!res.unlocked);
    if (res.unlocked) {
      window.setTimeout(() => onClose(), 550);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (/^[0-9]$/.test(e.key)) {
        pressDigit(e.key);
      } else if (e.key === 'Backspace') {
        setDigits((p) => p.slice(0, -1));
      } else if (e.key === 'Enter' && digits.length === 4) {
        handleConfirm();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [digits]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06080b]/82 p-4">
      <div
        role="dialog"
        aria-label="Sector 07 Blast Door Keypad"
        className="w-full max-w-sm bg-[#10151c] border border-white/15 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-lg font-semibold tracking-wider text-[#eef4f9]">
            Sector 07 Seal
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Keypad"
            className="text-xs uppercase tracking-wider text-[#8d9fae] hover:text-white px-2 py-1 cursor-pointer"
          >
            Close
          </button>
        </div>

        <div className="text-xs mb-3 flex items-center justify-between text-[#9fb1c4]">
          <span>Auxiliary Power</span>
          <span className={powerRestored ? 'text-[#5eead4] font-semibold' : 'text-[#f87171] font-semibold'}>
            {powerRestored ? 'Online' : 'Offline — Use Resonance [3]'}
          </span>
        </div>

        <div className="bg-[#090c10] border border-white/12 py-3.5 px-4 mb-4 text-center font-mono-num text-2xl tracking-[0.45em] text-[#5eead4]">
          {digits.padEnd(4, '·')}
        </div>

        {discoveredCode && (
          <div className="text-xs text-[#5eead4] mb-3 text-center">
            Recovered from Dr. Anya’s Memory: <span className="font-mono-num font-bold">0742</span>
          </div>
        )}

        {feedback && (
          <div className={`text-xs mb-3 text-center ${error ? 'text-[#f87171]' : 'text-[#5eead4]'}`}>
            {feedback}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2 mb-4">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Enter'].map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                if (key === 'Clear') {
                  setDigits('');
                  setFeedback(null);
                } else if (key === 'Enter') {
                  handleConfirm();
                } else {
                  pressDigit(key);
                }
              }}
              className={`py-3 text-sm font-mono-num font-semibold border transition-colors cursor-pointer ${
                key === 'Enter'
                  ? 'bg-[#e09f3e] text-[#0a0d11] border-[#e09f3e] hover:bg-[#ebb157]'
                  : 'bg-[#171f29] text-[#eef4f9] border-white/10 hover:bg-[#222d3b]'
              }`}
            >
              {key}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. INVENTORY, FIELD CRAFTING & WEAPON UPGRADE WORKBENCH MODAL
 * ========================================================================== */
interface InventoryModalProps {
  hud: HudSnapshot;
  onUseItem: (itemId: ItemId) => void;
  onCraft: (recipeId: string) => void;
  onUpgradeWeapon: (weaponId: WeaponId) => void;
  onClose: () => void;
}

export const InventoryModal: React.FC<InventoryModalProps> = ({
  hud,
  onUseItem,
  onCraft,
  onUpgradeWeapon,
  onClose,
}) => {
  const [tab, setTab] = useState<'supplies' | 'workbench'>('supplies');
  const usedSlots = getInventoryCount(hud.inventory);
  const ownedEntries = (Object.entries(hud.inventory) as Array<[ItemId, number]>).filter(([, q]) => q > 0);
  const scrapCount = hud.inventory.metal_scrap ?? 0;
  const crystalCount = hud.inventory.energy_crystal ?? 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06080b]/82 p-4">
      <div
        role="dialog"
        aria-label="Backpack, Crafting and Weapon Workbench"
        className="w-full max-w-3xl max-h-[86vh] overflow-y-auto bg-[#10151c] border border-white/15 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-wider text-[#eef4f9]">
              Field Pack & Workbench
            </h2>
            <div className="text-xs text-[#8d9fae] mt-0.5 font-mono-num">
              Capacity {usedSlots} / {hud.backpackCapacity} · Pulse Cells {hud.ammo} · Scrap {scrapCount} · Crystals {crystalCount}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-[#eef4f9] bg-[#1a222d] hover:bg-[#24303f] border border-white/12 cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="flex items-center gap-1 bg-[#0b0f14] p-1 border border-white/10 mb-5">
          <button
            type="button"
            onClick={() => setTab('supplies')}
            className={`flex-1 py-2 text-xs font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
              tab === 'supplies' ? 'bg-[#e09f3e] text-[#0a0d11]' : 'text-[#9fb1c4] hover:text-white'
            }`}
          >
            Supplies & Field Crafting
          </button>
          <button
            type="button"
            onClick={() => setTab('workbench')}
            className={`flex-1 py-2 text-xs font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
              tab === 'workbench' ? 'bg-[#5eead4] text-[#091217]' : 'text-[#9fb1c4] hover:text-white'
            }`}
          >
            Weapon Upgrade Workbench
          </button>
        </div>

        {tab === 'supplies' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9fb1c4] mb-3">
                Carried Supplies
              </h3>
              {ownedEntries.length === 0 ? (
                <div className="text-sm text-[#7b8d9e] py-6 border border-white/8 text-center">
                  Backpack empty. Explore Sector 07 and the Forgotten City to scavenge materials.
                </div>
              ) : (
                <div className="space-y-2">
                  {ownedEntries.map(([itemId, qty]) => {
                    const def = ITEM_DEFS[itemId];
                    return (
                      <div
                        key={itemId}
                        className="flex items-center justify-between gap-3 p-3 bg-[#151c25] border border-white/8"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#eef4f9] flex items-center gap-2">
                            <span className="truncate">{def.name}</span>
                            <span className="font-mono-num text-xs text-[#5eead4]">x{qty}</span>
                          </div>
                          <div className="text-xs text-[#8d9fae] mt-0.5">{def.description}</div>
                        </div>
                        {def.usable && (
                          <button
                            type="button"
                            onClick={() => onUseItem(itemId)}
                            className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider bg-[#e09f3e] text-[#0b0e12] hover:bg-[#ebb157] cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {itemId === 'noise_distraction' ? 'Throw' : 'Use'}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9fb1c4] mb-3">
                Field Crafting
              </h3>
              <div className="space-y-2.5">
                {CRAFTING_RECIPES.map((recipe) => {
                  const alreadyUnlocked =
                    Boolean(recipe.unlockWeapon) && hud.unlockedWeapons.includes(recipe.unlockWeapon!);
                  const craftable = canCraftRecipe(
                    hud.inventory,
                    recipe,
                    hud.backpackCapacity,
                    hud.unlockedWeapons,
                  );
                  return (
                    <div
                      key={recipe.id}
                      className="p-3 bg-[#151c25] border border-white/8 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#eef4f9]">{recipe.name}</div>
                        <div className="text-xs text-[#8d9fae] mt-0.5">{recipe.description}</div>
                        <div className="text-[11px] font-mono-num text-[#9fb1c4] mt-1.5 flex flex-wrap gap-x-2.5">
                          {recipe.ingredients.map((ing) => {
                            const have = hud.inventory[ing.itemId] ?? 0;
                            const enough = have >= ing.qty;
                            return (
                              <span key={ing.itemId} className={enough ? 'text-[#5eead4]' : 'text-[#94a3b8]'}>
                                {ITEM_DEFS[ing.itemId].name} {have}/{ing.qty}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!craftable}
                        onClick={() => onCraft(recipe.id)}
                        className={`px-3.5 py-2 text-xs font-semibold uppercase tracking-wider whitespace-nowrap shrink-0 ${
                          craftable
                            ? 'bg-[#5eead4] text-[#091217] hover:bg-[#7ff1df] cursor-pointer'
                            : 'bg-[#1c242e] text-[#64748b] cursor-not-allowed'
                        }`}
                      >
                        {alreadyUnlocked ? 'Owned' : 'Craft'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-3.5 bg-[#141c26] border border-[#5eead4]/25 flex flex-wrap items-center justify-between gap-2 text-xs text-[#cbd5e1]">
              <span>
                Spend salvaged <strong className="text-[#eef4f9]">Alloy Scrap</strong> and{' '}
                <strong className="text-[#5eead4]">Resonance Crystals</strong> to boost weapon damage (+22%/tier), attack speed (+10%/tier), and ranged Pulse Cell capacity.
              </span>
              <span className="font-mono-num text-[#5eead4] shrink-0">
                Available: Scrap {scrapCount} · Crystals {crystalCount}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {WEAPON_ORDER.map((wid) => {
                const def = WEAPON_DEFS[wid];
                const unlocked = hud.unlockedWeapons.includes(wid);
                const level = hud.weaponUpgrades[wid] ?? 0;
                const maxed = level >= MAX_WEAPON_UPGRADE_LEVEL;
                const cost = getWeaponUpgradeCost(level);
                const upgradable = canUpgradeWeapon(
                  hud.inventory,
                  wid,
                  hud.unlockedWeapons,
                  hud.weaponUpgrades,
                );
                const curDmg = computeWeaponDamage(wid, 'stalker', level);
                const nextDmg = maxed ? curDmg : computeWeaponDamage(wid, 'stalker', level + 1);
                const curCd = computeWeaponCooldown(wid, level);
                const nextCd = maxed ? curCd : computeWeaponCooldown(wid, level + 1);

                return (
                  <div
                    key={wid}
                    className={`p-4 border flex flex-col justify-between gap-3 ${
                      unlocked ? 'bg-[#151c25] border-white/12' : 'bg-[#10151c] border-white/6 opacity-70'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="inline-block w-2 h-2 shrink-0"
                            style={{ backgroundColor: def.accentColor }}
                          />
                          <span className="text-sm font-semibold text-[#eef4f9] truncate">{def.name}</span>
                        </div>
                        <span className="font-mono-num text-xs font-bold px-2 py-0.5 bg-[#0b1016] border border-white/10 text-[#5eead4] shrink-0">
                          Lv {level} / {MAX_WEAPON_UPGRADE_LEVEL}
                        </span>
                      </div>
                      <div className="text-xs text-[#8d9fae] mt-1">{def.role}</div>

                      <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-white/8 text-[11px] font-mono-num">
                        <div>
                          <div className="text-[#8d9fae] uppercase text-[10px]">Damage</div>
                          <div className="text-[#eef4f9] font-semibold">
                            {curDmg}
                            {!maxed && <span className="text-[#5eead4]"> → {nextDmg}</span>}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#8d9fae] uppercase text-[10px]">Cycle Time</div>
                          <div className="text-[#eef4f9] font-semibold">
                            {curCd.toFixed(2)}s
                            {!maxed && <span className="text-[#5eead4]"> → {nextCd.toFixed(2)}s</span>}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/8">
                      {!unlocked ? (
                        <span className="text-[11px] text-[#7b8d9e]">Unlock in Sector 07 or Forgotten City</span>
                      ) : maxed ? (
                        <span className="text-[11px] font-semibold text-[#e09f3e]">Maximum Resonance Calibration</span>
                      ) : (
                        <div className="text-[11px] font-mono-num flex flex-wrap gap-x-2.5">
                          <span className={scrapCount >= cost.metal_scrap ? 'text-[#5eead4]' : 'text-[#94a3b8]'}>
                            Scrap {scrapCount}/{cost.metal_scrap}
                          </span>
                          {cost.energy_crystal > 0 && (
                            <span
                              className={crystalCount >= cost.energy_crystal ? 'text-[#5eead4]' : 'text-[#94a3b8]'}
                            >
                              Crystal {crystalCount}/{cost.energy_crystal}
                            </span>
                          )}
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!upgradable}
                        onClick={() => onUpgradeWeapon(wid)}
                        className={`px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider whitespace-nowrap shrink-0 ${
                          upgradable
                            ? 'bg-[#e09f3e] text-[#0a0d11] hover:bg-[#ebb157] cursor-pointer'
                            : 'bg-[#1c242e] text-[#64748b] cursor-not-allowed'
                        }`}
                      >
                        {!unlocked ? 'Locked' : maxed ? 'Maxed' : 'Upgrade'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. HELP, MISSION HINTS & STORY ARCHIVE JOURNAL MODAL (H)
 * ========================================================================== */
interface HelpJournalModalProps {
  hud: HudSnapshot;
  settings: GameSettings;
  onSpeakLog: (logId: string) => void;
  onOpenKeybinds: () => void;
  onClose: () => void;
}

const DOSSIERS = [
  {
    name: 'Subject 07 (You)',
    role: 'Awakened Explorer · Co-Author of Echo',
    bio: 'Revived from Sector 07 cryo-stasis with severe memory loss. Equipped with the neural Echo Gauntlet capable of reconstructing past events and synchronizing fused machinery.',
  },
  {
    name: 'Dr. Anya Rostova',
    role: 'Lead Echo Researcher · Sector 07',
    bio: 'Sealed Subject 07 inside the cryo-bay to keep the Architect from erasing his memories. Left behind Echo Trace footprints and the clearance code inside the East Observation Bay.',
  },
  {
    name: 'Marcus',
    role: 'Surface Survivor · West Courtyard Camp',
    bio: 'Scavenges the reclaimed Forgotten City by campfire light. Knows how the Stalkers and Watchers hunt, and remembers the military weapons cache near the East Arcade.',
  },
  {
    name: 'Eve',
    role: 'Memory Echo · Ruined Apartments & Act 2 Vault',
    bio: 'A young girl’s lingering Echo seen near the west residential block and inside the Zero-Point Vault. Her whisper—"You promised you would come back"—hints at Subject 07’s life before Day Zero.',
  },
  {
    name: 'The Architect',
    role: 'Overseer of Project Zero Point',
    bio: 'Maintains the global consciousness archive from the Broadcast Spire and Echo Core Vault. Believes humanity could only survive extinction by leaving the physical world behind.',
  },
];

export const HelpJournalModal: React.FC<HelpJournalModalProps> = ({
  hud,
  settings,
  onSpeakLog,
  onOpenKeybinds,
  onClose,
}) => {
  const [tab, setTab] = useState<'help' | 'story' | 'controls'>('help');
  const [showSpoiler, setShowSpoiler] = useState(false);
  const guide = getContextualHelp(hud.missionStage, hud.worldFlags);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.code === settings.keyBindings.journal) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, settings.keyBindings.journal]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06080b]/84 p-4">
      <div
        role="dialog"
        aria-label="Help and Story Journal"
        className="w-full max-w-3xl max-h-[86vh] overflow-y-auto bg-[#10151c] border border-white/15 p-6 shadow-2xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-semibold tracking-wider text-[#eef4f9]">
              Help & Story Journal
            </h2>
            <div className="text-xs text-[#8d9fae] mt-0.5">
              Mission guidance, recovered 2189 story logs, character dossiers, and weapon intel
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-semibold uppercase tracking-wider text-[#eef4f9] bg-[#1a222d] hover:bg-[#24303f] border border-white/12 cursor-pointer"
          >
            Close
          </button>
        </div>

        {/* Modal Tabs */}
        <div className="flex items-center gap-1 bg-[#0b0f14] p-1 border border-white/10 mb-5">
          {[
            { id: 'help' as const, label: 'Mission Help & Weapons' },
            {
              id: 'story' as const,
              label: `Story & Logs (${hud.worldFlags.discoveredLogIds.length}/${STORY_LOGS.length})`,
            },
            { id: 'controls' as const, label: 'Windows Keybindings' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex-1 py-2 text-xs font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                tab === t.id ? 'bg-[#e09f3e] text-[#0a0d11]' : 'text-[#9fb1c4] hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'help' && (
          <div className="space-y-5">
            {/* Context-Aware Mission Walkthrough */}
            <div className="p-4 bg-[#141c26] border border-[#5eead4]/30">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#5eead4] mb-1">
                Current Objective Guidance
              </div>
              <h3 className="text-base font-semibold text-[#eef4f9] mb-3">{guide.title}</h3>
              <ol className="space-y-2 text-sm text-[#d4dfe9] list-decimal list-inside">
                {guide.steps.map((step, i) => (
                  <li key={i} className="leading-relaxed">
                    {step}
                  </li>
                ))}
              </ol>

              <div className="mt-4 pt-3 border-t border-white/10">
                {!showSpoiler ? (
                  <button
                    type="button"
                    onClick={() => setShowSpoiler(true)}
                    className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wider bg-[#1d2734] hover:bg-[#273547] text-[#e09f3e] border border-[#e09f3e]/40 cursor-pointer"
                  >
                    Reveal Exact Solution / Tip
                  </button>
                ) : (
                  <div className="text-xs text-[#e09f3e] bg-[#1a1610] border border-[#e09f3e]/35 p-3">
                    {guide.spoilerTip}
                  </div>
                )}
              </div>
            </div>

            {/* 4-Weapon Tactical Arsenal Guide */}
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9fb1c4] mb-2.5">
                Weapons & Combat Guide
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {WEAPON_ORDER.map((wid) => {
                  const def = WEAPON_DEFS[wid];
                  const unlocked = hud.unlockedWeapons.includes(wid);
                  return (
                    <div key={wid} className="p-3 bg-[#151c25] border border-white/10">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-[#eef4f9]">{def.name}</span>
                        <span
                          className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5"
                          style={{
                            backgroundColor: unlocked ? 'rgba(94,234,212,0.16)' : 'rgba(148,163,184,0.12)',
                            color: unlocked ? '#5eead4' : '#94a3b8',
                          }}
                        >
                          {unlocked ? 'Unlocked' : 'Find / Craft'}
                        </span>
                      </div>
                      <div className="text-xs text-[#9fb1c4] mt-1">{def.role}</div>
                      <div className="text-[11px] font-mono-num text-[#cbd5e1] mt-1.5">
                        Damage {def.damage} · Range {def.range}m ·{' '}
                        {def.ammoCost > 0 ? `${def.ammoCost} Cell/Shot` : 'No Ammo Cost'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'story' && (
          <div className="space-y-5">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9fb1c4] mb-2.5">
                Recovered Archive Logs ({hud.worldFlags.discoveredLogIds.length}/{STORY_LOGS.length})
              </h3>
              <div className="space-y-2.5">
                {STORY_LOGS.map((log) => {
                  const found = hud.worldFlags.discoveredLogIds.includes(log.id);
                  const regionText =
                    log.region === 'facility'
                      ? 'Sector 07'
                      : log.region === 'echo_vault'
                        ? 'Echo Core Vault'
                        : 'Forgotten City';
                  return (
                    <div
                      key={log.id}
                      className={`p-3.5 border ${
                        found ? 'bg-[#151c25] border-[#5eead4]/30' : 'bg-[#11161e] border-white/8'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-[#eef4f9]">
                          {found ? log.title : `${log.title.split('.')[0]}. Undiscovered Log`}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          {found && (
                            <button
                              type="button"
                              onClick={() => onSpeakLog(log.id)}
                              className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider bg-[#12303c] text-[#5eead4] hover:bg-[#19404f] border border-[#5eead4]/35 cursor-pointer"
                            >
                              Play Voice
                            </button>
                          )}
                          <span className="text-[11px] uppercase tracking-wider text-[#8d9fae]">
                            {regionText}
                          </span>
                        </div>
                      </div>
                      {found ? (
                        <>
                          <div className="text-[11px] text-[#e09f3e] mt-0.5">{log.author}</div>
                          <p className="text-xs text-[#d4dfe9] leading-relaxed mt-2">{log.body}</p>
                        </>
                      ) : (
                        <p className="text-xs text-[#7b8d9e] mt-1">
                          Explore glowing amber data terminals in {regionText} to recover this story record.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9fb1c4] mb-2.5">
                Character Dossiers
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DOSSIERS.map((d) => (
                  <div key={d.name} className="p-3 bg-[#151c25] border border-white/10">
                    <div className="text-sm font-semibold text-[#eef4f9]">{d.name}</div>
                    <div className="text-[11px] text-[#e09f3e] mb-1.5">{d.role}</div>
                    <p className="text-xs text-[#b5c4d3] leading-relaxed">{d.bio}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'controls' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-[#151c25] border border-white/10">
              <div className="text-xs text-[#cbd5e1]">
                Customize any Windows keyboard button for Attack, Jump, Evade Dash, Flashlight, Weapons, and Movement.
              </div>
              <button
                type="button"
                onClick={onOpenKeybinds}
                className="px-4 py-2 text-xs font-semibold uppercase tracking-wider bg-[#e09f3e] text-[#0a0d11] hover:bg-[#ebb157] cursor-pointer whitespace-nowrap"
              >
                Customize Windows Keys
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {(Object.keys(ACTION_LABELS) as BindableAction[]).map((action) => (
                <div
                  key={action}
                  className="flex items-center justify-between px-3 py-2 bg-[#141a23] border border-white/8"
                >
                  <span className="text-[#c5d2df]">{ACTION_LABELS[action]}</span>
                  <span className="font-mono-num font-semibold text-[#5eead4] bg-[#0b1016] px-2 py-0.5 border border-white/10">
                    {formatKeyCode(settings.keyBindings[action])}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. MARCUS BRANCHING DIALOGUE MODAL
 * ========================================================================== */
interface DialogueModalProps {
  hud: HudSnapshot;
  onSelectChoice: (choiceId: string) => { speaker: string; text: string } | null;
  onClose: () => void;
}

export const DialogueModal: React.FC<DialogueModalProps> = ({ hud, onSelectChoice, onClose }) => {
  const [reply, setReply] = useState<{ speaker: string; text: string } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const trustLabel =
    hud.worldFlags.marcusTrust >= 2
      ? 'Allied'
      : hud.worldFlags.marcusTrust >= 1
        ? 'Cautious Trust'
        : hud.worldFlags.marcusTrust < 0
          ? 'Distrustful'
          : 'Guarded';

  return (
    <div className="fixed inset-0 z-30 flex items-end md:items-center justify-center bg-[#06080b]/78 p-4">
      <div
        role="dialog"
        aria-label="Conversation with Marcus"
        className="w-full max-w-xl bg-[#10151c] border border-white/15 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-xs uppercase tracking-[0.18em] text-[#e09f3e] font-semibold">
              Marcus · Survivor
            </div>
            <div className="text-xs text-[#8d9fae] mt-0.5">Relationship: {trustLabel}</div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs uppercase tracking-wider text-[#9fb1c4] hover:text-white px-2.5 py-1 cursor-pointer"
          >
            Leave
          </button>
        </div>

        <p className="text-[15px] leading-relaxed text-[#eef4f9] mb-5">
          {reply
            ? `“${reply.text}”`
            : '“Hold it right there. Nobody walks out of Sector 07 unless the breach seals opened from inside. Who are you—and why are you wearing an Echo gauntlet?”'}
        </p>

        {!reply ? (
          <div className="space-y-2">
            {MARCUS_DIALOGUE_CHOICES.map((c) => {
              const missingItem = c.requiresItem && (hud.inventory[c.requiresItem] ?? 0) <= 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  disabled={Boolean(missingItem)}
                  onClick={() => {
                    const res = onSelectChoice(c.id);
                    if (res) setReply(res);
                  }}
                  className={`w-full text-left p-3.5 border transition-colors ${
                    missingItem
                      ? 'bg-[#141a22] border-white/8 text-[#64748b] cursor-not-allowed'
                      : 'bg-[#171f2a] border-white/12 hover:border-[#e09f3e]/65 text-[#eef4f9] cursor-pointer'
                  }`}
                >
                  <div className="text-sm font-medium">{c.label}</div>
                  {c.effectHint && (
                    <div className="text-xs text-[#8d9fae] mt-0.5">
                      {c.effectHint}
                      {missingItem ? ' (Craft in Bag [Tab])' : ''}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-xs font-semibold uppercase tracking-wider bg-[#e09f3e] text-[#0b0e12] hover:bg-[#ebb157] cursor-pointer"
            >
              Continue Exploring
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. SETTINGS & WINDOWS CUSTOM KEYBINDING MODAL
 * ========================================================================== */
interface SettingsModalProps {
  settings: GameSettings;
  weather: WeatherKind;
  gamepadConnected: boolean;
  initialTab?: 'general' | 'controls';
  onChange: (next: GameSettings) => void;
  onCycleWeather: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  weather,
  gamepadConnected,
  initialTab = 'general',
  onChange,
  onCycleWeather,
  onClose,
}) => {
  const [tab, setTab] = useState<'general' | 'controls'>(initialTab);
  const [listeningAction, setListeningAction] = useState<BindableAction | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!listeningAction) return;
    const onCaptureKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningAction(null);
        return;
      }
      const updatedKeys = rebindKeyAction(settings.keyBindings, listeningAction, e.code);
      onChange({ ...settings, keyBindings: updatedKeys });
      setListeningAction(null);
    };
    window.addEventListener('keydown', onCaptureKey, { capture: true });
    return () => window.removeEventListener('keydown', onCaptureKey, { capture: true });
  }, [listeningAction, settings, onChange]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#06080b]/84 p-4">
      <div
        role="dialog"
        aria-label="Settings and Windows Keybindings"
        className="w-full max-w-xl max-h-[86vh] overflow-y-auto bg-[#10151c] border border-white/15 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-white/10">
          <h2 className="font-display text-xl font-semibold tracking-wider text-[#eef4f9]">
            Settings & Windows Controls
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-xs uppercase tracking-wider text-[#9fb1c4] hover:text-white px-2.5 py-1 cursor-pointer"
          >
            Done
          </button>
        </div>

        {/* Settings Tabs */}
        <div className="flex items-center gap-1 bg-[#0b0f14] p-1 border border-white/10 mb-5">
          <button
            type="button"
            onClick={() => {
              setListeningAction(null);
              setTab('general');
            }}
            className={`flex-1 py-2 text-xs font-semibold uppercase tracking-wider cursor-pointer ${
              tab === 'general' ? 'bg-[#e09f3e] text-[#0a0d11]' : 'text-[#9fb1c4] hover:text-white'
            }`}
          >
            General & Display
          </button>
          <button
            type="button"
            onClick={() => setTab('controls')}
            className={`flex-1 py-2 text-xs font-semibold uppercase tracking-wider cursor-pointer ${
              tab === 'controls' ? 'bg-[#e09f3e] text-[#0a0d11]' : 'text-[#9fb1c4] hover:text-white'
            }`}
          >
            Windows Custom Keys
          </button>
        </div>

        {tab === 'general' ? (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between gap-4">
              <label className="text-[#c5d2df]">Graphics Quality</label>
              <div className="flex items-center gap-1 bg-[#171f29] p-1">
                {(['low', 'medium', 'high'] as QualityPreset[]).map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => onChange({ ...settings, quality: q })}
                    className={`px-3 py-1 text-xs uppercase tracking-wider cursor-pointer ${
                      settings.quality === q
                        ? 'bg-[#e09f3e] text-[#0b0e12] font-semibold'
                        : 'text-[#9fb1c4] hover:text-white'
                    }`}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <label htmlFor="sens-slider" className="text-[#c5d2df]">
                Camera Sensitivity
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="sens-slider"
                  type="range"
                  min="0.5"
                  max="2.0"
                  step="0.1"
                  value={settings.mouseSensitivity}
                  onChange={(e) => onChange({ ...settings, mouseSensitivity: Number(e.target.value) })}
                  className="w-32 accent-[#e09f3e]"
                />
                <span className="font-mono-num text-xs text-[#eef4f9] w-8 text-right">
                  {settings.mouseSensitivity.toFixed(1)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[#c5d2df]">Atmospheric Weather</div>
                <div className="text-[11px] text-[#8d9fae]">Rain cools temperature and boosts stealth</div>
              </div>
              <button
                type="button"
                onClick={onCycleWeather}
                className="px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider bg-[#152430] text-[#5eead4] hover:bg-[#1d3242] border border-[#5eead4]/35 cursor-pointer whitespace-nowrap"
              >
                {WEATHER_LABELS[weather]} · Cycle
              </button>
            </div>

            {[
              { key: 'showWindowsActionBar' as const, label: 'Windows Quick-Action Buttons (HUD)' },
              { key: 'voicedLogs' as const, label: 'Voiced Story Logs (Speech Narration)' },
              { key: 'subtitles' as const, label: 'Dialogue Subtitles' },
              { key: 'invertY' as const, label: 'Invert Look Y-Axis' },
              { key: 'muted' as const, label: 'Mute Audio' },
              { key: 'touchControls' as const, label: 'On-Screen Touch Controls' },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between">
                <span className="text-[#c5d2df]">{item.label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings[item.key]}
                  onClick={() => onChange({ ...settings, [item.key]: !settings[item.key] })}
                  className={`px-3.5 py-1.5 text-xs font-semibold uppercase tracking-wider cursor-pointer ${
                    settings[item.key]
                      ? 'bg-[#5eead4] text-[#091217]'
                      : 'bg-[#1a222d] text-[#8d9fae] border border-white/10'
                  }`}
                >
                  {settings[item.key] ? 'On' : 'Off'}
                </button>
              </div>
            ))}

            <div className="flex items-center justify-between pt-3 border-t border-white/10 text-xs">
              <span className="text-[#9fb1c4]">Controller / Gamepad (Xbox & PlayStation)</span>
              <span className={gamepadConnected ? 'text-[#5eead4] font-semibold' : 'text-[#8d9fae]'}>
                {gamepadConnected ? 'Connected (Plug & Play)' : 'Not Detected — Connect Any Controller'}
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 text-xs text-[#9fb1c4] pb-2 border-b border-white/10">
              <span>
                {listeningAction
                  ? `Press any keyboard key for "${ACTION_LABELS[listeningAction]}" (Esc to cancel)`
                  : 'Click any button below to assign a custom Windows key.'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setListeningAction(null);
                  onChange({ ...settings, keyBindings: { ...DEFAULT_KEY_BINDINGS } });
                }}
                className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider bg-[#1a222d] hover:bg-[#253140] text-[#e09f3e] border border-white/10 cursor-pointer shrink-0"
              >
                Reset Defaults
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(Object.keys(ACTION_LABELS) as BindableAction[]).map((action) => {
                const isListening = listeningAction === action;
                return (
                  <div
                    key={action}
                    className="flex items-center justify-between gap-2 px-3 py-2 bg-[#141b24] border border-white/10"
                  >
                    <span className="text-xs text-[#d4dfe9] truncate">{ACTION_LABELS[action]}</span>
                    <button
                      type="button"
                      onClick={() => setListeningAction(isListening ? null : action)}
                      className={`px-2.5 py-1 text-xs font-mono-num font-semibold border cursor-pointer min-w-[74px] text-center ${
                        isListening
                          ? 'bg-[#e09f3e] text-[#0a0d11] border-[#e09f3e]'
                          : 'bg-[#0b1016] text-[#5eead4] border-white/15 hover:border-[#5eead4]'
                      }`}
                    >
                      {isListening ? 'Press key...' : formatKeyCode(settings.keyBindings[action])}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 6. PAUSE MODAL (Esc / P)
 * ========================================================================== */
interface PauseModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onSave: () => void;
  onOpenJournal: () => void;
  onOpenSettings: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  hud,
  onResume,
  onSave,
  onOpenJournal,
  onOpenSettings,
  onRestart,
  onTitle,
}) => {
  const [savedFlag, setSavedFlag] = useState(false);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06080b]/82 p-4">
      <div
        role="dialog"
        aria-label="Game Paused"
        className="w-full max-w-sm bg-[#10151c] border border-white/15 p-7 shadow-2xl"
      >
        <h2 className="font-display text-2xl font-semibold tracking-wider text-[#eef4f9] mb-1">
          Paused
        </h2>
        <div className="text-xs text-[#8d9fae] mb-5 font-mono-num">
          {hud.region === 'facility'
            ? 'Sector 07'
            : hud.region === 'echo_vault'
              ? 'Act 2 · Echo Core Vault'
              : 'Forgotten City'}{' '}
          · Time {Math.round(hud.elapsedSeconds)}s
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 text-xs font-semibold uppercase tracking-widest bg-[#e09f3e] text-[#0a0d11] hover:bg-[#ebb157] cursor-pointer"
          >
            Resume
          </button>
          <button
            type="button"
            onClick={() => {
              onSave();
              setSavedFlag(true);
            }}
            className="w-full py-2.5 text-xs font-semibold uppercase tracking-widest bg-[#171f2a] text-[#eef4f9] hover:bg-[#222e3d] border border-white/12 cursor-pointer"
          >
            {savedFlag ? 'Saved Locally' : 'Save Progress'}
          </button>
          <button
            type="button"
            onClick={onOpenJournal}
            className="w-full py-2.5 text-xs font-semibold uppercase tracking-widest bg-[#13222b] text-[#5eead4] hover:bg-[#1a2f3b] border border-[#5eead4]/30 cursor-pointer"
          >
            Help & Story Journal
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full py-2.5 text-xs font-medium uppercase tracking-widest bg-[#141b24] text-[#c5d2df] hover:text-white border border-white/10 cursor-pointer"
          >
            Settings & Windows Keys
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 text-xs font-medium uppercase tracking-widest bg-[#141b24] text-[#c5d2df] hover:text-white border border-white/10 cursor-pointer"
          >
            Restart Prototype
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2.5 text-xs font-medium uppercase tracking-widest text-[#8d9fae] hover:text-white cursor-pointer"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 7. CAUSE & EFFECT ECHO MEMORY ALTERATION MODAL
 * ========================================================================== */
interface MemoryAlterationModalProps {
  currentChoice: MemoryAlterationChoice;
  onChoose: (choice: 'bridge_restored' | 'anomalies_suppressed') => void;
  onClose: () => void;
}

export const MemoryAlterationModal: React.FC<MemoryAlterationModalProps> = ({
  currentChoice,
  onChoose,
  onClose,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#06080b]/84 p-4">
      <div
        role="dialog"
        aria-label="Echo Memory Alteration"
        className="w-full max-w-2xl bg-[#10151c] border border-[#5eead4]/40 p-6 md:p-7 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-white/10">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#5eead4]">
              Cause & Effect · Plaza Memory Anchor
            </div>
            <h2 className="font-display text-xl font-semibold tracking-wider text-[#eef4f9] mt-0.5">
              Alter the Past Memory
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs uppercase tracking-wider text-[#9fb1c4] hover:text-white px-2.5 py-1 cursor-pointer"
          >
            Leave
          </button>
        </div>

        <p className="text-sm text-[#cbd5e1] leading-relaxed mb-5">
          During Day Zero, emergency power could only sustain one plaza circuit: either the elevated evacuation skybridge or the magnetic anomaly dampeners. Rewriting this memory will physically reshape the Forgotten City in the present.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => {
              onChoose('bridge_restored');
              onClose();
            }}
            className={`text-left p-4 border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
              currentChoice === 'bridge_restored'
                ? 'bg-[#122634] border-[#38bdf8]'
                : 'bg-[#151c25] border-white/12 hover:border-[#38bdf8]'
            }`}
          >
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#38bdf8]">
                Memory Shift A
              </div>
              <div className="text-base font-semibold text-[#eef4f9] mt-1">
                Reconstruct Overpass Skybridge
              </div>
              <p className="text-xs text-[#b5c4d3] leading-relaxed mt-2">
                Rebuilds the 5.4m hard-light skybridge linking the West Apartment Balcony and East Overpass. Climb either steel ladder to flank patrols from high ground and reach rooftop Resonance Crystals.
              </p>
            </div>
            <div className="text-[11px] text-[#fbbf24] pt-2 border-t border-white/10">
              Consequence: Spire Guardian & plaza anomalies grow more agitated.
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              onChoose('anomalies_suppressed');
              onClose();
            }}
            className={`text-left p-4 border transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
              currentChoice === 'anomalies_suppressed'
                ? 'bg-[#122826] border-[#5eead4]'
                : 'bg-[#151c25] border-white/12 hover:border-[#5eead4]'
            }`}
          >
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5eead4]">
                Memory Shift B
              </div>
              <div className="text-base font-semibold text-[#eef4f9] mt-1">
                Divert Power to Suppress Anomalies
              </div>
              <p className="text-xs text-[#b5c4d3] leading-relaxed mt-2">
                Overloads the plaza containment coils, severely weakening the patrolling Memory Hollow and slowing the Spire Guardian’s golden shield recharge window (9s → 14s).
              </p>
            </div>
            <div className="text-[11px] text-[#9fb1c4] pt-2 border-t border-white/10">
              Consequence: The Overpass Skybridge remains collapsed.
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 8. ACT 2 ECHO CORE VAULT — 3-ENDING FINALE CHOICE MODAL
 * ========================================================================== */
interface EndingChoiceModalProps {
  hud: HudSnapshot;
  onChooseEnding: (endingId: EndingId) => void;
  onClose: () => void;
}

export const EndingChoiceModal: React.FC<EndingChoiceModalProps> = ({
  hud,
  onChooseEnding,
  onClose,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const marcusAllied = hud.worldFlags.marcusTrust >= 1;
  const eveSeen = hud.worldFlags.watchedEveMemory;
  const allFractures = hud.worldFlags.fracturesFound >= 2;

  const choices: Array<{
    id: EndingId;
    tag: string;
    title: string;
    desc: string;
    accent: string;
    modifier: string;
    modifierMet: boolean;
  }> = [
    {
      id: 'restore_humanity',
      tag: 'Ending I',
      title: 'Restore Humanity',
      desc: 'Override The Architect’s containment lock and stream every preserved consciousness back into the waking physical world.',
      accent: '#5eead4',
      modifier: marcusAllied
        ? 'Marcus Allied: Survivor beacons will guide the returning wave.'
        : 'Marcus Guarded: Cryo-chambers awaken unguided across the city.',
      modifierMet: marcusAllied,
    },
    {
      id: 'merge_lattice',
      tag: 'Ending II',
      title: 'Merge with the Echo Lattice',
      desc: 'Step into the Zero-Point Core alongside Eve to rewrite the archive from within, transforming a stagnant prison into a living horizon.',
      accent: '#38bdf8',
      modifier: eveSeen
        ? 'Eve’s Promise Remembered: You reunite with Eve inside the Core.'
        : 'Eve’s Memory Missed: A stranger’s echo guides your ascent.',
      modifierMet: eveSeen,
    },
    {
      id: 'shatter_archive',
      tag: 'Ending III',
      title: 'Shatter the Archive',
      desc: 'Overload the golden lattice rings to end Project Zero Point forever, freeing Earth from synthetic eternity and ghosts of the past.',
      accent: '#e09f3e',
      modifier: allFractures
        ? `Both Reality Fractures Uncovered (${hud.worldFlags.fracturesFound}/2): Full truth broadcast before collapse.`
        : `Reality Fractures (${hud.worldFlags.fracturesFound}/2): The Spire falls silent in mystery.`,
      modifierMet: allFractures,
    },
  ];

  return (
    <div className="fixed inset-0 z-35 flex items-center justify-center bg-[#040609]/88 p-4">
      <div
        role="dialog"
        aria-label="Act 2 Zero-Point Core Final Choice"
        className="w-full max-w-3xl max-h-[88vh] overflow-y-auto bg-[#0f141b] border border-[#e09f3e]/50 p-6 md:p-7 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-white/10">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#e09f3e]">
              Act 2 Finale · Zero-Point Echo Core
            </div>
            <h2 className="font-display text-2xl font-semibold tracking-wider text-[#eef4f9] mt-0.5">
              Decide the Fate of 2189
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs uppercase tracking-wider text-[#9fb1c4] hover:text-white px-2.5 py-1 cursor-pointer"
          >
            Step Back
          </button>
        </div>

        <p className="text-sm text-[#cbd5e1] leading-relaxed mb-5">
          The Architect stands silent beside the rotating core while Eve’s luminous echo waits for your hand. Your Echo Gauntlet holds final authority over humanity’s last archive.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {choices.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                onClose();
                onChooseEnding(c.id);
              }}
              className="text-left p-4 bg-[#151c25] hover:bg-[#1c2633] border border-white/12 hover:border-[#e09f3e] transition-colors cursor-pointer flex flex-col justify-between gap-3"
            >
              <div>
                <div
                  className="text-[11px] font-semibold uppercase tracking-[0.18em]"
                  style={{ color: c.accent }}
                >
                  {c.tag}
                </div>
                <div className="text-base font-display font-semibold text-[#eef4f9] mt-1">{c.title}</div>
                <p className="text-xs text-[#b5c4d3] leading-relaxed mt-2">{c.desc}</p>
              </div>
              <div
                className={`text-[11px] pt-2.5 border-t border-white/10 ${
                  c.modifierMet ? 'text-[#5eead4]' : 'text-[#8d9fae]'
                }`}
              >
                {c.modifier}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 9. GAME OVER / ACT 2 BRANCHING ENDING FINALE MODAL
 * ========================================================================== */
interface GameOverModalProps {
  hud: HudSnapshot;
  onPlayAgain: () => void;
  onTitle: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({ hud, onPlayAgain, onTitle }) => {
  const isVictory = hud.gameOverReason === 'victory';
  const endingId = hud.endingChosen ?? hud.worldFlags.endingChosen ?? 'restore_humanity';
  const ending = resolveEndingOutcome(endingId, hud.worldFlags);
  const mins = Math.floor(hud.elapsedSeconds / 60);
  const secs = Math.round(hud.elapsedSeconds % 60)
    .toString()
    .padStart(2, '0');

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#040608]/95 p-6">
      <div
        role="dialog"
        aria-label={isVictory ? ending.title : 'Subject Terminated'}
        className="w-full max-w-lg text-center bg-[#0d1117] border border-white/12 p-8 md:p-10 shadow-2xl"
      >
        {isVictory ? (
          <>
            <div
              className="text-xs uppercase tracking-[0.26em] mb-2 font-semibold"
              style={{ color: ending.accentColor }}
            >
              {ending.title}
            </div>
            <h2 className="font-display text-2xl md:text-3xl font-semibold text-[#eef4f9] leading-snug mb-4">
              {ending.subtitle}
            </h2>
            <p className="text-sm text-[#b5c4d3] leading-relaxed mb-7">{ending.epilogue}</p>
          </>
        ) : (
          <>
            <div className="text-xs uppercase tracking-[0.24em] text-[#ef4444] mb-3">
              Signal Lost
            </div>
            <h2 className="font-display text-3xl font-semibold text-[#eef4f9] mb-4">
              Memory Collapsed
            </h2>
            <p className="text-sm text-[#9fb1c4] mb-7">
              Subject 07 succumbed to the hazards of the Forgotten City. Use Timed Parry [B], Heavy Attack [T], Evade Dash, or upgraded weapons from the Workbench to prevail.
            </p>
          </>
        )}

        <div className="grid grid-cols-3 gap-3 py-4 mb-7 border-y border-white/10">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#8d9fae]">Time</div>
            <div className="font-mono-num text-lg font-semibold text-[#eef4f9] mt-0.5">
              {mins}:{secs}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#8d9fae]">Logs / Fractures</div>
            <div className="font-mono-num text-lg font-semibold text-[#5eead4] mt-0.5">
              {hud.worldFlags.discoveredLogIds.length}/{STORY_LOGS.length} · {hud.worldFlags.fracturesFound}/2
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#8d9fae]">Threats</div>
            <div className="font-mono-num text-lg font-semibold text-[#e09f3e] mt-0.5">
              {hud.worldFlags.enemiesDefeated}
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row justify-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="px-7 py-3 text-xs font-semibold uppercase tracking-widest bg-[#e09f3e] text-[#0a0d11] hover:bg-[#ebb157] cursor-pointer"
          >
            {isVictory ? 'Play Again' : 'Try Again'}
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="px-6 py-3 text-xs font-medium uppercase tracking-widest bg-[#171f29] text-[#c5d2df] hover:text-white border border-white/12 cursor-pointer"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
};
