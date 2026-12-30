import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  applyMitigatedPlayerDamage,
  applyWeaponStatUpgrade,
  computeEnemyKillReward,
  computeWeaponMaxDurability,
  computeWeaponRange,
  createInitialInventory,
  createInitialPlayer,
  createInitialSurvival,
  createInitialWeaponDurability,
  createInitialWeaponStatUpgrades,
  createInitialWorldFlags,
  groundHeightAt,
  repairWeaponDurability,
  resolveEndingOutcome,
} from '../rules';
import type { SaveFileV1 } from '../types';
import {
  applyEchoDeviceUpgrade,
  applySafehouseRepair,
  ECHO_ABILITY_META,
  getMaxEchoEnergy,
  getProjectionDuration,
  transferStashItem,
} from './EchoManager';
import {
  evaluateBestAudibleSound,
  evaluateCompanionDecision,
  evaluateEnemyVisibility,
  evaluateReactivePerception,
  mapAiStateToBehavior,
} from './EnemyAI';
import { solveBotLocomotion, solveHumanLocomotion } from './LocomotionSolver';
import {
  PHOTO_FILTER_ORDER,
  buildCompositeCssFilter,
  clampPhotoSettings,
  computeBokehUniforms,
  createDefaultPhotoSettings,
  createInitialPhotoCamera,
  stepPhotoCamera,
} from './PhotoMode';
import {
  computeGraphicsProfile,
  computeLockOnYaw,
  computeStealthNoiseLevel,
  findLockOnTarget,
  nextQualityPreset,
} from './CombatFeel';
import {
  applyPastMemoryAlteration,
  evaluateStealthStatus,
  getEchoAlterationEntries,
  isAlterationPersisted,
  isLineOfSightBlocked,
} from './MemoryAlterationSystem';
import { PhysicsWorld } from './PhysicsWorld';
import {
  deleteSaveSlot,
  exportSaveJson,
  getMostRecentSave,
  importSaveJson,
  listSaveSlots,
  loadFromSlot,
  saveToSlot,
  type StorageLike,
} from './SaveManager';
import { WorldStreamer } from './WorldStreamer';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

function makeSampleSave(overrides?: Partial<SaveFileV1>): SaveFileV1 {
  return {
    version: 1,
    savedAt: 1700000000000,
    elapsedSeconds: 185,
    missionStage: 'meet_marcus',
    region: 'forgotten_city',
    player: createInitialPlayer(),
    survival: createInitialSurvival(),
    inventory: createInitialInventory(),
    safehouseStash: { medkit: 1 },
    backpackCapacity: 8,
    worldFlags: {
      ...createInitialWorldFlags(),
      safehouseRepaired: true,
      investigationClues: ['clue_hospital_tag', 'clue_neural_splice'],
    },
    ...overrides,
  };
}

test('SaveManager saves, lists, loads, deletes, and finds most recent save across slots', () => {
  const store = createMemoryStorage();
  const older = makeSampleSave({ savedAt: 1000, region: 'facility' });
  const newer = makeSampleSave({ savedAt: 5000, region: 'safehouse' });

  assert.equal(saveToSlot('slot_1', older, store).ok, true);
  assert.equal(saveToSlot('autosave', newer, store).ok, true);

  const slots = listSaveSlots(store);
  assert.equal(slots.length, 4);
  assert.equal(slots.find((s) => s.slotId === 'autosave')?.exists, true);
  assert.equal(slots.find((s) => s.slotId === 'slot_1')?.exists, true);
  assert.equal(slots.find((s) => s.slotId === 'slot_2')?.exists, false);

  const recent = getMostRecentSave(store);
  assert.equal(recent?.region, 'safehouse');

  const loaded = loadFromSlot('slot_1', store);
  assert.equal(loaded.corrupted, false);
  assert.equal(loaded.save?.worldFlags.investigationClues.length, 2);

  assert.equal(deleteSaveSlot('slot_1', store), true);
  assert.equal(loadFromSlot('slot_1', store).save, null);
});

test('SaveManager detects corrupted slot data and handles JSON export/import cleanly', () => {
  const store = createMemoryStorage();
  store.setItem('the_last_echo_slot_slot_2_v1', '{broken-json');

  const slots = listSaveSlots(store);
  const slot2 = slots.find((s) => s.slotId === 'slot_2');
  assert.equal(slot2?.exists, true);
  assert.equal(slot2?.corrupted, true);

  const sample = makeSampleSave();
  const exported = exportSaveJson(sample);
  const imported = importSaveJson(exported);
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.equal(imported.save.safehouseStash?.medkit, 1);
  }

  const badImport = importSaveJson('{"version": 99}');
  assert.equal(badImport.ok, false);
});

