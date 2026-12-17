import {
  getInventoryCount,
  MAX_ECHO_UPGRADE_LEVEL,
  SAFEHOUSE_REPAIR_COST,
} from '../rules';
import type { EchoMode, ItemId } from '../types';

export interface EchoAbilityMeta {
  mode: Exclude<EchoMode, 'off'>;
  keyDigit: string;
  label: string;
  shortLabel: string;
  role: string;
  accentHex: string;
}

export const ECHO_ABILITY_META: EchoAbilityMeta[] = [
  {
    mode: 'trace',
    keyDigit: '1',
    label: 'Echo Trace',
    shortLabel: 'Trace',
    role: 'Reveals glowing footprints & hidden paths',
    accentHex: '#5eead4',
  },
  {
    mode: 'memory',
    keyDigit: '2',
    label: 'Echo Memory',
    shortLabel: 'Memory',
    role: 'Replays past holographic moments & clues',
    accentHex: '#38bdf8',
  },
  {
    mode: 'resonance',
    keyDigit: '3',
    label: 'Echo Resonance',
    shortLabel: 'Resonance',
    role: 'Powers dead relays & shatters Guardian shields',
    accentHex: '#e09f3e',
  },
  {
    mode: 'fracture',
    keyDigit: '4',
    label: 'Reality Fracture',
    shortLabel: 'Fracture',
    role: 'Exposes hidden tears in the Zero-Point Archive',
    accentHex: '#a78bfa',
  },
  {
    mode: 'projection',
    keyDigit: '5',
    label: 'Echo Projection',
    shortLabel: 'Project',
    role: 'Materializes hard-light ramps & unlocks past seals',
    accentHex: '#2dd4bf',
  },
];

export function getMaxEchoEnergy(upgradeLevel: number): number {
  const clamped = Math.max(0, Math.min(MAX_ECHO_UPGRADE_LEVEL, Math.floor(upgradeLevel)));
  return 100 + clamped * 25;
}

export function getProjectionDuration(upgradeLevel: number): number {
  const clamped = Math.max(0, Math.min(MAX_ECHO_UPGRADE_LEVEL, Math.floor(upgradeLevel)));
  return 12 + clamped * 4;
}

export function getEchoUpgradeCost(currentLevel: number): {
  metal_scrap: number;
  energy_crystal: number;
} {
  const lvl = Math.max(0, Math.floor(currentLevel));
  return {
    metal_scrap: 1 + lvl,
    energy_crystal: 1 + Math.floor(lvl / 2),
  };
}

export function canUpgradeEchoDevice(
  inv: Partial<Record<ItemId, number>>,
  currentLevel: number,
): boolean {
  if (currentLevel >= MAX_ECHO_UPGRADE_LEVEL) return false;
  const cost = getEchoUpgradeCost(currentLevel);
  return (
    (inv.metal_scrap ?? 0) >= cost.metal_scrap &&
    (inv.energy_crystal ?? 0) >= cost.energy_crystal
  );
}

export function applyEchoDeviceUpgrade(
  inv: Partial<Record<ItemId, number>>,
  currentLevel: number,
): {
  success: boolean;
  inventory: Partial<Record<ItemId, number>>;
  echoUpgradeLevel: number;
  maxEchoEnergy: number;
} {
  if (!canUpgradeEchoDevice(inv, currentLevel)) {
    return {
      success: false,
      inventory: { ...inv },
      echoUpgradeLevel: currentLevel,
      maxEchoEnergy: getMaxEchoEnergy(currentLevel),
    };
  }
  const cost = getEchoUpgradeCost(currentLevel);
  const nextInv: Partial<Record<ItemId, number>> = { ...inv };
  const remScrap = (nextInv.metal_scrap ?? 0) - cost.metal_scrap;
  if (remScrap <= 0) delete nextInv.metal_scrap;
  else nextInv.metal_scrap = remScrap;

  const remCrystal = (nextInv.energy_crystal ?? 0) - cost.energy_crystal;
  if (remCrystal <= 0) delete nextInv.energy_crystal;
  else nextInv.energy_crystal = remCrystal;

  const nextLevel = currentLevel + 1;
  return {
    success: true,
    inventory: nextInv,
    echoUpgradeLevel: nextLevel,
    maxEchoEnergy: getMaxEchoEnergy(nextLevel),
  };
}

export function canRepairSafehouse(inv: Partial<Record<ItemId, number>>): boolean {
  return (
    (inv.metal_scrap ?? 0) >= SAFEHOUSE_REPAIR_COST.metal_scrap &&
    (inv.energy_crystal ?? 0) >= SAFEHOUSE_REPAIR_COST.energy_crystal
  );
}

export function applySafehouseRepair(inv: Partial<Record<ItemId, number>>): {
  success: boolean;
  inventory: Partial<Record<ItemId, number>>;
} {
  if (!canRepairSafehouse(inv)) {
    return { success: false, inventory: { ...inv } };
  }
  const nextInv: Partial<Record<ItemId, number>> = { ...inv };
  const remScrap = (nextInv.metal_scrap ?? 0) - SAFEHOUSE_REPAIR_COST.metal_scrap;
  if (remScrap <= 0) delete nextInv.metal_scrap;
  else nextInv.metal_scrap = remScrap;

  const remCrystal = (nextInv.energy_crystal ?? 0) - SAFEHOUSE_REPAIR_COST.energy_crystal;
  if (remCrystal <= 0) delete nextInv.energy_crystal;
  else nextInv.energy_crystal = remCrystal;

  return { success: true, inventory: nextInv };
}

export function transferStashItem(
  source: Partial<Record<ItemId, number>>,
  target: Partial<Record<ItemId, number>>,
  itemId: ItemId,
  targetCapacity: number,
): {
  ok: boolean;
  source: Partial<Record<ItemId, number>>;
  target: Partial<Record<ItemId, number>>;
  reason?: string;
} {
  const available = source[itemId] ?? 0;
  if (available <= 0) {
    return { ok: false, source: { ...source }, target: { ...target }, reason: 'Item unavailable.' };
  }
  if (getInventoryCount(target) >= targetCapacity) {
    return { ok: false, source: { ...source }, target: { ...target }, reason: 'Destination full.' };
  }
  const nextSource = { ...source };
  if (available - 1 <= 0) delete nextSource[itemId];
  else nextSource[itemId] = available - 1;

  const nextTarget = { ...target, [itemId]: (target[itemId] ?? 0) + 1 };
  return { ok: true, source: nextSource, target: nextTarget };
}
