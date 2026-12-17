import type {
  Aabb2D,
  BindableAction,
  CraftingRecipe,
  DialogueChoice,
  EchoMode,
  EndingId,
  EndingOutcome,
  EnemyAiState,
  EnemyKind,
  InventoryItemDef,
  InvestigationClueDef,
  ItemId,
  KeyBindings,
  MissionStage,
  PlayerSnapshot,
  RegionId,
  SaveFileV1,
  StoryLogDef,
  SurvivalStats,
  WeaponDef,
  WeaponId,
  WeaponStatKey,
  WeaponStatLevels,
  WeatherKind,
  WorldFlags,
} from './types';

export const BLAST_DOOR_CODE = '0742';
export const SAVE_STORAGE_KEY = 'the_last_echo_save_v1';
export const KEYBINDS_STORAGE_KEY = 'the_last_echo_keys_v1';
export const BASE_BACKPACK_CAPACITY = 8;
export const UPGRADED_BACKPACK_CAPACITY = 12;
export const MAX_WEAPON_UPGRADE_LEVEL = 3;
export const MAX_STAT_UPGRADE_LEVEL = 5;
export const MAX_ECHO_UPGRADE_LEVEL = 3;
export const SAFEHOUSE_REPAIR_COST = { metal_scrap: 2, energy_crystal: 1 };
export const PLAYER_DAMAGE_IFRAMES = 1.2;
export const MAX_SINGLE_HIT_DAMAGE = 22;

export const WEATHER_ORDER: WeatherKind[] = [
  'clear_dusk',
  'overcast_mist',
  'echo_rain',
  'thunderstorm',
];

export const WEATHER_LABELS: Record<WeatherKind, string> = {
  clear_dusk: 'Twilight Dusk',
  overcast_mist: 'Overcast Mist',
  echo_rain: 'Echo Rain',
  thunderstorm: 'Lightning Storm',
};

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  moveForward: 'KeyW',
  moveBack: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  jump: 'Space',
  sprint: 'ShiftLeft',
  crouch: 'KeyC',
  dash: 'AltLeft',
  attack: 'KeyF',
  heavyAttack: 'KeyT',
  blockParry: 'KeyB',
  interact: 'KeyE',
  echoToggle: 'KeyQ',
  cameraSwitch: 'KeyV',
  weaponNext: 'KeyX',
  throwDecoy: 'KeyG',
  flashlight: 'KeyL',
  quickHeal: 'KeyR',
  inventory: 'Tab',
  journal: 'KeyH',
};

export const ACTION_LABELS: Record<BindableAction, string> = {
  moveForward: 'Move Forward',
  moveBack: 'Move Backward',
  moveLeft: 'Strafe Left',
  moveRight: 'Strafe Right',
  jump: 'Jump',
  sprint: 'Sprint',
  crouch: 'Stealth Crouch',
  dash: 'Evade Dash',
  attack: 'Attack / Fire',
  heavyAttack: 'Heavy Power Attack',
  blockParry: 'Block / Timed Parry',
  interact: 'Interact / Climb',
  echoToggle: 'Echo Vision',
  cameraSwitch: 'Switch 1st / 3rd Camera',
  weaponNext: 'Cycle Weapon',
  throwDecoy: 'Throw Acoustic Decoy',
  flashlight: 'Toggle Flashlight',
  quickHeal: 'Quick Heal (Medkit)',
  inventory: 'Backpack & Workbench',
  journal: 'Help & Story Journal',
};

export const WEAPON_DEFS: Record<WeaponId, WeaponDef> = {
  crowbar: {
    id: 'crowbar',
    name: 'Alloy Crowbar',
    shortName: 'Crowbar',
    role: 'Heavy Melee · Reliable Stagger',
    kind: 'melee',
    damage: 28,
    hollowBonusMultiplier: 1.0,
    cooldown: 0.5,
    range: 3.1,
    ammoCost: 0,
    accentColor: '#cbd5e1',
  },
  plasma_blade: {
    id: 'plasma_blade',
    name: 'Echo Plasma Blade',
    shortName: 'Plasma Blade',
    role: 'Fast Energy Slash · +50% vs Hollows',
    kind: 'melee',
    damage: 36,
    hollowBonusMultiplier: 1.5,
    cooldown: 0.36,
    range: 3.45,
    ammoCost: 0,
    accentColor: '#5eead4',
  },
  pistol: {
    id: 'pistol',
    name: 'Pulse Pistol',
    shortName: 'Pulse Pistol',
    role: 'Precision Sidearm · 1 Cell/Shot',
    kind: 'ranged',
    damage: 34,
    hollowBonusMultiplier: 1.1,
    cooldown: 0.4,
    range: 30,
    ammoCost: 1,
    accentColor: '#e09f3e',
  },
  arc_rifle: {
    id: 'arc_rifle',
    name: 'Sector Arc Rifle',
    shortName: 'Arc Rifle',
    role: 'High-Impact Beam · 2 Cells/Shot',
    kind: 'ranged',
    damage: 62,
    hollowBonusMultiplier: 1.35,
    cooldown: 0.65,
    range: 42,
    ammoCost: 2,
    accentColor: '#38bdf8',
  },
};

export const WEAPON_ORDER: WeaponId[] = ['crowbar', 'plasma_blade', 'pistol', 'arc_rifle'];

export const STORY_LOGS: StoryLogDef[] = [
  {
    id: 'log_01_awakening',
    title: '01. Cryo-Revival Incident Report',
    author: 'Dr. Anya Rostova · Sector 07',
    region: 'facility',
    summary: 'Why Subject 07 was sealed inside the lower cryo-bay.',
    body: 'Subject 07 refused to terminate the Echo synchronization when the skyline collapsed. I locked the bay to protect him from the Architect. If you read this, use Echo Trace to follow my exit path and Resonance to bridge the burnt relay.',
  },
  {
    id: 'log_02_silence',
    title: '02. Day Zero: The Silence of 2189',
    author: 'Civil Defense Archive',
    region: 'facility',
    summary: 'Final automated log before humanity vanished.',
    body: 'At 04:17 UTC, global population telemetry dropped from nine billion to zero within eleven seconds. No explosions. No radiation spikes. Only a resonant chime recorded across every broadcast spire on Earth.',
  },
  {
    id: 'log_03_marcus',
    title: '03. Surface Survival Notes',
    author: 'Marcus · Field Camp',
    region: 'forgotten_city',
    summary: 'Tactical notes on surviving the creatures in the plaza.',
    body: 'The Stalkers are blind to stealth—stay crouched or toss an Acoustic Decoy to pull them away. Watchers sweep from above, so use the Pulse Pistol or Arc Rifle to knock them down before they call the pack.',
  },
  {
    id: 'log_04_architect',
    title: '04. Project Zero Point Directive',
    author: 'The Architect',
    region: 'forgotten_city',
    summary: 'Encrypted directive found near the Broadcast Spire.',
    body: 'Humanity could not survive the coming extinction in flesh. We archived every mind into the Echo lattice. Only seven architects remained awake to tend the simulation—until Subject 07 tried to open the door.',
  },
  {
    id: 'log_05_vault',
    title: '05. Eve’s Echo Core Recording',
    author: 'Eve · Zero-Point Vault',
    region: 'echo_vault',
    summary: 'Final memory preserved inside the Echo Core Chamber.',
    body: 'I waited by the apartment window until the sky turned silver. Only now I realize those were never just one girl’s memories—I remember your footsteps in Sector 07 before you even woke up.',
  },
  {
    id: 'log_06_tunnel',
    title: '06. Maintenance Tunnel Resonance Leak',
    author: 'Dr. Anya Rostova · Sub-Level Conduit',
    region: 'underground_tunnel',
    summary: 'Evidence that Echo memory streams flow backward as well as forward.',
    body: 'We sealed the East Plaza maintenance tunnel after the Projection relays began echoing events twenty-four hours before they occurred. The entity calling itself Eve is stitching memories from dozens of survivors—and from futures that have not happened yet.',
  },
];