test('EnemyAI reacts to gunshots, flashlight, Echo Vision on Hollows, and Last Known Location search', () => {
  // Gunshot alerts Stalker from 20m away even out of sight range
  const gunshot = evaluateReactivePerception({
    kind: 'stalker',
    distToPlayer: 22,
    playerCrouching: false,
    playerSprinting: false,
    playerFlashlightOn: false,
    playerEchoMode: 'off',
    hasNoiseDistraction: false,
    distToNoise: 99,
    weaponNoiseActive: true,
    distToWeaponNoise: 19,
    currentState: 'patrol',
    hasLastKnownPos: false,
    searchTimer: 0,
  });
  assert.equal(gunshot.nextState, 'investigate');
  assert.equal(gunshot.alertSource, 'gunshot');

  // Flashlight expands detection range so a Watcher spots player at 20m
  const flashlight = evaluateReactivePerception({
    kind: 'watcher',
    distToPlayer: 20,
    playerCrouching: false,
    playerSprinting: false,
    playerFlashlightOn: true,
    playerEchoMode: 'off',
    hasNoiseDistraction: false,
    distToNoise: 99,
    weaponNoiseActive: false,
    distToWeaponNoise: 99,
    currentState: 'patrol',
    hasLastKnownPos: false,
    searchTimer: 0,
  });
  assert.equal(flashlight.nextState, 'chase');
  assert.equal(flashlight.alertSource, 'flashlight');

  // Memory Hollow reacts strongly to Echo Vision
  const hollowEcho = evaluateReactivePerception({
    kind: 'hollow',
    distToPlayer: 18,
    playerCrouching: false,
    playerSprinting: false,
    playerFlashlightOn: false,
    playerEchoMode: 'trace',
    hasNoiseDistraction: false,
    distToNoise: 99,
    weaponNoiseActive: false,
    distToWeaponNoise: 99,
    currentState: 'patrol',
    hasLastKnownPos: false,
    searchTimer: 0,
  });
  assert.equal(hollowEcho.nextState, 'chase');
  assert.equal(hollowEcho.alertSource, 'echo');

  // Breaking sight during chase transitions into Last Known Location search
  const searchLkl = evaluateReactivePerception({
    kind: 'stalker',
    distToPlayer: 25,
    playerCrouching: true,
    playerSprinting: false,
    playerFlashlightOn: false,
    playerEchoMode: 'off',
    hasNoiseDistraction: false,
    distToNoise: 99,
    weaponNoiseActive: false,
    distToWeaponNoise: 99,
    currentState: 'chase',
    hasLastKnownPos: true,
    searchTimer: 4.5,
  });
  assert.equal(searchLkl.nextState, 'search');
  assert.equal(searchLkl.alertSource, 'search');
});

test('Companion Marcus engages threats within 16.5m and regroups when far', () => {
  const engage = evaluateCompanionDecision({
    following: true,
    distToPlayer: 3,
    nearestThreatDist: 11,
    fireCooldown: 0,
    inCombatRegion: true,
  });
  assert.equal(engage.mode, 'engage');
  assert.equal(engage.shouldFire, true);

  const regroup = evaluateCompanionDecision({
    following: true,
    distToPlayer: 9,
    nearestThreatDist: null,
    fireCooldown: 1,
    inCombatRegion: true,
  });
  assert.equal(regroup.mode, 'follow');
  assert.equal(regroup.stateLabel, 'Regrouping');
});

test('EchoManager supports 5 abilities, Echo calibration, Safehouse repair, stash transfer, and Echo Projection ramp elevation', () => {
  assert.equal(ECHO_ABILITY_META.length, 5);
  assert.equal(ECHO_ABILITY_META[4].mode, 'projection');
  assert.equal(getMaxEchoEnergy(2), 150);
  assert.equal(getProjectionDuration(2), 20);

  const upgraded = applyEchoDeviceUpgrade({ metal_scrap: 2, energy_crystal: 2 }, 0);
  assert.equal(upgraded.success, true);
  assert.equal(upgraded.echoUpgradeLevel, 1);
  assert.equal(upgraded.maxEchoEnergy, 125);

  const repaired = applySafehouseRepair({ metal_scrap: 2, energy_crystal: 1 });
  assert.equal(repaired.success, true);
  assert.equal(repaired.inventory.metal_scrap, undefined);

  const transferred = transferStashItem({ medkit: 2 }, { ration: 1 }, 'medkit', 12);
  assert.equal(transferred.ok, true);
  assert.equal(transferred.source.medkit, 1);
  assert.equal(transferred.target.medkit, 1);

  // Echo Projection ramp raises player smoothly from Safehouse to West Balcony
  const withoutProjection = groundHeightAt(-13.5, -52.0, { projectionActive: false });
  const withProjection = groundHeightAt(-13.5, -52.0, { projectionActive: true });
  assert.ok(withProjection > withoutProjection + 2.5);

  // 4th Ending resolves cleanly when Eve's composite clues are found
  const flags = {
    ...createInitialWorldFlags(),
    investigationClues: [
      'clue_hospital_tag',
      'clue_neural_splice',
      'clue_future_timestamp',
    ] as SaveFileV1['worldFlags']['investigationClues'],
  };
  const ending4 = resolveEndingOutcome('rewrite_timeline', flags);
  assert.match(ending4.title, /Unwritten Future/);
});

