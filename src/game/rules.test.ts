import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLAST_DOOR_CODE,
  BASE_BACKPACK_CAPACITY,
  CRAFTING_RECIPES,
  DEFAULT_KEY_BINDINGS,
  UPGRADED_BACKPACK_CAPACITY,
  addInventoryItem,
  applyCraftRecipe,
  applyWeaponUpgrade,
  computeMissionStage,
  computeWeaponCooldown,
  computeWeaponDamage,
  createInitialPlayer,
  createInitialSurvival,
  createInitialWeaponUpgrades,
  createInitialWorldFlags,
  evaluateBlockOrParry,
  evaluateEnemyPerception,
  formatKeyCode,
  getContextualHelp,
  groundHeightAt,
  loadKeyBindings,
  parseSaveFile,
  rebindKeyAction,
  resolveCircleAabbCollisions,
  resolveEndingOutcome,
  serializeSaveFile,
  tickSurvival,
  togglePlayerCameraMode,
  useConsumableItem,
  validateDoorKeypad,
} from './rules';
import type { SaveFileV1 } from './types';

test('switching camera mode preserves exact player world coordinates and heading', () => {
  const player = {
    ...createInitialPlayer(),
    x: 3.42,
    y: 1.8,
    z: -41.75,
    yaw: 1.23,
    pitch: -0.15,
  };
  const switched = togglePlayerCameraMode(player);
  assert.equal(switched.cameraMode, 'first');
  assert.equal(switched.x, player.x);
  assert.equal(switched.y, player.y);
  assert.equal(switched.z, player.z);
  assert.equal(switched.yaw, player.yaw);
  assert.equal(switched.pitch, player.pitch);
});

test('Echo blast door puzzle requires auxiliary power and exact code 0742', () => {
  assert.equal(validateDoorKeypad(BLAST_DOOR_CODE, false).unlocked, false);
  assert.equal(validateDoorKeypad('1234', true).unlocked, false);
  assert.equal(validateDoorKeypad(BLAST_DOOR_CODE, true).unlocked, true);
});

test('crafting medical kit, plasma blade, and backpack upgrade updates inventory and unlocked weapons', () => {
  const inv = { cloth: 2, medicinal_plant: 1, metal_scrap: 3, energy_crystal: 1 };
  const medkitRecipe = CRAFTING_RECIPES.find((r) => r.id === 'craft_medkit')!;
  const res1 = applyCraftRecipe(inv, medkitRecipe, BASE_BACKPACK_CAPACITY, ['crowbar', 'pistol']);
  assert.equal(res1.success, true);
  assert.equal(res1.inventory.medkit, 1);

  const bladeRecipe = CRAFTING_RECIPES.find((r) => r.id === 'craft_plasma_blade')!;
  const resBlade = applyCraftRecipe(
    res1.inventory,
    bladeRecipe,
    BASE_BACKPACK_CAPACITY,
    res1.unlockedWeapons,
  );
  assert.equal(resBlade.success, true);
  assert.ok(resBlade.unlockedWeapons.includes('plasma_blade'));

  const invWithExtraCloth = addInventoryItem(resBlade.inventory, 'cloth', 1, BASE_BACKPACK_CAPACITY).next;
  const bagRecipe = CRAFTING_RECIPES.find((r) => r.id === 'craft_backpack')!;
  const res2 = applyCraftRecipe(invWithExtraCloth, bagRecipe, BASE_BACKPACK_CAPACITY, resBlade.unlockedWeapons);
  assert.equal(res2.success, true);
  assert.equal(res2.backpackCapacity, UPGRADED_BACKPACK_CAPACITY);
});

test('multi-weapon damage applies Plasma Blade, upgrades, and Heavy Power Attack scaling', () => {
  assert.equal(computeWeaponDamage('crowbar', 'stalker'), 28);
  assert.equal(computeWeaponDamage('plasma_blade', 'stalker'), 36);
  assert.equal(computeWeaponDamage('plasma_blade', 'hollow'), 54);
  assert.ok(computeWeaponDamage('arc_rifle', 'hollow') > computeWeaponDamage('pistol', 'hollow'));

  // Upgraded + heavy attack boosts damage and reduces cooldown
  assert.ok(computeWeaponDamage('crowbar', 'guardian', 2, false) > computeWeaponDamage('crowbar', 'guardian', 0, false));
  assert.ok(computeWeaponDamage('crowbar', 'guardian', 0, true) > computeWeaponDamage('crowbar', 'guardian', 0, false));
  assert.ok(computeWeaponCooldown('crowbar', 2) < computeWeaponCooldown('crowbar', 0));
});

test('weapon workbench upgrades consume Alloy Scrap & Resonance Crystal and grant ranged bonus cells', () => {
  const upgrades = createInitialWeaponUpgrades();
  const inv = { metal_scrap: 3, energy_crystal: 1 };
  const lvl1 = applyWeaponUpgrade(inv, 'pistol', ['crowbar', 'pistol'], upgrades, 8);
  assert.equal(lvl1.success, true);
  assert.equal(lvl1.weaponUpgrades.pistol, 1);
  assert.equal(lvl1.ammo, 11);
  assert.equal(lvl1.inventory.metal_scrap, 2);

  const lvl2 = applyWeaponUpgrade(lvl1.inventory, 'pistol', ['crowbar', 'pistol'], lvl1.weaponUpgrades, lvl1.ammo);
  assert.equal(lvl2.success, true);
  assert.equal(lvl2.weaponUpgrades.pistol, 2);
  assert.equal(lvl2.inventory.energy_crystal, undefined);
});