export const EVE_INVESTIGATION_CLUES: InvestigationClueDef[] = [
  {
    id: 'clue_hospital_tag',
    title: 'Clue I · Mismatched Wristband Signatures',
    location: 'Old Relay Safehouse · West Plaza',
    summary: 'Three different childhood records share Eve’s vocal cadence.',
    body: 'Recovered municipal archives show no single child named Eve lived in the West Apartments. Her voiceprint is a composite stitched from three separate Day Zero residents—a daughter, a violinist, and an ICU patient.',
  },
  {
    id: 'clue_neural_splice',
    title: 'Clue II · Recursive Memory Loom',
    location: 'Underground Maintenance Tunnel · East Plaza',
    summary: 'The Echo lattice merges unresolved grief into a single guide.',
    body: 'Sub-level telemetry proves the Zero-Point Core could not hold nine billion isolated minds without fracturing, so it braided overlapping hopes into a singular persona: Eve.',
  },
  {
    id: 'clue_future_timestamp',
    title: 'Clue III · Impossible Future Timestamp',
    location: 'Broadcast Spire Balcony / Projection Cache',
    summary: 'Eve recorded a memory of Subject 07’s final choice before it happened.',
    body: 'Dated 19 hours AFTER Subject 07 awakened: Eve’s audio imprint describes you defeating the Spire Guardian and standing at the Zero-Point Core. Eve does not merely echo the past—she remembers what you have not yet done.',
  },
];

export const ITEM_DEFS: Record<ItemId, InventoryItemDef> = {
  cloth: {
    id: 'cloth',
    name: 'Sterile Cloth',
    category: 'material',
    description: 'Clean woven fabric used for medical kits and field wraps.',
    usable: false,
  },
  medicinal_plant: {
    id: 'medicinal_plant',
    name: 'Wild Yarrow',
    category: 'material',
    description: 'Resilient reclaimed flora with antiseptic properties.',
    usable: false,
  },
  metal_scrap: {
    id: 'metal_scrap',
    name: 'Alloy Scrap',
    category: 'material',
    description: 'Salvaged circuitry and casings from facility hardware.',
    usable: false,
  },
  energy_crystal: {
    id: 'energy_crystal',
    name: 'Resonance Crystal',
    category: 'material',
    description: 'Crystallized Echo condenser shard humming with residual charge.',
    usable: false,
  },
  medkit: {
    id: 'medkit',
    name: 'Basic Medical Kit',
    category: 'consumable',
    description: 'Restores 45 Health and stabilizes minor lacerations.',
    usable: true,
  },
  noise_distraction: {
    id: 'noise_distraction',
    name: 'Acoustic Decoy',
    category: 'tactical',
    description: 'Throw to emit a metallic chime that lures Echo Stalkers away.',
    usable: true,
  },
  echo_battery: {
    id: 'echo_battery',
    name: 'Echo Battery',
    category: 'consumable',
    description: 'Replenishes 60 Echo Energy for extended Trace and Memory projection.',
    usable: true,
  },
  ration: {
    id: 'ration',
    name: 'Field Ration',
    category: 'consumable',
    description: 'Restores 35 Hunger and 15 Stamina.',
    usable: true,
  },
  pistol_ammo: {
    id: 'pistol_ammo',
    name: 'Pulse Cells',
    category: 'tactical',
    description: 'Loads 6 energy rounds for your Pulse Pistol and Arc Rifle.',
    usable: true,
  },
};

export const CRAFTING_RECIPES: CraftingRecipe[] = [
  {
    id: 'craft_medkit',
    name: 'Basic Medical Kit',
    description: 'Restores +45 Health (or press Quick Heal in combat).',
    ingredients: [
      { itemId: 'cloth', qty: 1 },
      { itemId: 'medicinal_plant', qty: 1 },
    ],
    outputItemId: 'medkit',
    outputQty: 1,
  },
  {
    id: 'craft_decoy',
    name: 'Acoustic Decoy',
    description: 'Lures sound-hunting Echo Stalkers away from your path.',
    ingredients: [
      { itemId: 'metal_scrap', qty: 1 },
      { itemId: 'cloth', qty: 1 },
    ],
    outputItemId: 'noise_distraction',
    outputQty: 1,
  },
  {
    id: 'craft_echo_battery',
    name: 'Echo Battery',
    description: 'Restores +60 Echo Energy instantly.',
    ingredients: [
      { itemId: 'energy_crystal', qty: 1 },
      { itemId: 'metal_scrap', qty: 1 },
    ],
    outputItemId: 'echo_battery',
    outputQty: 1,
  },
  {
    id: 'craft_ammo',
    name: 'Pulse Cells (+6)',
    description: 'Synthesizes 6 ammunition charges for Pulse Pistol & Arc Rifle.',
    ingredients: [
      { itemId: 'metal_scrap', qty: 1 },
      { itemId: 'energy_crystal', qty: 1 },
    ],
    outputItemId: 'pistol_ammo',
    outputQty: 1,
  },
  {
    id: 'craft_plasma_blade',
    name: 'Echo Plasma Blade',
    description: 'Unlocks a fast glowing energy blade (+50% damage vs Hollows).',
    ingredients: [
      { itemId: 'energy_crystal', qty: 1 },
      { itemId: 'metal_scrap', qty: 1 },
    ],
    unlockWeapon: 'plasma_blade',
  },
  {
    id: 'craft_backpack',
    name: 'Improved Backpack',
    description: 'Permanently expands carrying capacity from 8 to 12 items.',
    ingredients: [
      { itemId: 'cloth', qty: 2 },
      { itemId: 'metal_scrap', qty: 2 },
    ],
    upgradeBackpack: true,
  },
];

export const MARCUS_DIALOGUE_CHOICES: DialogueChoice[] = [
  {
    id: 'share_medkit',
    label: 'Give him a Basic Medical Kit',
    effectHint: 'Requires Medical Kit · Builds Trust +6 Pulse Cells',
    requiresItem: 'medkit',
    consumeItem: 'medkit',
    trustDelta: 2,
    responseSpeaker: 'Marcus',
    responseText:
      'You actually shared clean gauze... Maybe you are not one of the Architects after all. Take these Pulse Cells. Look for the ruined military crate near the east arcade—there is an Arc Rifle stashed inside.',
    grantAmmo: 6,
    marksHelped: true,
  },
  {
    id: 'ask_echo',
    label: 'Show him the Echo wrist device and ask what happened here',
    effectHint: 'Neutral · Gains Tactical Intel +3 Pulse Cells',
    trustDelta: 1,
    responseSpeaker: 'Marcus',
    responseText:
      'That gauntlet... I saw scientists wearing those the week everyone vanished. Watch the courtyard—an Echo Stalker hunts by sound, and a Watcher orbits the tower. Use crouch, evade dash, or a decoy.',
    grantAmmo: 3,
  },
  {
    id: 'recruit_marcus',
    label: 'Ask Marcus to watch your back through the Forgotten City',
    effectHint: 'Companion · Marcus joins you in combat and exploration',
    trustDelta: 1,
    responseSpeaker: 'Marcus',
    responseText:
      'Alright—if you are heading for the Spire and that old Relay Safehouse, two pulse rifles beat one. Keep moving, I will cover your flank and call out Watchers.',
    recruitCompanion: true,
  },
  {
    id: 'demand_answers',
    label: 'Demand to know who Subject 07 is',
    effectHint: 'Guarded · Reduces Trust',
    trustDelta: -1,
    responseSpeaker: 'Marcus',
    responseText:
      'Keep your voice down! That name is on every terminal inside the breach. If you want the truth, activate the Radio Transmitter at the base of the Broadcast Spire yourself.',
  },
];