test('EnemyAI implements distinct Patrol, Investigate (environmental sounds), Aggressive, Cover hiding & Safe Point immunity', () => {
  assert.equal(mapAiStateToBehavior('patrol'), 'patrol');
  assert.equal(mapAiStateToBehavior('investigate'), 'investigate');
  assert.equal(mapAiStateToBehavior('search'), 'investigate');
  assert.equal(mapAiStateToBehavior('chase'), 'aggressive');
  assert.equal(mapAiStateToBehavior('telegraph'), 'aggressive');

  // Physics debris noise triggers Investigate state cleanly
  const physAlert = evaluateReactivePerception({
    kind: 'stalker',
    distToPlayer: 20,
    playerCrouching: true,
    playerSprinting: false,
    playerFlashlightOn: false,
    playerEchoMode: 'off',
    hasNoiseDistraction: false,
    distToNoise: 99,
    weaponNoiseActive: false,
    distToWeaponNoise: 99,
    physicsNoiseActive: true,
    distToPhysicsNoise: 12,
    currentState: 'patrol',
    hasLastKnownPos: false,
    searchTimer: 0,
  });
  assert.equal(physAlert.behavior, 'investigate');
  assert.equal(physAlert.alertSource, 'physics_noise');

  // Hiding behind cover breaks sight & prevents Aggressive state at 6m
  const hiddenCover = evaluateReactivePerception({
    kind: 'stalker',
    distToPlayer: 6,
    playerCrouching: true,
    playerSprinting: false,
    playerFlashlightOn: false,
    playerEchoMode: 'off',
    hasNoiseDistraction: false,
    distToNoise: 99,
    weaponNoiseActive: false,
    distToWeaponNoise: 99,
    currentState: 'chase',
    hasLastKnownPos: true,
    searchTimer: 5,
    playerHiddenInCover: true,
    lineOfSightBlocked: true,
  });
  assert.equal(hiddenCover.behavior, 'investigate');
  assert.equal(hiddenCover.nextState, 'search');

  // Safe Point completely blocks Aggressive attacks even at close proximity
  const inSafePoint = evaluateReactivePerception({
    kind: 'stalker',
    distToPlayer: 2.0,
    playerCrouching: false,
    playerSprinting: false,
    playerFlashlightOn: true,
    playerEchoMode: 'off',
    hasNoiseDistraction: false,
    distToNoise: 99,
    weaponNoiseActive: false,
    distToWeaponNoise: 99,
    currentState: 'chase',
    hasLastKnownPos: false,
    searchTimer: 0,
    playerInSafePoint: true,
  });
  assert.equal(inSafePoint.behavior, 'patrol');

  // Single-attacker token keeps second close enemy in chase instead of simultaneous lethal telegraph
  const throttled = evaluateReactivePerception({
    kind: 'stalker',
    distToPlayer: 1.8,
    playerCrouching: false,
    playerSprinting: false,
    playerFlashlightOn: false,
    playerEchoMode: 'off',
    hasNoiseDistraction: false,
    distToNoise: 99,
    weaponNoiseActive: false,
    distToWeaponNoise: 99,
    currentState: 'chase',
    hasLastKnownPos: true,
    searchTimer: 5,
    canAcquireAttackToken: false,
  });
  assert.equal(throttled.nextState, 'chase');
  assert.equal(throttled.behavior, 'aggressive');
});