test('timed parry negates damage, reflects Watcher/Guardian strikes, and standard block mitigates 65%', () => {
  const parry = evaluateBlockOrParry({
    incomingDamage: 24,
    blocking: true,
    parryWindowRemaining: 0.25,
    stamina: 50,
    attackerKind: 'watcher',
  });
  assert.equal(parry.outcome, 'parry');
  assert.equal(parry.damageTaken, 0);
  assert.equal(parry.staggerAttacker, true);
  assert.ok(parry.reflectDamage >= 30);

  const block = evaluateBlockOrParry({
    incomingDamage: 20,
    blocking: true,
    parryWindowRemaining: 0,
    stamina: 30,
    attackerKind: 'stalker',
  });
  assert.equal(block.outcome, 'block');
  assert.equal(block.damageTaken, 7);

  const hit = evaluateBlockOrParry({
    incomingDamage: 20,
    blocking: false,
    parryWindowRemaining: 0,
    stamina: 30,
    attackerKind: 'stalker',
  });
  assert.equal(hit.outcome, 'hit');
  assert.equal(hit.damageTaken, 20);
});

test('custom Windows keybinding rebinds cleanly and swaps conflicting keys', () => {
  const rebound = rebindKeyAction(DEFAULT_KEY_BINDINGS, 'jump', 'KeyJ');
  assert.equal(rebound.jump, 'KeyJ');
  assert.equal(formatKeyCode(rebound.jump), 'J');
  assert.equal(formatKeyCode('Space'), 'Space');

  // Binding attack to Space swaps with jump's previous key
  const swapped = rebindKeyAction(DEFAULT_KEY_BINDINGS, 'attack', 'Space');
  assert.equal(swapped.attack, 'Space');
  assert.equal(swapped.jump, 'KeyF');

  const roundtrip = loadKeyBindings(JSON.stringify(swapped));
  assert.equal(roundtrip.attack, 'Space');
  assert.equal(roundtrip.jump, 'KeyF');
});

test('contextual help guide provides stage-specific hints and exact spoiler solutions', () => {
  const flags = createInitialWorldFlags();
  const helpRelay = getContextualHelp('restore_relay', flags);
  assert.ok(helpRelay.steps.length >= 3);
  assert.ok(helpRelay.spoilerTip.includes(BLAST_DOOR_CODE));

  const helpGuardian = getContextualHelp('defeat_guardian', flags);
  assert.ok(helpGuardian.title.includes('Spire Guardian'));

  const helpVault = getContextualHelp('confront_architect', flags);
  assert.ok(helpVault.title.includes('Echo Core Vault'));
});

test('consumables restore health and echo energy accurately', () => {
  const survival = { ...createInitialSurvival(), health: 40, echoEnergy: 20 };
  const inv = { medkit: 1, echo_battery: 1 };

  const healed = useConsumableItem(inv, survival, 3, 'medkit');
  assert.equal(healed.used, true);
  assert.equal(healed.survival.health, 85);

  const recharged = useConsumableItem(healed.inventory, healed.survival, healed.ammo, 'echo_battery');
  assert.equal(recharged.used, true);
  assert.equal(recharged.survival.echoEnergy, 80);
});

test('survival tick drains echo energy in Echo Vision and cools body temperature in Echo Rain', () => {
  const start = createInitialSurvival();
  const afterEcho = tickSurvival(start, 0.1, {
    sprinting: false,
    moving: false,
    echoMode: 'memory',
    region: 'facility',
  });
  assert.ok(afterEcho.stats.echoEnergy < start.echoEnergy);

  const afterRegen = tickSurvival(afterEcho.stats, 0.1, {
    sprinting: false,
    moving: false,
    echoMode: 'off',
    region: 'facility',
  });
  assert.ok(afterRegen.stats.echoEnergy > afterEcho.stats.echoEnergy);

  const afterRain = tickSurvival(start, 0.1, {
    sprinting: false,
    moving: false,
    echoMode: 'off',
    region: 'forgotten_city',
    weather: 'echo_rain',
  });
  assert.ok(afterRain.stats.temperature < start.temperature);
});