export function formatKeyCode(code: string): string {
  if (!code) return '—';
  if (code === 'Space') return 'Space';
  if (code === 'Tab') return 'Tab';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight') return 'Ctrl';
  if (code === 'AltLeft' || code === 'AltRight') return 'Alt';
  if (code === 'Mouse0') return 'LMB';
  if (code === 'Mouse2') return 'RMB';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5);
  return code;
}

export function rebindKeyAction(
  bindings: KeyBindings,
  action: BindableAction,
  newCode: string,
): KeyBindings {
  const next: KeyBindings = { ...bindings };
  const previousCode = next[action];
  // Swap cleanly if another action already used `newCode`
  for (const key of Object.keys(next) as BindableAction[]) {
    if (key !== action && next[key] === newCode) {
      next[key] = previousCode;
    }
  }
  next[action] = newCode;
  return next;
}

export function loadKeyBindings(raw: string | null): KeyBindings {
  if (!raw) return { ...DEFAULT_KEY_BINDINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<KeyBindings>;
    const merged: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
    for (const action of Object.keys(DEFAULT_KEY_BINDINGS) as BindableAction[]) {
      if (typeof parsed[action] === 'string' && parsed[action]!.length > 0) {
        merged[action] = parsed[action]!;
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_KEY_BINDINGS };
  }
}

export function computeWeaponDamage(
  weaponId: WeaponId,
  enemyKind: EnemyKind,
  upgradeLevel = 0,
  isHeavy = false,
  durabilityRatio = 1,
): number {
  const def = WEAPON_DEFS[weaponId];
  const mult = enemyKind === 'hollow' ? def.hollowBonusMultiplier : 1.0;
  const clampedUpgrade = Math.max(0, Math.min(MAX_STAT_UPGRADE_LEVEL + MAX_WEAPON_UPGRADE_LEVEL, upgradeLevel));
  const upgradeMult = 1 + clampedUpgrade * 0.22;
  const heavyMult = isHeavy ? 1.75 : 1.0;
  const wearMult = durabilityRatio <= 0.05 ? 0.65 : durabilityRatio < 0.25 ? 0.85 : 1.0;
  return Math.round(def.damage * mult * upgradeMult * heavyMult * wearMult);
}

export function computeWeaponRange(weaponId: WeaponId, rangeLevel = 0): number {
  const def = WEAPON_DEFS[weaponId];
  const lvl = Math.max(0, Math.min(MAX_STAT_UPGRADE_LEVEL, rangeLevel));
  const mult = def.kind === 'melee' ? 1 + lvl * 0.14 : 1 + lvl * 0.18;
  return Math.round(def.range * mult * 10) / 10;
}

export function computeWeaponMaxDurability(weaponId: WeaponId, durabilityLevel = 0): number {
  const def = WEAPON_DEFS[weaponId];
  const base = def.kind === 'melee' ? 100 : 120;
  const lvl = Math.max(0, Math.min(MAX_STAT_UPGRADE_LEVEL, durabilityLevel));
  return base + lvl * 28;
}

export function computeDurabilityWear(weaponId: WeaponId, durabilityLevel = 0, isHeavy = false): number {
  const lvl = Math.max(0, Math.min(MAX_STAT_UPGRADE_LEVEL, durabilityLevel));
  const baseWear = WEAPON_DEFS[weaponId].kind === 'melee' ? (isHeavy ? 4.5 : 2.6) : 2.2;
  return Math.max(0.8, baseWear * (1 - lvl * 0.12));
}

export function getWeaponStatUpgradeCost(stat: WeaponStatKey, currentLevel: number): number {
  const base = stat === 'damage' ? 25 : stat === 'range' ? 20 : 18;
  return base + Math.max(0, currentLevel) * 18;
}

export function getWeaponRepairCost(currentDurability: number, maxDurability: number): number {
  const missing = Math.max(0, maxDurability - currentDurability);
  if (missing <= 1) return 0;
  return Math.max(8, Math.ceil((missing / Math.max(1, maxDurability)) * 24));
}

export function createInitialWeaponStatUpgrades(): Record<WeaponId, WeaponStatLevels> {
  return {
    crowbar: { damage: 0, range: 0, durability: 0 },
    plasma_blade: { damage: 0, range: 0, durability: 0 },
    pistol: { damage: 0, range: 0, durability: 0 },
    arc_rifle: { damage: 0, range: 0, durability: 0 },
  };
}

export function createInitialWeaponDurability(): Record<WeaponId, number> {
  return {
    crowbar: computeWeaponMaxDurability('crowbar', 0),
    plasma_blade: computeWeaponMaxDurability('plasma_blade', 0),
    pistol: computeWeaponMaxDurability('pistol', 0),
    arc_rifle: computeWeaponMaxDurability('arc_rifle', 0),
  };
}

export function applyWeaponStatUpgrade(params: {
  combatPoints: number;
  weaponId: WeaponId;
  stat: WeaponStatKey;
  unlockedWeapons: WeaponId[];
  weaponStatUpgrades: Record<WeaponId, WeaponStatLevels>;
  weaponDurability: Record<WeaponId, number>;
}): {
  success: boolean;
  combatPoints: number;
  weaponStatUpgrades: Record<WeaponId, WeaponStatLevels>;
  weaponDurability: Record<WeaponId, number>;
  cost: number;
} {
  const current = params.weaponStatUpgrades[params.weaponId] ?? { damage: 0, range: 0, durability: 0 };
  const lvl = current[params.stat] ?? 0;
  const cost = getWeaponStatUpgradeCost(params.stat, lvl);
  if (
    !params.unlockedWeapons.includes(params.weaponId) ||
    lvl >= MAX_STAT_UPGRADE_LEVEL ||
    params.combatPoints < cost
  ) {
    return {
      success: false,
      combatPoints: params.combatPoints,
      weaponStatUpgrades: params.weaponStatUpgrades,
      weaponDurability: params.weaponDurability,
      cost,
    };
  }
  const nextStats: Record<WeaponId, WeaponStatLevels> = {
    ...params.weaponStatUpgrades,
    [params.weaponId]: {
      ...current,
      [params.stat]: lvl + 1,
    },
  };
  const nextDurability: Record<WeaponId, number> = { ...params.weaponDurability };
  if (params.stat === 'durability') {
    nextDurability[params.weaponId] = computeWeaponMaxDurability(params.weaponId, lvl + 1);
  }
  return {
    success: true,
    combatPoints: params.combatPoints - cost,
    weaponStatUpgrades: nextStats,
    weaponDurability: nextDurability,
    cost,
  };
}

export function repairWeaponDurability(params: {
  combatPoints: number;
  weaponId: WeaponId;
  weaponStatUpgrades: Record<WeaponId, WeaponStatLevels>;
  weaponDurability: Record<WeaponId, number>;
}): {
  success: boolean;
  combatPoints: number;
  weaponDurability: Record<WeaponId, number>;
  cost: number;
} {
  const durLvl = params.weaponStatUpgrades[params.weaponId]?.durability ?? 0;
  const maxDur = computeWeaponMaxDurability(params.weaponId, durLvl);
  const curDur = params.weaponDurability[params.weaponId] ?? maxDur;
  const cost = getWeaponRepairCost(curDur, maxDur);
  if (cost <= 0 || params.combatPoints < cost) {
    return {
      success: false,
      combatPoints: params.combatPoints,
      weaponDurability: params.weaponDurability,
      cost,
    };
  }
  return {
    success: true,
    combatPoints: params.combatPoints - cost,
    weaponDurability: {
      ...params.weaponDurability,
      [params.weaponId]: maxDur,
    },
    cost,
  };
}

export interface EnemyKillReward {
  points: number;
  ammo: number;
  bonusItem?: ItemId;
  unlockWeapon?: WeaponId;
}

export function computeEnemyKillReward(
  kind: EnemyKind,
  unlockedWeapons: WeaponId[],
): EnemyKillReward {
  const cfg = ENEMY_ARCHETYPES[kind];
  let unlockWeapon: WeaponId | undefined;
  let bonusItem: ItemId | undefined;
  if (kind === 'hollow' && !unlockedWeapons.includes('plasma_blade')) {
    unlockWeapon = 'plasma_blade';
  } else if (kind === 'guardian' && !unlockedWeapons.includes('arc_rifle')) {
    unlockWeapon = 'arc_rifle';
  } else if (kind === 'stalker') {
    bonusItem = 'metal_scrap';
  } else if (kind === 'watcher') {
    bonusItem = 'energy_crystal';
  } else if (kind === 'hollow') {
    bonusItem = 'energy_crystal';
  } else if (kind === 'guardian') {
    bonusItem = 'medkit';
  }
  return {
    points: cfg.pointsReward,
    ammo: cfg.ammoDrop,
    bonusItem,
    unlockWeapon,
  };
}

export function applyMitigatedPlayerDamage(params: {
  currentHealth: number;
  rawDamage: number;
  damageIframes: number;
}): {
  appliedDamage: number;
  nextHealth: number;
  nextIframes: number;
} {
  if (params.damageIframes > 0 || params.rawDamage <= 0) {
    return {
      appliedDamage: 0,
      nextHealth: params.currentHealth,
      nextIframes: params.damageIframes,
    };
  }
  const capped = Math.min(MAX_SINGLE_HIT_DAMAGE, Math.max(1, Math.round(params.rawDamage)));
  let nextHealth = Math.max(0, params.currentHealth - capped);
  // Grit protection: never one-shot from healthy (>28 HP) down to 0
  if (params.currentHealth > 28 && nextHealth <= 0) {
    nextHealth = 8;
  }
  return {
    appliedDamage: params.currentHealth - nextHealth,
    nextHealth,
    nextIframes: PLAYER_DAMAGE_IFRAMES,
  };
}

export function computeWeaponCooldown(weaponId: WeaponId, upgradeLevel = 0): number {
  const def = WEAPON_DEFS[weaponId];
  const speedReduction = Math.max(0, Math.min(MAX_WEAPON_UPGRADE_LEVEL, upgradeLevel)) * 0.1;
  return Math.max(0.18, def.cooldown * (1 - speedReduction));
}

export function getWeaponUpgradeCost(currentLevel: number): {
  metal_scrap: number;
  energy_crystal: number;
} {
  return {
    metal_scrap: 1 + currentLevel,
    energy_crystal: currentLevel >= 1 ? 1 : 0,
  };
}

export function canUpgradeWeapon(
  inv: Partial<Record<ItemId, number>>,
  weaponId: WeaponId,
  unlockedWeapons: WeaponId[],
  weaponUpgrades: Record<WeaponId, number>,
): boolean {
  if (!unlockedWeapons.includes(weaponId)) return false;
  const level = weaponUpgrades[weaponId] ?? 0;
  if (level >= MAX_WEAPON_UPGRADE_LEVEL) return false;
  const cost = getWeaponUpgradeCost(level);
  return (inv.metal_scrap ?? 0) >= cost.metal_scrap && (inv.energy_crystal ?? 0) >= cost.energy_crystal;
}

export function applyWeaponUpgrade(
  inv: Partial<Record<ItemId, number>>,
  weaponId: WeaponId,
  unlockedWeapons: WeaponId[],
  weaponUpgrades: Record<WeaponId, number>,
  ammo: number,
): {
  success: boolean;
  inventory: Partial<Record<ItemId, number>>;
  weaponUpgrades: Record<WeaponId, number>;
  ammo: number;
} {
  if (!canUpgradeWeapon(inv, weaponId, unlockedWeapons, weaponUpgrades)) {
    return {
      success: false,
      inventory: { ...inv },
      weaponUpgrades: { ...weaponUpgrades },
      ammo,
    };
  }
  const level = weaponUpgrades[weaponId] ?? 0;
  const cost = getWeaponUpgradeCost(level);
  const nextInv: Partial<Record<ItemId, number>> = { ...inv };
  const remScrap = (nextInv.metal_scrap ?? 0) - cost.metal_scrap;
  if (remScrap <= 0) delete nextInv.metal_scrap;
  else nextInv.metal_scrap = remScrap;
  if (cost.energy_crystal > 0) {
    const remCrystal = (nextInv.energy_crystal ?? 0) - cost.energy_crystal;
    if (remCrystal <= 0) delete nextInv.energy_crystal;
    else nextInv.energy_crystal = remCrystal;
  }
  const nextUpgrades: Record<WeaponId, number> = {
    ...weaponUpgrades,
    [weaponId]: level + 1,
  };
  const bonusAmmo = WEAPON_DEFS[weaponId].kind === 'ranged' ? 3 : 0;
  return {
    success: true,
    inventory: nextInv,
    weaponUpgrades: nextUpgrades,
    ammo: ammo + bonusAmmo,
  };
}

export function evaluateBlockOrParry(params: {
  incomingDamage: number;
  blocking: boolean;
  parryWindowRemaining: number;
  stamina: number;
  attackerKind: EnemyKind;
}): {
  outcome: 'parry' | 'block' | 'hit';
  damageTaken: number;
  staminaCost: number;
  reflectDamage: number;
  staggerAttacker: boolean;
} {
  if (params.blocking && params.parryWindowRemaining > 0) {
    return {
      outcome: 'parry',
      damageTaken: 0,
      staminaCost: 6,
      reflectDamage: params.attackerKind === 'watcher' ? 34 : params.attackerKind === 'guardian' ? 28 : 16,
      staggerAttacker: true,
    };
  }
  if (params.blocking && params.stamina >= 10) {
    return {
      outcome: 'block',
      damageTaken: Math.max(2, Math.round(params.incomingDamage * 0.35)),
      staminaCost: 14,
      reflectDamage: 0,
      staggerAttacker: false,
    };
  }
  return {
    outcome: 'hit',
    damageTaken: params.incomingDamage,
    staminaCost: 0,
    reflectDamage: 0,
    staggerAttacker: false,
  };
}

export function createInitialSurvival(): SurvivalStats {
  return {
    health: 100,
    maxHealth: 100,
    stamina: 100,
    maxStamina: 100,
    hunger: 92,
    temperature: 36.6,
    echoEnergy: 100,
    maxEchoEnergy: 100,
  };
}

export function createInitialWeaponUpgrades(): Record<WeaponId, number> {
  return {
    crowbar: 0,
    plasma_blade: 0,
    pistol: 0,
    arc_rifle: 0,
  };
}

export function createInitialPlayer(): PlayerSnapshot {
  return {
    x: 0,
    y: 0,
    z: 9.6,
    yaw: 0,
    pitch: 0,
    cameraMode: 'third',
    weaponId: 'crowbar',
    unlockedWeapons: ['crowbar', 'pistol'],
    weaponUpgrades: createInitialWeaponUpgrades(),
    weaponStatUpgrades: createInitialWeaponStatUpgrades(),
    weaponDurability: createInitialWeaponDurability(),
    combatPoints: 0,
    ammo: 8,
    crouching: false,
    flashlightOn: false,
    hasEchoDevice: false,
    echoMode: 'off',
  };
}

export function createInitialWorldFlags(): WorldFlags {
  return {
    labPowerRestored: false,
    blastDoorUnlocked: false,
    armoryUnlocked: false,
    discoveredCode: false,
    watchedAnyaMemory: false,
    watchedEveMemory: false,
    watchedArchitectFracture: false,
    memoryChoice: 'none',
    pastArmoryOpened: false,
    pastPowerRerouted: false,
    pastTunnelReleased: false,
    echoAlterations: [],
    safehouseRepaired: false,
    tunnelGateOpened: false,
    marcusTrust: 0,
    marcusSpoken: false,
    marcusHelped: false,
    marcusFollowing: false,
    echoUpgradeLevel: 0,
    bossDefeated: false,
    radioActivated: false,
    vaultUnlocked: false,
    endingChosen: null,
    fracturesFound: 0,
    enemiesDefeated: 0,
    worldEventsTriggered: 0,
    collectedPickupIds: [],
    discoveredLogIds: [],
    investigationClues: [],
  };
}

export function createInitialInventory(): Partial<Record<ItemId, number>> {
  return {
    ration: 1,
    cloth: 1,
    medkit: 1,
  };
}

export function getInventoryCount(inv: Partial<Record<ItemId, number>>): number {
  let total = 0;
  for (const qty of Object.values(inv)) {
    if (typeof qty === 'number' && qty > 0) total += qty;
  }
  return total;
}

export function addInventoryItem(
  inv: Partial<Record<ItemId, number>>,
  itemId: ItemId,
  qty: number,
  capacity: number,
): { next: Partial<Record<ItemId, number>>; added: number } {
  const currentTotal = getInventoryCount(inv);
  const space = Math.max(0, capacity - currentTotal);
  const added = Math.min(space, Math.max(0, qty));
  if (added === 0) return { next: { ...inv }, added: 0 };
  const next = { ...inv, [itemId]: (inv[itemId] ?? 0) + added };
  return { next, added };
}

export function canCraftRecipe(
  inv: Partial<Record<ItemId, number>>,
  recipe: CraftingRecipe,
  backpackCapacity: number,
  unlockedWeapons: WeaponId[] = [],
): boolean {
  if (recipe.upgradeBackpack && backpackCapacity >= UPGRADED_BACKPACK_CAPACITY) {
    return false;
  }
  if (recipe.unlockWeapon && unlockedWeapons.includes(recipe.unlockWeapon)) {
    return false;
  }
  for (const ing of recipe.ingredients) {
    if ((inv[ing.itemId] ?? 0) < ing.qty) return false;
  }
  return true;
}

export function applyCraftRecipe(
  inv: Partial<Record<ItemId, number>>,
  recipe: CraftingRecipe,
  backpackCapacity: number,
  unlockedWeapons: WeaponId[] = [],
): {
  success: boolean;
  inventory: Partial<Record<ItemId, number>>;
  backpackCapacity: number;
  unlockedWeapons: WeaponId[];
} {
  if (!canCraftRecipe(inv, recipe, backpackCapacity, unlockedWeapons)) {
    return {
      success: false,
      inventory: { ...inv },
      backpackCapacity,
      unlockedWeapons: [...unlockedWeapons],
    };
  }
  const next: Partial<Record<ItemId, number>> = { ...inv };
  for (const ing of recipe.ingredients) {
    const remaining = (next[ing.itemId] ?? 0) - ing.qty;
    if (remaining <= 0) delete next[ing.itemId];
    else next[ing.itemId] = remaining;
  }
  let nextCap = backpackCapacity;
  const nextWeapons = [...unlockedWeapons];
  if (recipe.upgradeBackpack) {
    nextCap = UPGRADED_BACKPACK_CAPACITY;
  } else if (recipe.unlockWeapon) {
    if (!nextWeapons.includes(recipe.unlockWeapon)) nextWeapons.push(recipe.unlockWeapon);
  } else if (recipe.outputItemId) {
    const outQty = recipe.outputQty ?? 1;
    next[recipe.outputItemId] = (next[recipe.outputItemId] ?? 0) + outQty;
  }
  return { success: true, inventory: next, backpackCapacity: nextCap, unlockedWeapons: nextWeapons };
}

export function useConsumableItem(
  inv: Partial<Record<ItemId, number>>,
  survival: SurvivalStats,
  ammo: number,
  itemId: ItemId,
): {
  used: boolean;
  inventory: Partial<Record<ItemId, number>>;
  survival: SurvivalStats;
  ammo: number;
  message: string;
} {
  const count = inv[itemId] ?? 0;
  if (count <= 0) {
    return { used: false, inventory: { ...inv }, survival: { ...survival }, ammo, message: 'None in bag.' };
  }
  const nextInv = { ...inv };
  const nextSurv = { ...survival };
  let nextAmmo = ammo;
  let message = '';

  if (itemId === 'medkit') {
    if (nextSurv.health >= nextSurv.maxHealth) {
      return { used: false, inventory: nextInv, survival: nextSurv, ammo, message: 'Health is already full.' };
    }
    nextSurv.health = Math.min(nextSurv.maxHealth, nextSurv.health + 45);
    message = 'Medical Kit applied (+45 Health).';
  } else if (itemId === 'echo_battery') {
    nextSurv.echoEnergy = Math.min(nextSurv.maxEchoEnergy, nextSurv.echoEnergy + 60);
    message = 'Echo Battery discharged (+60 Echo Energy).';
  } else if (itemId === 'ration') {
    nextSurv.hunger = Math.min(100, nextSurv.hunger + 35);
    nextSurv.stamina = Math.min(nextSurv.maxStamina, nextSurv.stamina + 15);
    message = 'Field Ration consumed (+35 Hunger).';
  } else if (itemId === 'pistol_ammo') {
    nextAmmo += 6;
    message = 'Loaded +6 Pulse Cells.';
  } else {
    return { used: false, inventory: nextInv, survival: nextSurv, ammo, message: 'Cannot use directly.' };
  }

  if (count - 1 <= 0) delete nextInv[itemId];
  else nextInv[itemId] = count - 1;

  return { used: true, inventory: nextInv, survival: nextSurv, ammo: nextAmmo, message };
}

export function tickSurvival(
  stats: SurvivalStats,
  dt: number,
  opts: {
    sprinting: boolean;
    moving: boolean;
    echoMode: EchoMode;
    region: RegionId;
    weather?: WeatherKind;
  },
): { stats: SurvivalStats; echoDepleted: boolean } {
  const clampedDt = Math.min(Math.max(dt, 0), 0.1);
  const next = { ...stats };

  if (opts.sprinting && opts.moving) {
    next.stamina = Math.max(0, next.stamina - 22 * clampedDt);
  } else {
    const regenRate = opts.moving ? 14 : 24;
    next.stamina = Math.min(next.maxStamina, next.stamina + regenRate * clampedDt);
  }

  next.hunger = Math.max(0, next.hunger - 0.18 * clampedDt);

  const isRainy = opts.weather === 'echo_rain' || opts.weather === 'thunderstorm';
  const targetTemp =
    opts.region === 'facility'
      ? 36.7
      : opts.region === 'safehouse'
        ? 36.8
        : opts.region === 'underground_tunnel'
          ? 36.1
          : opts.region === 'echo_vault'
            ? 36.4
            : isRainy
              ? 35.4
              : 36.2;
  next.temperature += (targetTemp - next.temperature) * Math.min(1, clampedDt * 0.45);

  let echoDepleted = false;
  if (opts.echoMode !== 'off') {
    const drain =
      opts.echoMode === 'projection'
        ? 5.6
        : opts.echoMode === 'memory' || opts.echoMode === 'resonance'
          ? 4.8
          : 2.8;
    next.echoEnergy = Math.max(0, next.echoEnergy - drain * clampedDt);
    if (next.echoEnergy <= 0.1) {
      next.echoEnergy = 0;
      echoDepleted = true;
    }
  } else {
    const regen = opts.region === 'safehouse' ? 14.0 : 7.5;
    next.echoEnergy = Math.min(next.maxEchoEnergy, next.echoEnergy + regen * clampedDt);
  }

  return { stats: next, echoDepleted };
}

export function validateDoorKeypad(
  enteredCode: string,
  labPowerRestored: boolean,
): { unlocked: boolean; reason: string } {
  if (!labPowerRestored) {
    return {
      unlocked: false,
      reason: 'Auxiliary power offline. Use Echo Resonance [3] on the Observation Bay relay.',
    };
  }
  if (enteredCode.trim() === BLAST_DOOR_CODE) {
    return { unlocked: true, reason: 'Access granted. Sector 07 blast seal disengaging.' };
  }
  return {
    unlocked: false,
    reason: 'Invalid clearance code. Use Echo Trace [1] and Memory [2] to recover Dr. Anya’s code.',
  };
}

export function computeMissionStage(
  hasEchoDevice: boolean,
  region: RegionId,
  flags: WorldFlags,
): MissionStage {
  if (flags.endingChosen) return 'prototype_complete';
  if (!hasEchoDevice) return 'get_echo';
  if (!flags.blastDoorUnlocked) {
    if (!flags.labPowerRestored) return 'restore_relay';
    return 'unlock_door';
  }
  if (region === 'facility') return 'escape_city';
  if (!flags.marcusSpoken) return 'meet_marcus';
  if (!flags.bossDefeated) return 'defeat_guardian';
  if (!flags.radioActivated) return 'activate_radio';
  if (region !== 'echo_vault') return 'enter_vault';
  return 'confront_architect';
}

export function getMissionObjective(
  stage: MissionStage,
  flags: WorldFlags,
): { text: string; hint: string } {
  switch (stage) {
    case 'awaken':
    case 'get_echo':
      return {
        text: 'Recover the Echo wrist device in the central atrium',
        hint: 'Walk forward to the glowing pedestal and press Interact [E] · Press [H] for Help',
      };
    case 'investigate_door':
    case 'restore_relay':
      return {
        text: 'Restore auxiliary power and uncover the blast door code',
        hint: flags.watchedAnyaMemory
          ? 'Code 0742 recovered · Engage Echo Resonance [3] at the Observation Relay'
          : 'Follow glowing Trace [1] footprints east to Dr. Anya’s Memory [2] & Relay [3]',
      };
    case 'unlock_door':
      return {
        text: 'Unlock the Sector 07 Blast Door keypad',
        hint: flags.discoveredCode
          ? `Enter clearance code ${BLAST_DOOR_CODE} at the blast door terminal [E]`
          : 'Reconstruct Dr. Anya’s Memory [2] in the Observation Bay for the 4-digit code',
      };
    case 'escape_city':
      return {
        text: 'Ascend the breach corridor into the Forgotten City',
        hint: 'Upgrade weapons in Bag [Tab] or grab the West Armory Plasma Blade before leaving',
      };
    case 'meet_marcus':
      return {
        text: 'Investigate the Forgotten City and speak with Marcus',
        hint: 'Follow the warm camp brazier west of the road · Climb ladders or inspect the Skybridge Memory Anchor',
      };
    case 'defeat_guardian':
      return {
        text: 'Defeat the Spire Guardian blocking the Broadcast Spire',
        hint: 'Pulse Echo Resonance [3] or Timed Parry [B] to shatter its shield · Use Heavy Attack [T]',
      };
    case 'activate_radio':
      return {
        text: 'Activate the Broadcast Spire Radio Transmitter',
        hint: 'Approach the glowing cyan console at the base of the Broadcast Spire and press [E]',
      };
    case 'enter_vault':
      return {
        text: 'Act 2: Enter the Echo Core Vault behind the Broadcast Spire',
        hint: 'Walk past the unlocked Spire Vault Gate north into the underground Zero-Point Chamber',
      };
    case 'confront_architect':
      return {
        text: 'Act 2: Confront Eve & The Architect at the Echo Core',
        hint: 'Interact [E] with the Zero-Point Core Console to decide the fate of humanity',
      };
    case 'prototype_complete':
      return {
        text: 'The Last Echo — Finale Complete',
        hint: 'Your decision reshaped 2189',
      };
  }
}

export interface ContextualHelpGuide {
  title: string;
  steps: string[];
  spoilerTip: string;
}

export function getContextualHelp(stage: MissionStage, flags: WorldFlags): ContextualHelpGuide {
  switch (stage) {
    case 'awaken':
    case 'get_echo':
      return {
        title: 'Getting Started in Sector 07',
        steps: [
          'Walk straight ahead toward the pedestal ringed with cyan light and press [E] to equip the Echo Device.',
          'Press [V] to switch between 3rd-Person and 1st-Person viewmodel arms, or [L] for your tactical flashlight.',
          'Plug in an Xbox/PlayStation controller or customize Windows keys anytime via Settings.',
        ],
        spoilerTip: 'Bonus: Explore the West Alcove for Story Log 01, materials, and the Sector 07 Armory Locker (Echo Plasma Blade).',
      };
    case 'investigate_door':
    case 'restore_relay':
      return {
        title: 'Solving the First Echo Puzzle',
        steps: [
          'Activate Echo Vision [Q] and select Trace [1] to reveal glowing footprints on the floor.',
          'Follow the footprints into the East Observation Bay.',
          'Switch to Memory [2] to replay Dr. Anya’s hologram and learn the 4-digit code.',
          'Switch to Resonance [3] beside the blinking red Auxiliary Power Relay and press [E] to restore power.',
        ],
        spoilerTip: `Exact solution: Synchronize the East Relay using Echo Resonance [3], then enter code ${BLAST_DOOR_CODE} on the Blast Door keypad.`,
      };
    case 'unlock_door':
      return {
        title: 'Opening the Sector 07 Blast Seal',
        steps: [
          'Walk north to the large steel Blast Door and interact [E] with the amber Keypad Terminal.',
          'Open your Field Pack [Tab] to upgrade your Crowbar, Plasma Blade, or Pulse Pistol with salvaged Alloy Scrap.',
        ],
        spoilerTip: `Enter ${BLAST_DOOR_CODE} into the keypad and press Enter.`,
      };
    case 'escape_city':
      return {
        title: 'Reaching the Surface',
        steps: [
          'Walk through the open Blast Door and up the breach ramp into the Forgotten City.',
          'Watch the shifting weather—rain softens your footsteps and reduces enemy detection range.',
        ],
        spoilerTip: 'Climb the West Apartment ladder [E] to scout high ground and find hidden supplies.',
      };
    case 'meet_marcus':
      return {
        title: 'Survivor Camp & Memory Alteration',
        steps: [
          'Speak [E] with Marcus beside the flickering campfire west of the main road.',
          'Inspect the glowing Skybridge Memory Anchor near the plaza center to alter the past: rebuild the high-ground skybridge or weaken plaza anomalies.',
          'Grab the Sector Arc Rifle from the Military Tactical Crate near the East Arcade.',
        ],
        spoilerTip: 'Marcus is marked as an amber dot on your radar near (-10, -50). Climb either ladder to cross the restored Skybridge!',
      };
    case 'defeat_guardian':
      return {
        title: 'Defeating the Spire Guardian Mini-Boss',
        steps: [
          'The Alpha Architect Sentinel shields itself with a golden resonance barrier.',
          'Activate Echo Resonance [3] nearby (or land a Timed Parry [B] / Heavy Attack [T]) to shatter its shield.',
          'Unleash upgraded Plasma Blade slashes, Heavy Attacks [T], or Arc Rifle beams while its shield is down!',
        ],
        spoilerTip: flags.memoryChoice === 'anomalies_suppressed'
          ? 'Your Anomaly Suppression memory choice slowed the Guardian’s shield recharge—press your advantage!'
          : 'Time Block [B] right before a strike for a Perfect Parry that reflects damage and staggers the boss.',
      };
    case 'activate_radio':
      return {
        title: 'Unlocking Act 2: The Echo Core Vault',
        steps: [
          'With the Spire Guardian defeated, interact [E] with the cyan Radio Transmitter console at the base of the Broadcast Spire.',
          'This unlocks the subterranean Echo Core Vault gate directly behind the Spire.',
        ],
        spoilerTip: 'Look for Story Log 04 nearby before stepping through the Spire Vault Gate.',
      };
    case 'enter_vault':
    case 'confront_architect':
      return {
        title: 'Act 2: The Echo Core Vault Finale',
        steps: [
          'Descend north through the open Spire Vault corridor (z < -84) into the Zero-Point Consciousness Chamber.',
          'Listen to Eve’s final log and confront The Architect at the glowing central Core Console [E].',
          'Choose one of 3 branching endings shaped by your Trust with Marcus and discovered Reality Fractures.',
        ],
        spoilerTip: 'Finding both Reality Fractures (West Lab Alcove & West City Overpass in Fracture [4] mode) unlocks the full Shatter the Archive ending.',
      };
    default:
      return {
        title: 'The Last Echo Complete',
        steps: [
          'Replay to test different Memory Alterations, Weapon Upgrades, and all 3 Branching Endings.',
        ],
        spoilerTip: 'Try alternating between 1st-Person viewmodel arms [V] and 3rd-Person combat!',
      };
  }
}

export function resolveEndingOutcome(endingId: EndingId, flags: WorldFlags): EndingOutcome {
  if (endingId === 'restore_humanity') {
    const marcusNote =
      flags.marcusFollowing || flags.marcusTrust >= 1
        ? ' Beside the Spire beacons, Marcus stands ready to guide the first wave of returning survivors.'
        : ' Across the empty skyline, cryo-chambers stir awake for the first time in decades.';
    return {
      id: 'restore_humanity',
      title: 'Ending I · The Great Awakening',
      subtitle: 'Humanity Restored to the Physical World',
      epilogue: `Subject 07 overrides the Architect’s lock and streams the consciousness archive back into the living world. The silver sky clears over the Forgotten City as billions of dormant echoes begin their return.${marcusNote}`,
      accentColor: '#5eead4',
    };
  }
  if (endingId === 'merge_lattice') {
    const eveNote = flags.watchedEveMemory
      ? ' Recognizing her promise from the ruined apartment window, Eve takes your hand as the golden lattice stabilizes.'
      : ' Inside the luminous vault, Eve’s echo welcomes you as the new guardian of memory.';
    return {
      id: 'merge_lattice',
      title: 'Ending II · Architects of Tomorrow',
      subtitle: 'Merged with the Zero-Point Echo Lattice',
      epilogue: `Rather than risk another extinction, Subject 07 merges directly with the Echo Core, rewriting the simulation so every preserved mind experiences true freedom without decay.${eveNote}`,
      accentColor: '#38bdf8',
    };
  }
  if (endingId === 'rewrite_timeline') {
    const clueCount = flags.investigationClues.length;
    return {
      id: 'rewrite_timeline',
      title: 'Ending IV · The Unwritten Future',
      subtitle: 'Eve’s Composite Paradox Unlocked',
      epilogue: `Armed with ${clueCount} pieces of Eve’s composite-memory investigation, Subject 07 realizes Eve was never a relic of Day Zero—she is a chorus echoing backward from a timeline that has not happened yet. Together, you project a third path beyond both preservation and collapse, letting humanity awaken with the wisdom of what is still to come.`,
      accentColor: '#a78bfa',
    };
  }
  const fractureNote =
    flags.fracturesFound >= 2
      ? ' Armed with both Reality Fractures, you expose every hidden layer of Project Zero Point before the final pulse shatters the spire.'
      : ' The golden rings fracture and fall silent, leaving the reclaimed Earth truly free.';
  return {
    id: 'shatter_archive',
    title: 'Ending III · Freedom in Ashes',
    subtitle: 'The Archive Shattered Forever',
    epilogue: `Subject 07 overloads the Zero-Point Core, ending the Architect’s synthetic eternity once and for all. No more ghosts, no more cages—whatever future remains belongs to the living.${fractureNote}`,
    accentColor: '#e09f3e',
  };
}

export function groundHeightAt(
  x: number,
  z: number,
  opts?: { currentY?: number; bridgeRestored?: boolean; projectionActive?: boolean },
): number {
  const curY = opts?.currentY ?? 0;

  // Echo Projection [5]: Temporary hard-light ramp up to the Safehouse Roof / West Balcony
  if (opts?.projectionActive && x >= -15.5 && x <= -11.5 && z >= -57.5 && z <= -50.8) {
    const t = Math.max(0, Math.min(1, (z + 57.5) / 6.7));
    return 1.8 + t * 3.6;
  }

  // Elevated Walkable Decks (West Apartment Balcony, East Overpass, & Reconstructed Echo Skybridge)
  if (curY >= 4.1) {
    // West Apartment Balcony / Rooftop (x in [-14.2, -10.0], z in [-50.8, -39.2])
    if (x >= -14.2 && x <= -10.0 && z >= -50.8 && z <= -39.2) {
      return 5.4;
    }
    // East Overpass High-Ground Platform (x in [10.0, 14.4], z in [-57.8, -46.0])
    if (x >= 10.0 && x <= 14.4 && z >= -57.8 && z <= -46.0) {
      return 5.4;
    }
    // Cause & Effect Reconstructed Echo Skybridge spanning West Balcony <-> East Overpass
    if (opts?.bridgeRestored && x >= -10.4 && x <= 10.4 && z >= -50.6 && z <= -46.4) {
      return 5.4;
    }
  }

  // Underground Maintenance Tunnel (East Plaza sub-level: x in [13.5..24.5], z in [-73..-54])
  if (x >= 13.5 && x <= 24.5 && z >= -73 && z <= -54) {
    if (x < 17.5) {
      const t = Math.max(0, Math.min(1, (x - 13.5) / 4.0));
      return 1.8 * (1 - t); // Smooth ramp down from 1.8 -> 0.0
    }
    return 0;
  }

  // Forgotten City Safehouse floor (flat interior slab at y = 1.85)
  if (x >= -19.5 && x <= -11.5 && z >= -68.5 && z <= -58.5) {
    return 1.85;
  }

  // Sector 07 Lab interior
  if (z >= -20) {
    return 0;
  }
  // Breach ramp up to city street
  if (z > -28) {
    const t = (-20 - z) / 8;
    return t * 1.8;
  }
  // Act 2 Echo Core Vault descent & chamber (behind Broadcast Spire, z < -84)
  if (z < -84) {
    if (z > -92) {
      const t = (z + 92) / 8; // 1 at -84 -> 0 at -92
      return t * 1.8;
    }
    return 0;
  }

  const base = 1.8;
  const distFromCenter = Math.hypot(x, z + 58);
  if (distFromCenter <= 34) {
    return base + Math.sin(x * 0.08) * Math.cos(z * 0.08) * 0.08;
  }
  const hillT = Math.min(1, (distFromCenter - 34) / 36);
  const smoothHill = hillT * hillT * (3 - 2 * hillT);
  const undulation = (Math.sin(x * 0.11) + Math.cos(z * 0.09)) * 1.1;
  return base + smoothHill * 7.5 + undulation * hillT;
}

export function resolveCircleAabbCollisions(
  x: number,
  z: number,
  radius: number,
  colliders: Aabb2D[],
  playerY = 0,
): { x: number; z: number; collided: boolean } {
  let px = x;
  let pz = z;
  let collided = false;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.active === false) continue;
      if (box.maxY !== undefined && playerY >= box.maxY) continue;

      const closestX = Math.max(box.minX, Math.min(px, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(pz, box.maxZ));
      const dx = px - closestX;
      const dz = pz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        collided = true;
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          px += (dx / dist) * overlap;
          pz += (dz / dist) * overlap;
        } else {
          const penLeft = Math.abs(px - box.minX);
          const penRight = Math.abs(box.maxX - px);
          const penMinZ = Math.abs(pz - box.minZ);
          const penMaxZ = Math.abs(box.maxZ - pz);
          const minPen = Math.min(penLeft, penRight, penMinZ, penMaxZ);
          if (minPen === penLeft) px = box.minX - radius;
          else if (minPen === penRight) px = box.maxX + radius;
          else if (minPen === penMinZ) pz = box.minZ - radius;
          else pz = box.maxZ + radius;
        }
      }
    }
  }

  return { x: px, z: pz, collided };
}