test('MemoryAlterationSystem permanently opens blocked doors, reroutes city power, and evaluates cover & shelter Safe Points', () => {
  const baseFlags = createInitialWorldFlags();
  const armory = applyPastMemoryAlteration(baseFlags, 'armory_door_opened');
  assert.equal(armory.applied, true);
  assert.equal(armory.nextFlags.pastArmoryOpened, true);
  assert.equal(armory.nextFlags.armoryUnlocked, true);

  const power = applyPastMemoryAlteration(armory.nextFlags, 'power_grid_rerouted');
  assert.equal(power.applied, true);
  assert.equal(power.nextFlags.pastPowerRerouted, true);

  const tunnel = applyPastMemoryAlteration(power.nextFlags, 'tunnel_seal_released');
  assert.equal(tunnel.applied, true);
  assert.equal(tunnel.nextFlags.tunnelGateOpened, true);

  // Safe Point inside East Courtyard Shelter House
  const shelterCheck = evaluateStealthStatus({ x: 15.5, z: -40.0, crouching: false, coverBoxes: [] });
  assert.equal(shelterCheck.status, 'safe_zone');
  assert.match(shelterCheck.safePoint?.name ?? '', /Shelter House/);

  // Crouching behind cover wall blocks line of sight and marks player hidden_cover
  const coverBox = [{ id: 'barrier', minX: -2, maxX: 2, minZ: -10.5, maxZ: -9.5, active: true }];
  assert.equal(isLineOfSightBlocked(0, -14, 0, -8, coverBox), true);
  const coverCheck = evaluateStealthStatus({ x: 0, z: -8.6, crouching: true, coverBoxes: coverBox });
  assert.equal(coverCheck.status, 'hidden_cover');
});

test('PhysicsWorld (cannon-es) simulates gravity, impulse launches, and emits impact sound events', () => {
  const phys = new PhysicsWorld(-18);
  const crate = phys.addDynamicBox('test_crate', 10, { x: 0, y: 3.5, z: 0 }, { x: 0.4, y: 0.4, z: 0.4 });
  const startY = crate.body.position.y;
  let impactEvents = 0;

  for (let i = 0; i < 45; i++) {
    const sounds = phys.step(1 / 60);
    impactEvents += sounds.length;
  }

  assert.ok(crate.body.position.y < startY - 2.0, 'Gravity should pull crate down onto ground plane');
  assert.ok(impactEvents >= 1, 'Falling crate impact should emit an acoustic sound event for Enemy AI');

  // Applying combat impulse moves the crate forward
  const preX = crate.body.position.x;
  phys.applyImpulse('test_crate', 60, 10, 0);
  for (let i = 0; i < 12; i++) {
    phys.step(1 / 60);
  }
  assert.ok(crate.body.position.x > preX + 0.35, 'Impulse should launch physics crate horizontally');
});

test('WorldStreamer culls off-screen distant chunks and preloads movement look-ahead chunks', () => {
  const streamer = new WorldStreamer();
  const aheadObj = new THREE.Group();
  const behindFarObj = new THREE.Group();
  const nearbyObj = new THREE.Group();

  streamer.registerChunk({
    id: 'ahead_chunk',
    region: 'forgotten_city',
    center: new THREE.Vector3(0, 2, -62),
    radius: 8,
    root: aheadObj,
  });
  streamer.registerChunk({
    id: 'behind_far_chunk',
    region: 'forgotten_city',
    center: new THREE.Vector3(0, 2, 15),
    radius: 8,
    root: behindFarObj,
  });
  streamer.registerChunk({
    id: 'nearby_chunk',
    region: 'forgotten_city',
    center: new THREE.Vector3(4, 2, -38),
    radius: 6,
    root: nearbyObj,
  });

  const cam = new THREE.PerspectiveCamera(64, 16 / 9, 0.1, 200);
  cam.position.set(0, 3.5, -35);
  cam.lookAt(0, 2, -70);
  cam.updateMatrixWorld();

  const res = streamer.update({
    camera: cam,
    playerPos: { x: 0, y: 1.8, z: -38 },
    playerVelocity: { x: 0, z: -6 },
    currentRegion: 'forgotten_city',
    quality: 'medium',
  });

  assert.equal(aheadObj.visible, true);
  assert.equal(nearbyObj.visible, true);
  assert.equal(behindFarObj.visible, false);
  assert.equal(res.visibleChunks, 2);
});