test('circle-vs-AABB collision, elevated Echo Skybridge, and Act 2 Vault elevation work smoothly', () => {
  const wall = { minX: -5, maxX: 5, minZ: -1, maxZ: 1, active: true, maxY: 4.5 };
  const resolved = resolveCircleAabbCollisions(0, 1.2, 0.5, [wall], 0);
  assert.equal(resolved.collided, true);
  assert.ok(resolved.z >= 1.49);

  // Walking above maxY clears the low obstacle
  const elevatedClear = resolveCircleAabbCollisions(0, 0, 0.5, [wall], 5.4);
  assert.equal(elevatedClear.collided, false);

  assert.equal(groundHeightAt(0, 10), 0);
  const midRamp = groundHeightAt(0, -24);
  assert.ok(midRamp > 0.8 && midRamp < 1.0);

  // West Balcony & Reconstructed Echo Skybridge at y = 5.4m
  assert.equal(groundHeightAt(-12, -45, { currentY: 5.4, bridgeRestored: false }), 5.4);
  assert.equal(groundHeightAt(0, -48.5, { currentY: 5.4, bridgeRestored: true }), 5.4);
  assert.ok(groundHeightAt(0, -48.5, { currentY: 5.4, bridgeRestored: false }) < 2.2);

  // Act 2 Echo Core Vault descent (z = -88) and chamber floor (z = -102)
  const vaultRamp = groundHeightAt(0, -88);
  assert.ok(vaultRamp > 0.8 && vaultRamp < 1.0);
  assert.equal(groundHeightAt(0, -102), 0);
});

test('enemy perception distinguishes sound-tracking Stalker from Watcher and applies rain stealth bonus', () => {
  const stalkerLured = evaluateEnemyPerception({
    kind: 'stalker',
    distToPlayer: 10,
    playerCrouching: true,
    playerSprinting: false,
    hasNoiseDistraction: true,
    distToNoise: 8,
    currentState: 'patrol',
  });
  assert.equal(stalkerLured, 'investigate');

  const watcherIgnoresDecoy = evaluateEnemyPerception({
    kind: 'watcher',
    distToPlayer: 15,
    playerCrouching: false,
    playerSprinting: false,
    hasNoiseDistraction: true,
    distToNoise: 4,
    currentState: 'patrol',
  });
  assert.equal(watcherIgnoresDecoy, 'chase');

  // Rain reduces Stalker's 13.5m range to ~11.07m
  const stalkerInRain = evaluateEnemyPerception({
    kind: 'stalker',
    distToPlayer: 12.2,
    playerCrouching: false,
    playerSprinting: false,
    hasNoiseDistraction: false,
    distToNoise: 99,
    currentState: 'patrol',
    weather: 'echo_rain',
  });
  assert.equal(stalkerInRain, 'patrol');
});

test('Act 2 mission progression, 3 branching endings, and versioned save roundtrip work cleanly', () => {
  const flags = createInitialWorldFlags();
  assert.equal(computeMissionStage(false, 'facility', flags), 'get_echo');
  flags.labPowerRestored = true;
  flags.blastDoorUnlocked = true;
  flags.marcusSpoken = true;
  flags.marcusTrust = 2;
  flags.watchedEveMemory = true;
  flags.fracturesFound = 2;
  flags.discoveredLogIds.push('log_01_awakening');

  assert.equal(computeMissionStage(true, 'forgotten_city', flags), 'defeat_guardian');
  flags.bossDefeated = true;
  assert.equal(computeMissionStage(true, 'forgotten_city', flags), 'activate_radio');
  flags.radioActivated = true;
  flags.vaultUnlocked = true;
  assert.equal(computeMissionStage(true, 'forgotten_city', flags), 'enter_vault');
  assert.equal(computeMissionStage(true, 'echo_vault', flags), 'confront_architect');

  const end1 = resolveEndingOutcome('restore_humanity', flags);
  const end2 = resolveEndingOutcome('merge_lattice', flags);
  const end3 = resolveEndingOutcome('shatter_archive', flags);
  assert.ok(end1.epilogue.includes('Marcus'));
  assert.ok(end2.epilogue.includes('Eve'));
  assert.ok(end3.epilogue.includes('Reality Fractures'));

  flags.endingChosen = 'restore_humanity';
  flags.memoryChoice = 'bridge_restored';
  assert.equal(computeMissionStage(true, 'echo_vault', flags), 'prototype_complete');

  const player = {
    ...createInitialPlayer(),
    weaponId: 'arc_rifle' as const,
    unlockedWeapons: ['crowbar', 'plasma_blade', 'pistol', 'arc_rifle'] as const,
    weaponUpgrades: { crowbar: 1, plasma_blade: 2, pistol: 0, arc_rifle: 1 },
  };
  const save: SaveFileV1 = {
    version: 1,
    savedAt: Date.now(),
    elapsedSeconds: 180,
    missionStage: 'confront_architect',
    region: 'echo_vault',
    player: { ...player, unlockedWeapons: [...player.unlockedWeapons] },
    survival: createInitialSurvival(),
    inventory: { medkit: 2 },
    backpackCapacity: BASE_BACKPACK_CAPACITY,
    worldFlags: flags,
  };
  const restored = parseSaveFile(serializeSaveFile(save));
  assert.ok(restored);
  assert.equal(restored.player.weaponId, 'arc_rifle');
  assert.equal(restored.player.weaponUpgrades.plasma_blade, 2);
  assert.equal(restored.worldFlags.memoryChoice, 'bridge_restored');
  assert.equal(restored.worldFlags.endingChosen, 'restore_humanity');
});
