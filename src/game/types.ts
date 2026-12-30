export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover' | 'photo';

export type GameOverReason = 'victory' | 'defeat' | null;

export type EndingId =
  | 'restore_humanity'
  | 'merge_lattice'
  | 'shatter_archive'
  | 'rewrite_timeline';

export type CameraMode = 'third' | 'first';

export type EchoMode = 'off' | 'trace' | 'memory' | 'resonance' | 'fracture' | 'projection';

export type WeaponId = 'crowbar' | 'plasma_blade' | 'pistol' | 'arc_rifle';

export type RegionId =
  | 'facility'
  | 'forgotten_city'
  | 'safehouse'
  | 'underground_tunnel'
  | 'echo_vault';

export type WeatherKind = 'clear_dusk' | 'overcast_mist' | 'echo_rain' | 'thunderstorm';

export type QualityPreset = 'low' | 'medium' | 'high';

export type TouchLayoutPreset = 'standard' | 'compact' | 'left_handed';

export type SaveSlotId = 'autosave' | 'slot_1' | 'slot_2' | 'slot_3';

export type InvestigationClueId =
  | 'clue_hospital_tag'
  | 'clue_neural_splice'
  | 'clue_future_timestamp';

export interface InvestigationClueDef {
  id: InvestigationClueId;
  title: string;
  location: string;
  summary: string;
  body: string;
}

export type BindableAction =
  | 'moveForward'
  | 'moveBack'
  | 'moveLeft'
  | 'moveRight'
  | 'jump'
  | 'sprint'
  | 'crouch'
  | 'dash'
  | 'attack'
  | 'heavyAttack'
  | 'blockParry'
  | 'interact'
  | 'echoToggle'
  | 'cameraSwitch'
  | 'weaponNext'
  | 'throwDecoy'
  | 'flashlight'
  | 'quickHeal'
  | 'inventory'
  | 'journal';

export type KeyBindings = Record<BindableAction, string>;

export type ItemId =
  | 'cloth'
  | 'medicinal_plant'
  | 'metal_scrap'
  | 'energy_crystal'
  | 'medkit'
  | 'noise_distraction'
  | 'echo_battery'
  | 'ration'
  | 'pistol_ammo';

export interface InventoryItemDef {
  id: ItemId;
  name: string;
  category: 'material' | 'consumable' | 'tactical';
  description: string;
  usable: boolean;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  shortName: string;
  role: string;
  kind: 'melee' | 'ranged';
  damage: number;
  hollowBonusMultiplier: number;
  cooldown: number;
  range: number;
  ammoCost: number;
  accentColor: string;
}

export interface StoryLogDef {
  id: string;
  title: string;
  author: string;
  region: RegionId;
  summary: string;
  body: string;
}

export interface CraftingRecipe {
  id: string;
  name: string;
  description: string;
  ingredients: Array<{ itemId: ItemId; qty: number }>;
  outputItemId?: ItemId;
  outputQty?: number;
  upgradeBackpack?: boolean;
  unlockWeapon?: WeaponId;
}

export type MissionStage =
  | 'awaken'
  | 'get_echo'
  | 'investigate_door'
  | 'restore_relay'
  | 'unlock_door'
  | 'escape_city'
  | 'meet_marcus'
  | 'defeat_guardian'
  | 'activate_radio'
  | 'enter_vault'
  | 'confront_architect'
  | 'prototype_complete';

export interface SurvivalStats {
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  hunger: number; // 0..100 (100 = fed)
  temperature: number; // Celsius, 36.6 nominal
  echoEnergy: number; // 0..100
  maxEchoEnergy: number;
}

export type WeaponStatKey = 'damage' | 'range' | 'durability';

export interface WeaponStatLevels {
  damage: number;
  range: number;
  durability: number;
}

export type EnemyBehaviorTier = 'patrol' | 'investigate' | 'aggressive';

export type EnvironmentalSoundKind =
  | 'gunshot'
  | 'decoy'
  | 'physics_impact'
  | 'footstep'
  | 'echo_pulse'
  | 'door_slam';