export function togglePlayerCameraMode(player: PlayerSnapshot): PlayerSnapshot {
  return {
    ...player,
    cameraMode: player.cameraMode === 'third' ? 'first' : 'third',
  };
}

export interface EnemyArchetypeConfig {
  kind: EnemyKind;
  name: string;
  maxHp: number;
  speed: number;
  detectRange: number;
  attackRange: number;
  telegraphDuration: number;
  recoveryDuration: number;
  damage: number;
  pointsReward: number;
  ammoDrop: number;
  respondsToNoise: boolean;
}

export const ENEMY_ARCHETYPES: Record<EnemyKind, EnemyArchetypeConfig> = {
  stalker: {
    kind: 'stalker',
    name: 'Echo Stalker',
    maxHp: 70,
    speed: 3.7,
    detectRange: 13.5,
    attackRange: 2.35,
    telegraphDuration: 0.85,
    recoveryDuration: 2.1,
    damage: 10,
    pointsReward: 30,
    ammoDrop: 4,
    respondsToNoise: true,
  },
  watcher: {
    kind: 'watcher',
    name: 'Watcher Sentinel',
    maxHp: 55,
    speed: 2.8,
    detectRange: 16.5,
    attackRange: 10.5,
    telegraphDuration: 1.05,
    recoveryDuration: 2.5,
    damage: 8,
    pointsReward: 35,
    ammoDrop: 5,
    respondsToNoise: false,
  },
  hollow: {
    kind: 'hollow',
    name: 'Memory Hollow',
    maxHp: 60,
    speed: 3.25,
    detectRange: 14.0,
    attackRange: 2.6,
    telegraphDuration: 0.9,
    recoveryDuration: 2.2,
    damage: 11,
    pointsReward: 40,
    ammoDrop: 5,
    respondsToNoise: false,
  },
  guardian: {
    kind: 'guardian',
    name: 'Spire Guardian · Alpha Sentinel',
    maxHp: 210,
    speed: 3.1,
    detectRange: 18.5,
    attackRange: 4.3,
    telegraphDuration: 1.1,
    recoveryDuration: 2.65,
    damage: 14,
    pointsReward: 120,
    ammoDrop: 10,
    respondsToNoise: false,
  },
};