test('Combat balance prevents instant kills via I-frames, awards ammo & Combat Points on kills, and upgrades Damage/Range/Durability', () => {
  // First hit applies capped damage and grants 1.2s I-frames; immediate second hit deals 0
  const hit1 = applyMitigatedPlayerDamage({ currentHealth: 100, rawDamage: 12, damageIframes: 0 });
  assert.equal(hit1.appliedDamage, 12);
  assert.equal(hit1.nextHealth, 88);
  assert.ok(hit1.nextIframes >= 1.0);

  const hit2 = applyMitigatedPlayerDamage({
    currentHealth: hit1.nextHealth,
    rawDamage: 14,
    damageIframes: hit1.nextIframes,
  });
  assert.equal(hit2.appliedDamage, 0);
  assert.equal(hit2.nextHealth, 88);

  // Enemy kills award Combat Points + Pulse Cells ammo
  const stalkerDrop = computeEnemyKillReward('stalker', ['crowbar', 'pistol']);
  assert.ok(stalkerDrop.points >= 25);
  assert.ok(stalkerDrop.ammo >= 3);

  // Spend Combat Points to upgrade Damage, Range, and Durability + Repair worn weapon
  const stats = createInitialWeaponStatUpgrades();
  const dur = createInitialWeaponDurability();
  const upDmg = applyWeaponStatUpgrade({
    combatPoints: 100,
    weaponId: 'pistol',
    stat: 'damage',
    unlockedWeapons: ['crowbar', 'pistol'],
    weaponStatUpgrades: stats,
    weaponDurability: dur,
  });
  assert.equal(upDmg.success, true);
  assert.equal(upDmg.weaponStatUpgrades.pistol.damage, 1);

  const upRange = applyWeaponStatUpgrade({
    combatPoints: upDmg.combatPoints,
    weaponId: 'pistol',
    stat: 'range',
    unlockedWeapons: ['crowbar', 'pistol'],
    weaponStatUpgrades: upDmg.weaponStatUpgrades,
    weaponDurability: upDmg.weaponDurability,
  });
  assert.equal(upRange.success, true);
  assert.ok(computeWeaponRange('pistol', upRange.weaponStatUpgrades.pistol.range) > computeWeaponRange('pistol', 0));

  const upDur = applyWeaponStatUpgrade({
    combatPoints: upRange.combatPoints,
    weaponId: 'pistol',
    stat: 'durability',
    unlockedWeapons: ['crowbar', 'pistol'],
    weaponStatUpgrades: upRange.weaponStatUpgrades,
    weaponDurability: upRange.weaponDurability,
  });
  assert.equal(upDur.success, true);
  const newMaxDur = computeWeaponMaxDurability('pistol', upDur.weaponStatUpgrades.pistol.durability);
  assert.equal(upDur.weaponDurability.pistol, newMaxDur);

  const repaired = repairWeaponDurability({
    combatPoints: 50,
    weaponId: 'pistol',
    weaponStatUpgrades: upDur.weaponStatUpgrades,
    weaponDurability: { ...upDur.weaponDurability, pistol: 40 },
  });
  assert.equal(repaired.success, true);
  assert.equal(repaired.weaponDurability.pistol, newMaxDur);
});

test('EnemyAI directional FOV visibility check respects facing cone, behind-back stealth, and solid wall occlusion', () => {
  // Enemy at (0, 0) facing North (yaw = 0 -> forward vector (0, -1))
  const inFront = evaluateEnemyVisibility({
    enemyX: 0,
    enemyZ: 0,
    enemyYaw: 0,
    playerX: 0,
    playerZ: -10,
    maxRange: 14,
  });
  assert.equal(inFront.visible, true);
  assert.equal(inFront.inDirectCone, true);

  // Player 8m behind enemy's back (z = +8) is NOT spotted while sneaking quietly
  const behindBack = evaluateEnemyVisibility({
    enemyX: 0,
    enemyZ: 0,
    enemyYaw: 0,
    playerX: 0,
    playerZ: 8,
    maxRange: 14,
  });
  assert.equal(behindBack.visible, false);
  assert.equal(behindBack.inDirectCone, false);

  // Solid structural wall between enemy and player blocks visibility even directly in front
  const wallBox = [{ id: 'plaza_wall', minX: -4, maxX: 4, minZ: -6, maxZ: -5, active: true }];
  const blockedByWall = evaluateEnemyVisibility({
    enemyX: 0,
    enemyZ: 0,
    enemyYaw: 0,
    playerX: 0,
    playerZ: -10,
    maxRange: 14,
    occluders: wallBox,
  });
  assert.equal(blockedByWall.losBlocked, true);
  assert.equal(blockedByWall.visible, false);
});

