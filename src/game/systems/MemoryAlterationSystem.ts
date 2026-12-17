import type { Aabb2D, MemoryAlterationId, StealthStatus, WorldFlags } from '../types';

export interface SafePointDef {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  healPerSec: number;
}

export const SAFE_POINTS: SafePointDef[] = [
  {
    id: 'sector_07_cryo',
    name: 'Sector 07 Cryo Sanctuary',
    minX: -4.6,
    maxX: 4.6,
    minZ: 5.5,
    maxZ: 12.8,
    centerX: 0,
    centerZ: 9.2,
    healPerSec: 8,
  },
  {
    id: 'marcus_camp',
    name: 'Marcus Campfire Sanctuary',
    minX: -14.2,
    maxX: -6.2,
    minZ: -54.5,
    maxZ: -45.5,
    centerX: -10.2,
    centerZ: -50.2,
    healPerSec: 7,
  },
  {
    id: 'old_relay_safehouse',
    name: 'Old Relay Safehouse',
    minX: -19.2,
    maxX: -11.4,
    minZ: -68.4,
    maxZ: -58.4,
    centerX: -15.3,
    centerZ: -63.4,
    healPerSec: 11,
  },
  {
    id: 'east_shelter_house',
    name: 'East Courtyard Shelter House',
    minX: 12.2,
    maxX: 19.2,
    minZ: -44.2,
    maxZ: -36.2,
    centerX: 15.7,
    centerZ: -40.2,
    healPerSec: 10,
  },
];

export interface EchoAlterationCatalogEntry {
  id: MemoryAlterationId;
  category: 'door' | 'bridge' | 'power' | 'hazard';
  title: string;
  location: string;
  pastAction: string;
  presentEffect: string;
}

export const ECHO_ALTERATION_CATALOG: EchoAlterationCatalogEntry[] = [
  {
    id: 'armory_door_opened',
    category: 'door',
    title: 'Sector 07 Armory Bulkhead',
    location: 'Sector 07 · West Wing',
    pastAction: 'Override the 2189 security seal in Echo Memory [2]',
    presentEffect: 'Permanently unseals the blocked Armory Bulkhead in the present',
  },
  {
    id: 'bridge_restored',
    category: 'bridge',
    title: 'Overpass Skybridge Gap',
    location: 'Forgotten City · Central Overpass',
    pastAction: 'Stabilize the collapsed overpass anchor in Echo Memory [2]',
    presentEffect: 'Permanently bridges the 5.4m gap between West Balcony & East Overpass',
  },
  {
    id: 'power_grid_rerouted',
    category: 'power',
    title: 'Forgotten City Power Grid',
    location: 'Forgotten City · Main Avenue',
    pastAction: 'Reroute the dead city conduit in Echo Memory [2]',
    presentEffect: 'Permanently restores plaza streetlamps and strengthens Safe Point healing',
  },
  {
    id: 'tunnel_seal_released',
    category: 'door',
    title: 'East Plaza Maintenance Tunnel',
    location: 'Forgotten City · East Plaza',
    pastAction: 'Release the past hydraulic bulkhead lock in Echo Memory [2]',
    presentEffect: 'Permanently unlocks the underground Maintenance Tunnel route',
  },
  {
    id: 'anomalies_suppressed',
    category: 'hazard',
    title: 'Plaza Anomaly Conduit',
    location: 'Forgotten City · Eve Memory Anchor',
    pastAction: 'Drain the past Echo conduit instead of stabilizing the skybridge',
    presentEffect: 'Permanently weakens Plaza Hollows and slows Spire Guardian shields',
  },
];

export function syncEchoAlterationsList(flags: WorldFlags): MemoryAlterationId[] {
  const set = new Set<MemoryAlterationId>(Array.isArray(flags.echoAlterations) ? flags.echoAlterations : []);
  if (flags.pastArmoryOpened) set.add('armory_door_opened');
  if (flags.pastPowerRerouted) set.add('power_grid_rerouted');
  if (flags.pastTunnelReleased || flags.tunnelGateOpened) set.add('tunnel_seal_released');
  if (flags.memoryChoice === 'bridge_restored') {
    set.add('bridge_restored');
    set.delete('anomalies_suppressed');
  } else if (flags.memoryChoice === 'anomalies_suppressed') {
    set.add('anomalies_suppressed');
    set.delete('bridge_restored');
  }
  return Array.from(set);
}

export function isAlterationPersisted(flags: WorldFlags, id: MemoryAlterationId): boolean {
  return syncEchoAlterationsList(flags).includes(id);
}

export function getEchoAlterationEntries(
  flags: WorldFlags,
): Array<EchoAlterationCatalogEntry & { persisted: boolean }> {
  const activeSet = new Set(syncEchoAlterationsList(flags));
  return ECHO_ALTERATION_CATALOG.map((entry) => ({
    ...entry,
    persisted: activeSet.has(entry.id),
  }));
}

export function findActiveSafePoint(x: number, z: number): SafePointDef | null {
  for (let i = 0; i < SAFE_POINTS.length; i++) {
    const sp = SAFE_POINTS[i];
    if (x >= sp.minX && x <= sp.maxX && z >= sp.minZ && z <= sp.maxZ) {
      return sp;
    }
  }
  return null;
}