export function evaluateEnemyPerception(params: {
  kind: EnemyKind;
  distToPlayer: number;
  playerCrouching: boolean;
  playerSprinting: boolean;
  hasNoiseDistraction: boolean;
  distToNoise: number;
  currentState: EnemyAiState;
  weather?: WeatherKind;
}): EnemyAiState {
  if (params.currentState === 'ko' || params.currentState === 'stunned') {
    return params.currentState;
  }
  const cfg = ENEMY_ARCHETYPES[params.kind];

  if (cfg.respondsToNoise && params.hasNoiseDistraction && params.distToNoise < 18) {
    return 'investigate';
  }

  let effectiveDetect = cfg.detectRange;
  if (params.playerCrouching) effectiveDetect *= 0.55;
  else if (params.playerSprinting) effectiveDetect *= 1.3;

  if (params.weather === 'echo_rain' || params.weather === 'thunderstorm') {
    effectiveDetect *= 0.82;
  }

  if (params.distToPlayer <= cfg.attackRange) {
    return 'telegraph';
  }
  if (params.distToPlayer <= effectiveDetect) {
    return 'chase';
  }
  return 'patrol';
}

export function serializeSaveFile(save: SaveFileV1): string {
  return JSON.stringify(save);
}

export function parseSaveFile(raw: string | null): SaveFileV1 | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SaveFileV1>;
    if (
      parsed.version !== 1 ||
      !parsed.player ||
      !parsed.survival ||
      !parsed.worldFlags ||
      typeof parsed.player.x !== 'number' ||
      typeof parsed.player.z !== 'number'
    ) {
      return null;
    }
    const hydratedPlayer: PlayerSnapshot = {
      ...createInitialPlayer(),
      ...parsed.player,
      weaponId: parsed.player.weaponId ?? 'crowbar',
      unlockedWeapons: Array.isArray(parsed.player.unlockedWeapons)
        ? parsed.player.unlockedWeapons
        : ['crowbar', 'pistol'],
      weaponUpgrades: {
        ...createInitialWeaponUpgrades(),
        ...(parsed.player.weaponUpgrades ?? {}),
      },
      weaponStatUpgrades: {
        ...createInitialWeaponStatUpgrades(),
        ...(parsed.player.weaponStatUpgrades ?? {}),
      },
      weaponDurability: {
        ...createInitialWeaponDurability(),
        ...(parsed.player.weaponDurability ?? {}),
      },
      combatPoints: typeof parsed.player.combatPoints === 'number' ? parsed.player.combatPoints : 0,
      flashlightOn: Boolean(parsed.player.flashlightOn),
    };
    const rawAlterations = Array.isArray(parsed.worldFlags.echoAlterations)
      ? parsed.worldFlags.echoAlterations
      : [];
    const mergedAlterations = new Set(rawAlterations);
    if (parsed.worldFlags.pastArmoryOpened) mergedAlterations.add('armory_door_opened');
    if (parsed.worldFlags.pastPowerRerouted) mergedAlterations.add('power_grid_rerouted');
    if (parsed.worldFlags.pastTunnelReleased || parsed.worldFlags.tunnelGateOpened) {
      mergedAlterations.add('tunnel_seal_released');
    }
    if (parsed.worldFlags.memoryChoice === 'bridge_restored') mergedAlterations.add('bridge_restored');
    if (parsed.worldFlags.memoryChoice === 'anomalies_suppressed') {
      mergedAlterations.add('anomalies_suppressed');
    }
    const hydratedFlags: WorldFlags = {
      ...createInitialWorldFlags(),
      ...parsed.worldFlags,
      memoryChoice: parsed.worldFlags.memoryChoice ?? 'none',
      pastArmoryOpened: Boolean(parsed.worldFlags.pastArmoryOpened),
      pastPowerRerouted: Boolean(parsed.worldFlags.pastPowerRerouted),
      pastTunnelReleased: Boolean(parsed.worldFlags.pastTunnelReleased),
      echoAlterations: Array.from(mergedAlterations),
      endingChosen: parsed.worldFlags.endingChosen ?? null,
      safehouseRepaired: Boolean(parsed.worldFlags.safehouseRepaired),
      tunnelGateOpened: Boolean(parsed.worldFlags.tunnelGateOpened),
      marcusFollowing: Boolean(parsed.worldFlags.marcusFollowing),
      echoUpgradeLevel: typeof parsed.worldFlags.echoUpgradeLevel === 'number' ? parsed.worldFlags.echoUpgradeLevel : 0,
      worldEventsTriggered:
        typeof parsed.worldFlags.worldEventsTriggered === 'number' ? parsed.worldFlags.worldEventsTriggered : 0,
      collectedPickupIds: Array.isArray(parsed.worldFlags.collectedPickupIds)
        ? parsed.worldFlags.collectedPickupIds
        : [],
      discoveredLogIds: Array.isArray(parsed.worldFlags.discoveredLogIds)
        ? parsed.worldFlags.discoveredLogIds
        : [],
      investigationClues: Array.isArray(parsed.worldFlags.investigationClues)
        ? parsed.worldFlags.investigationClues
        : [],
    };
    return {
      ...(parsed as SaveFileV1),
      safehouseStash: parsed.safehouseStash ?? {},
      player: hydratedPlayer,
      worldFlags: hydratedFlags,
    };
  } catch {
    return null;
  }
}