test('EnemyAI sound event bus evaluates loudness, weather masking, and Patrol -> Investigate -> Aggressive transitions', () => {
  const soundEvents = [
    { id: 's1', kind: 'footstep' as const, x: 0, z: -9, radius: 12, loudness: 0.6, remaining: 2.0, maxDuration: 2.0 },
    { id: 's2', kind: 'gunshot' as const, x: 4, z: -16, radius: 24, loudness: 1.25, remaining: 4.5, maxDuration: 5.0 },
  ];

  // Gunshot beats footsteps even though farther away
  const best = evaluateBestAudibleSound({
    kind: 'stalker',
    enemyX: 0,
    enemyZ: 0,
    soundEvents,
    weather: 'clear_dusk',
  });
  assert.ok(best);
  assert.equal(best.event.kind, 'gunshot');

  // Thunderstorm dampens distant footstep hearing radius
  const stormQuiet = evaluateBestAudibleSound({
    kind: 'watcher',
    enemyX: 0,
    enemyZ: 0,
    soundEvents: [{ id: 's3', kind: 'footstep', x: 0, z: -10, radius: 11, loudness: 0.6, remaining: 1.5, maxDuration: 2 }],
    weather: 'thunderstorm',
  });
  assert.equal(stormQuiet, null);

  // Transition 1: Out-of-sight gunshot moves enemy from Patrol -> Investigate with target coordinates
  const toInvestigate = evaluateReactivePerception({
    kind: 'stalker',
    distToPlayer: 18,
    playerCrouching: true,
    playerSprinting: false,
    playerFlashlightOn: false,
    playerEchoMode: 'off',
    hasNoiseDistraction: false,
    distToNoise: 99,
    weaponNoiseActive: false,
    distToWeaponNoise: 99,
    soundEvents,
    enemyX: 0,
    enemyZ: 0,
    enemyYaw: 0,
    playerX: 4,
    playerZ: -18,
    currentState: 'patrol',
    hasLastKnownPos: false,
    searchTimer: 0,
    suspicion: 0,
  });
  assert.equal(toInvestigate.behavior, 'investigate');
  assert.deepEqual(toInvestigate.investigateTarget, { x: 4, z: -16 });
  assert.ok(toInvestigate.suspicion >= 50);

  // Transition 2: Unobstructed player directly in vision cone escalates Investigate -> Aggressive
  const toAggressive = evaluateReactivePerception({
    kind: 'stalker',
    distToPlayer: 7.5,
    playerCrouching: false,
    playerSprinting: false,
    playerFlashlightOn: false,
    playerEchoMode: 'off',
    hasNoiseDistraction: false,
    distToNoise: 99,
    weaponNoiseActive: false,
    distToWeaponNoise: 99,
    enemyX: 0,
    enemyZ: 0,
    enemyYaw: 0,
    playerX: 0,
    playerZ: -7.5,
    currentState: 'investigate',
    hasLastKnownPos: true,
    searchTimer: 5,
    suspicion: 75,
  });
  assert.equal(toAggressive.behavior, 'aggressive');
  assert.equal(toAggressive.suspicion, 100);
});

test('Echo world-alteration system persists unlocked doors, bridged gaps, and power reroutes across SaveManager reload', () => {
  const store = createMemoryStorage();
  let flags = createInitialWorldFlags();
  assert.equal(isAlterationPersisted(flags, 'armory_door_opened'), false);
  assert.equal(isAlterationPersisted(flags, 'bridge_restored'), false);

  flags = applyPastMemoryAlteration(flags, 'armory_door_opened').nextFlags;
  flags = applyPastMemoryAlteration(flags, 'bridge_restored').nextFlags;
  flags = applyPastMemoryAlteration(flags, 'power_grid_rerouted').nextFlags;

  assert.equal(isAlterationPersisted(flags, 'armory_door_opened'), true);
  assert.equal(isAlterationPersisted(flags, 'bridge_restored'), true);
  assert.equal(isAlterationPersisted(flags, 'power_grid_rerouted'), true);

  const save = makeSampleSave({ worldFlags: flags, region: 'forgotten_city' });
  assert.equal(saveToSlot('slot_2', save, store).ok, true);

  const loaded = loadFromSlot('slot_2', store);
  assert.ok(loaded.save);
  assert.equal(loaded.corrupted, false);
  assert.equal(loaded.save.worldFlags.pastArmoryOpened, true);
  assert.equal(loaded.save.worldFlags.memoryChoice, 'bridge_restored');
  assert.equal(loaded.save.worldFlags.pastPowerRerouted, true);
  assert.ok(loaded.save.worldFlags.echoAlterations.includes('armory_door_opened'));
  assert.ok(loaded.save.worldFlags.echoAlterations.includes('bridge_restored'));
  assert.ok(loaded.save.worldFlags.echoAlterations.includes('power_grid_rerouted'));

  const ledger = getEchoAlterationEntries(loaded.save.worldFlags);
  assert.equal(ledger.filter((e) => e.persisted).length, 3);
});