export interface EnvironmentalSoundEvent {
  id: string;
  kind: EnvironmentalSoundKind;
  x: number;
  z: number;
  radius: number;
  loudness: number; // 0.3..1.5 priority weight
  remaining: number;
  maxDuration: number;
}

export type StealthStatus = 'exposed' | 'crouched' | 'hidden_cover' | 'safe_zone';

export type MemoryAlterationId =
  | 'armory_door_opened'
  | 'power_grid_rerouted'
  | 'tunnel_seal_released'
  | 'bridge_restored'
  | 'anomalies_suppressed';

export interface NearestThreatHud {
  name: string;
  behavior: EnemyBehaviorTier;
  distance: number;
  suspicion?: number; // 0..100
  triggerReason?: string;
}

export interface PlayerSnapshot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  cameraMode: CameraMode;
  weaponId: WeaponId;
  unlockedWeapons: WeaponId[];
  weaponUpgrades: Record<WeaponId, number>;
  weaponStatUpgrades: Record<WeaponId, WeaponStatLevels>;
  weaponDurability: Record<WeaponId, number>;
  combatPoints: number;
  ammo: number;
  crouching: boolean;
  flashlightOn: boolean;
  hasEchoDevice: boolean;
  echoMode: EchoMode;
}

export type MemoryAlterationChoice = 'none' | 'bridge_restored' | 'anomalies_suppressed';

export interface WorldFlags {
  labPowerRestored: boolean;
  blastDoorUnlocked: boolean;
  armoryUnlocked: boolean;
  discoveredCode: boolean;
  watchedAnyaMemory: boolean;
  watchedEveMemory: boolean;
  watchedArchitectFracture: boolean;
  memoryChoice: MemoryAlterationChoice;
  pastArmoryOpened: boolean;
  pastPowerRerouted: boolean;
  pastTunnelReleased: boolean;
  echoAlterations: MemoryAlterationId[];
  safehouseRepaired: boolean;
  tunnelGateOpened: boolean;
  marcusTrust: number; // -2 to +3
  marcusSpoken: boolean;
  marcusHelped: boolean;
  marcusFollowing: boolean;
  echoUpgradeLevel: number; // 0..3
  bossDefeated: boolean;
  radioActivated: boolean;
  vaultUnlocked: boolean;
  endingChosen: EndingId | null;
  fracturesFound: number;
  enemiesDefeated: number;
  worldEventsTriggered: number;
  collectedPickupIds: string[];
  discoveredLogIds: string[];
  investigationClues: InvestigationClueId[];
}

export interface SubtitleCue {
  id: string;
  speaker: string;
  text: string;
  accent?: 'echo' | 'system' | 'npc' | 'architect';
  expiresAt: number;
}

export interface InteractPrompt {
  id: string;
  label: string;
  sublabel?: string;
  requiresEcho?: EchoMode;
}

export interface GameSettings {
  quality: QualityPreset;
  mouseSensitivity: number; // 0.5..2.0
  touchAimSensitivity: number; // 0.5..2.0
  touchButtonScale: number; // 0.8..1.35
  touchLayout: TouchLayoutPreset;
  autoAim: boolean;
  haptics: boolean;
  minimalHud: boolean;
  subtitles: boolean;
  voicedLogs: boolean;
  invertY: boolean;
  muted: boolean;
  touchControls: boolean;
  showWindowsActionBar: boolean;
  keyBindings: KeyBindings;
}

export interface MinimapEntity {
  x: number;
  z: number;
  kind: 'enemy' | 'boss' | 'objective' | 'npc' | 'echo' | 'sound';
  alerted?: boolean;
  behavior?: EnemyBehaviorTier;
  soundRadius?: number;
}

export interface BossHudStatus {
  active: boolean;
  name: string;
  hp: number;
  maxHp: number;
  shielded: boolean;
  shieldTimer: number;
  phase: 1 | 2;
}