export function isSegmentBlockedByBox(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  box: Aabb2D,
): boolean {
  if (box.active === false) return false;
  let tMin = 0;
  let tMax = 1;
  const dx = bx - ax;
  const dz = bz - az;

  if (Math.abs(dx) < 1e-6) {
    if (ax < box.minX || ax > box.maxX) return false;
  } else {
    let tx1 = (box.minX - ax) / dx;
    let tx2 = (box.maxX - ax) / dx;
    if (tx1 > tx2) [tx1, tx2] = [tx2, tx1];
    tMin = Math.max(tMin, tx1);
    tMax = Math.min(tMax, tx2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-6) {
    if (az < box.minZ || az > box.maxZ) return false;
  } else {
    let tz1 = (box.minZ - az) / dz;
    let tz2 = (box.maxZ - az) / dz;
    if (tz1 > tz2) [tz1, tz2] = [tz2, tz1];
    tMin = Math.max(tMin, tz1);
    tMax = Math.min(tMax, tz2);
    if (tMin > tMax) return false;
  }

  return tMax >= 0 && tMin <= 1;
}

export function isLineOfSightBlocked(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  coverBoxes: Aabb2D[],
): boolean {
  for (let i = 0; i < coverBoxes.length; i++) {
    if (isSegmentBlockedByBox(fromX, fromZ, toX, toZ, coverBoxes[i])) {
      return true;
    }
  }
  return false;
}

export function isPlayerNearCover(
  px: number,
  pz: number,
  coverBoxes: Aabb2D[],
  margin = 1.45,
): boolean {
  for (let i = 0; i < coverBoxes.length; i++) {
    const b = coverBoxes[i];
    if (b.active === false) continue;
    const cx = Math.max(b.minX, Math.min(px, b.maxX));
    const cz = Math.max(b.minZ, Math.min(pz, b.maxZ));
    if (Math.hypot(px - cx, pz - cz) <= margin) {
      return true;
    }
  }
  return false;
}

export function evaluateStealthStatus(params: {
  x: number;
  z: number;
  crouching: boolean;
  coverBoxes: Aabb2D[];
}): { status: StealthStatus; safePoint: SafePointDef | null } {
  const safePoint = findActiveSafePoint(params.x, params.z);
  if (safePoint) {
    return { status: 'safe_zone', safePoint };
  }
  if (params.crouching && isPlayerNearCover(params.x, params.z, params.coverBoxes)) {
    return { status: 'hidden_cover', safePoint: null };
  }
  if (params.crouching) {
    return { status: 'crouched', safePoint: null };
  }
  return { status: 'exposed', safePoint: null };
}

export interface MemoryAlterationOutcome {
  applied: boolean;
  nextFlags: WorldFlags;
  headline: string;
  detail: string;
}

export function applyPastMemoryAlteration(
  flags: WorldFlags,
  alterationId: MemoryAlterationId,
): MemoryAlterationOutcome {
  const next: WorldFlags = {
    ...flags,
    echoAlterations: syncEchoAlterationsList(flags),
  };

  if (alterationId === 'armory_door_opened') {
    if (next.pastArmoryOpened) {
      return {
        applied: false,
        nextFlags: next,
        headline: 'Past Override Already Committed',
        detail: 'The Sector 07 Armory Bulkhead is permanently open in the present.',
      };
    }
    next.pastArmoryOpened = true;
    next.armoryUnlocked = true;
    next.echoAlterations = syncEchoAlterationsList(next);
    return {
      applied: true,
      nextFlags: next,
      headline: 'Echo Altered · Armory Bulkhead Unsealed',
      detail: 'Overriding the 2189 security lock permanently opened the blocked Armory Bulkhead in the present.',
    };
  }

  if (alterationId === 'power_grid_rerouted') {
    if (next.pastPowerRerouted) {
      return {
        applied: false,
        nextFlags: next,
        headline: 'Grid Power Already Rerouted',
        detail: 'Forgotten City streetlamps and sanctuary beacons remain permanently energized.',
      };
    }
    next.pastPowerRerouted = true;
    next.echoAlterations = syncEchoAlterationsList(next);
    return {
      applied: true,
      nextFlags: next,
      headline: 'Echo Altered · City Power Grid Restored',
      detail: 'Rerouting the past conduit permanently energized Forgotten City floodlights, Safe Points, and Vault relays.',
    };
  }

  if (alterationId === 'tunnel_seal_released') {
    if (next.pastTunnelReleased && next.tunnelGateOpened) {
      return {
        applied: false,
        nextFlags: next,
        headline: 'Tunnel Seal Already Released',
        detail: 'The East Plaza Maintenance Tunnel bulkhead is permanently open.',
      };
    }
    next.pastTunnelReleased = true;
    next.tunnelGateOpened = true;
    next.echoAlterations = syncEchoAlterationsList(next);
    return {
      applied: true,
      nextFlags: next,
      headline: 'Echo Altered · Maintenance Tunnel Opened',
      detail: 'Releasing the hydraulic lock in the past permanently opened the blocked East Plaza Maintenance Tunnel.',
    };
  }

  if (alterationId === 'bridge_restored') {
    if (next.memoryChoice === 'bridge_restored') {
      return {
        applied: false,
        nextFlags: next,
        headline: 'Overpass Gap Already Bridged',
        detail: 'The reconstructed Echo Skybridge remains permanently stabilized across the plaza.',
      };
    }
    next.memoryChoice = 'bridge_restored';
    next.echoAlterations = syncEchoAlterationsList(next);
    return {
      applied: true,
      nextFlags: next,
      headline: 'Echo Altered · Overpass Skybridge Bridged',
      detail: 'Stabilizing the past anchor permanently rebuilt the elevated Skybridge across the plaza gap.',
    };
  }

  next.memoryChoice = 'anomalies_suppressed';
  next.echoAlterations = syncEchoAlterationsList(next);
  return {
    applied: true,
    nextFlags: next,
    headline: 'Echo Altered · Plaza Anomalies Suppressed',
    detail: 'Draining the past conduit permanently weakened nearby enemies and slowed the Spire Guardian shield.',
  };
}