test('LocomotionSolver drives realistic human stride, ankle flexion, banking lean, and block guard', () => {
  const sprintPose = solveHumanLocomotion({
    speedNorm: 1.35,
    strafeNorm: 0.8,
    turnRate: 1.2,
    stridePhase: Math.PI * 0.5,
    timeSec: 2.0,
    grounded: true,
    crouching: false,
    sprinting: true,
    dashing: false,
    blocking: false,
    landingDip: 0,
    pitch: 0.1,
    weaponId: 'plasma_blade',
    weaponKind: 'melee',
    swingRatio: 0,
    heavyAttack: false,
  });

  assert.ok(sprintPose.pelvisY > 0.94, 'Sprinting stride should elevate center of mass mid-stride');
  assert.ok(sprintPose.torsoPitch < -0.15, 'Sprinting should pitch torso forward');
  assert.ok(Math.abs(sprintPose.torsoRoll) > 0.04, 'Strafing and turning should introduce athletic banking roll');
  assert.ok(sprintPose.leftHipX > 0.5 && sprintPose.rightHipX < -0.5, 'Opposite legs should swing cleanly out of phase');
  assert.ok(Math.abs(sprintPose.leftAnkleX) + Math.abs(sprintPose.rightAnkleX) >= 0, 'Ankle joints should solve finite values');

  const guardPose = solveHumanLocomotion({
    speedNorm: 0,
    strafeNorm: 0,
    turnRate: 0,
    stridePhase: 0,
    timeSec: 1.0,
    grounded: true,
    crouching: false,
    sprinting: false,
    dashing: false,
    blocking: true,
    landingDip: 0,
    pitch: 0,
    weaponId: 'crowbar',
    weaponKind: 'melee',
    swingRatio: 0,
    heavyAttack: false,
  });
  assert.ok(guardPose.leftShoulderX > 1.0 && guardPose.rightShoulderX > 1.0, 'Blocking raises both arms into guard');
  assert.ok(guardPose.torsoYaw > 0.2, 'Blocking angles lead shoulder toward incoming attack');
});

test('LocomotionSolver drives distinct articulated bot poses for Stalker, Watcher, Guardian, and Hollow', () => {
  const stalkerTelegraph = solveBotLocomotion({
    kind: 'stalker',
    state: 'telegraph',
    moveSpeed: 0,
    stridePhase: 0.4,
    timeSec: 1.5,
    turnRate: 0,
    telegraphProgress: 0.85,
  });
  assert.ok(stalkerTelegraph.bodyOffsetY < -0.15, 'Stalker should crouch/coil before pouncing');
  assert.ok(stalkerTelegraph.bodyPitch > 0.2, 'Stalker should angle chassis upward on pounce coil');

  const guardianTelegraph = solveBotLocomotion({
    kind: 'guardian',
    state: 'telegraph',
    moveSpeed: 0,
    stridePhase: 0,
    timeSec: 1.5,
    turnRate: 0,
    telegraphProgress: 0.9,
  });
  assert.ok(guardianTelegraph.armAngles[0] > 2.0 && guardianTelegraph.armAngles[1] > 2.0, 'Guardian raises both war-arms overhead during telegraph');

  const watcherBank = solveBotLocomotion({
    kind: 'watcher',
    state: 'investigate',
    moveSpeed: 3.0,
    stridePhase: 1.2,
    timeSec: 0.5,
    turnRate: 2.0,
  });
  assert.ok(Math.abs(watcherBank.bodyRoll) > 0.1, 'Watcher banks aerodynamically while turning');
  assert.ok(Math.abs(watcherBank.headYaw) > 0.1, 'Watcher sweeps eye turret during Investigate state');

  const hollowReach = solveBotLocomotion({
    kind: 'hollow',
    state: 'telegraph',
    moveSpeed: 2.5,
    stridePhase: 1.0,
    timeSec: 1.0,
    turnRate: 0,
  });
  assert.ok(hollowReach.armAngles[0] > 1.3, 'Hollow extends spectral arms forward on lunge telegraph');
});