export interface CompanionHudStatus {
  active: boolean;
  name: string;
  hp: number;
  maxHp: number;
  stateLabel: string;
}

export interface HudSnapshot {
  phase: GamePhase;
  gameOverReason: GameOverReason;
  endingChosen: EndingId | null;
  region: RegionId;
  weather: WeatherKind;
  missionStage: MissionStage;
  objectiveText: string;
  objectiveHint: string;
  survival: SurvivalStats;
  cameraMode: CameraMode;
  weaponId: WeaponId;
  unlockedWeapons: WeaponId[];
  weaponUpgrades: Record<WeaponId, number>;
  weaponStatUpgrades: Record<WeaponId, WeaponStatLevels>;
  weaponDurability: Record<WeaponId, number>;
  combatPoints: number;
  ammo: number;
  crouching: boolean;
  stealthStatus: StealthStatus;
  activeSafePointName: string | null;
  nearestThreat: NearestThreatHud | null;
  blocking: boolean;
  parryFlash: number;
  flashlightOn: boolean;
  dashReady: boolean;
  hasEchoDevice: boolean;
  echoMode: EchoMode;
  projectionTimer: number;
  projectionMaxTimer: number;
  inventory: Partial<Record<ItemId, number>>;
  safehouseStash: Partial<Record<ItemId, number>>;
  backpackCapacity: number;
  worldFlags: WorldFlags;
  bossStatus: BossHudStatus | null;
  companionStatus: CompanionHudStatus | null;
  worldEventBanner: string | null;
  gamepadConnected: boolean;
  interactPrompt: InteractPrompt | null;
  subtitle: SubtitleCue | null;
  elapsedSeconds: number;
  damageFlash: number;
  echoPulseFlash: number;
  pointerLocked: boolean;
  playerPos: { x: number; z: number; yaw: number };
  minimapEntities: MinimapEntity[];
  activeEnemyWarning: string | null;
  lockedTarget?: { name: string; hp: number; maxHp: number; distance: number } | null;
  noiseLevel?: number;
  noiseLabel?: 'Silent' | 'Low' | 'Moderate' | 'Loud';
  qualityPreset?: QualityPreset;
}

export interface SaveFileV1 {
  version: 1;
  savedAt: number;
  slotId?: SaveSlotId;
  slotLabel?: string;
  elapsedSeconds: number;
  missionStage: MissionStage;
  region: RegionId;
  player: PlayerSnapshot;
  survival: SurvivalStats;
  inventory: Partial<Record<ItemId, number>>;
  safehouseStash?: Partial<Record<ItemId, number>>;
  backpackCapacity: number;
  worldFlags: WorldFlags;
}

export interface SaveSlotSummary {
  slotId: SaveSlotId;
  label: string;
  exists: boolean;
  corrupted?: boolean;
  savedAt?: number;
  elapsedSeconds?: number;
  region?: RegionId;
  missionStage?: MissionStage;
  cluesFound?: number;
  safehouseRepaired?: boolean;
  marcusFollowing?: boolean;
}

export interface Aabb2D {
  id?: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  active?: boolean;
  maxY?: number; // Optional ceiling height so player can walk OVER elevated platforms/bridges
}

export type EnemyKind = 'stalker' | 'watcher' | 'hollow' | 'guardian';

export type EnemyAiState =
  | 'patrol'
  | 'investigate'
  | 'search'
  | 'chase'
  | 'telegraph'
  | 'attack'
  | 'stunned'
  | 'recover'
  | 'ko';

export interface DialogueChoice {
  id: string;
  label: string;
  effectHint?: string;
  requiresItem?: ItemId;
  trustDelta: number;
  responseSpeaker: string;
  responseText: string;
  grantAmmo?: number;
  grantMedkit?: boolean;
  consumeItem?: ItemId;
  marksHelped?: boolean;
  recruitCompanion?: boolean;
}

export interface EndingOutcome {
  id: EndingId;
  title: string;
  subtitle: string;
  epilogue: string;
  accentColor: string;
}