test('PhotoMode supports orbit rotation, free-cam fly tether limits, DoF calibration, and sci-fi filters', () => {
  const defaults = createDefaultPhotoSettings();
  assert.equal(defaults.dofEnabled, true);
  assert.equal(defaults.cameraMode, 'orbit');
  assert.equal(PHOTO_FILTER_ORDER.length, 6);

  // Clamping enforces safe slider bounds
  const clamped = clampPhotoSettings(defaults, {
    focusDistance: 999,
    aperture: 25,
    fov: 10,
    rollDeg: -90,
    exposure: 4.5,
  });
  assert.equal(clamped.focusDistance, 45.0);
  assert.equal(clamped.aperture, 10.0);
  assert.equal(clamped.fov, 28);
  assert.equal(clamped.rollDeg, -35);
  assert.equal(clamped.exposure, 1.65);

  // Optical bokeh calibration scales aperture and f-stop cleanly
  const wideOpen = computeBokehUniforms(clampPhotoSettings(defaults, { dofEnabled: true, aperture: 9.5, fov: 50 }));
  const stoppedDown = computeBokehUniforms(clampPhotoSettings(defaults, { dofEnabled: true, aperture: 0.0, fov: 50 }));
  assert.equal(wideOpen.enabled, true);
  assert.ok(wideOpen.aperture > 0.0014);
  assert.ok(wideOpen.edgeBlurPx > 4.0);
  assert.equal(stoppedDown.enabled, false);
  assert.equal(stoppedDown.aperture, 0);

  // Orbit camera rotates smoothly around Subject 07 and zooms within 1.4..16m
  const cam0 = createInitialPhotoCamera({ x: 0, y: 1.5, z: 5 }, 0, 0);
  const orbited = stepPhotoCamera(
    cam0,
    'orbit',
    { forward: 0, right: 0, up: 0, yawDelta: Math.PI * 0.5, pitchDelta: 0.2, zoomDelta: -1.2, fast: false },
    0.016,
  );
  assert.ok(Math.abs(orbited.orbitDistance - 3.0) < 0.01);
  assert.ok(Math.abs(orbited.yaw - (cam0.yaw + Math.PI * 0.5)) < 1e-4);

  // Free-cam flies along view direction and respects 22m tether radius
  let freeCam = cam0;
  for (let i = 0; i < 60; i++) {
    freeCam = stepPhotoCamera(
      freeCam,
      'free',
      { forward: 1, right: 0, up: 0.4, yawDelta: 0, pitchDelta: 0, zoomDelta: 0, fast: true },
      0.1,
      22.0,
    );
  }
  const distFromAnchor = Math.hypot(
    freeCam.x - freeCam.anchorX,
    freeCam.y - freeCam.anchorY,
    freeCam.z - freeCam.anchorZ,
  );
  assert.ok(distFromAnchor <= 22.05, 'Free-cam should stay within safe tether sphere');

  // Filter CSS composition reflects preset and exposure
  const cyanFilter = buildCompositeCssFilter(clampPhotoSettings(defaults, { filter: 'echo_cyan', exposure: 1.3 }));
  assert.match(cyanFilter, /hue-rotate/);
  assert.match(cyanFilter, /brightness/);
});

test('CombatFeel calibrates graphics presets, selects/cycles Lock-On targets, and computes masked stealth noise', () => {
  // Graphics profiles scale resolution, shadows, rim lighting, and fog cleanly
  const low = computeGraphicsProfile('low', false);
  const med = computeGraphicsProfile('medium', false);
  const high = computeGraphicsProfile('high', false);
  const sw = computeGraphicsProfile('high', true);
  assert.equal(low.shadowsEnabled, false);
  assert.equal(high.shadowsEnabled, true);
  assert.ok(high.rimLightIntensity > med.rimLightIntensity && med.rimLightIntensity > low.rimLightIntensity);
  assert.equal(sw.shadowsEnabled, false);
  assert.equal(sw.pixelRatioMax, 1);
  assert.equal(nextQualityPreset('low'), 'medium');
  assert.equal(nextQualityPreset('medium'), 'high');
  assert.equal(nextQualityPreset('high'), 'low');

  // Lock-On chooses aligned living enemy in front of player and cycles to alternate target
  const candidates = [
    { id: 'dead', x: 0, z: -4, hp: 0, maxHp: 60, name: 'Defeated Stalker' },
    { id: 'front', x: 0, z: -8, hp: 50, maxHp: 60, name: 'Stalker Alpha' },
    { id: 'flank', x: 4, z: -9, hp: 40, maxHp: 60, name: 'Watcher Beta' },
    { id: 'far', x: 0, z: -40, hp: 60, maxHp: 60, name: 'Distant Hollow' },
  ];
  const first = findLockOnTarget(0, 0, 0, candidates, 24);
  assert.equal(first?.id, 'front');
  const next = findLockOnTarget(0, 0, 0, candidates, 24, first?.id);
  assert.equal(next?.id, 'flank');
  assert.ok(Math.abs(computeLockOnYaw(0, 0, 0, -10)) < 1e-4);

  // Stealth noise meter distinguishes crouched stealth from sprint and applies rain masking
  const crouchIdle = computeStealthNoiseLevel({
    moving: false,
    sprinting: false,
    crouching: true,
    flashlightOn: false,
    echoMode: 'off',
    weather: 'clear_dusk',
    recentActionNoise: 0,
  });
  const sprintClear = computeStealthNoiseLevel({
    moving: true,
    sprinting: true,
    crouching: false,
    flashlightOn: true,
    echoMode: 'trace',
    weather: 'clear_dusk',
    recentActionNoise: 0,
  });
  const sprintStorm = computeStealthNoiseLevel({
    moving: true,
    sprinting: true,
    crouching: false,
    flashlightOn: true,
    echoMode: 'trace',
    weather: 'thunderstorm',
    recentActionNoise: 0,
  });
  assert.equal(crouchIdle.label, 'Silent');
  assert.equal(sprintClear.label, 'Loud');
  assert.ok(sprintStorm.level < sprintClear.level, 'Thunderstorm should mask player movement noise');
});





