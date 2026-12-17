import { parseSaveFile, SAVE_STORAGE_KEY, serializeSaveFile } from '../rules';
import type { SaveFileV1, SaveSlotId, SaveSlotSummary } from '../types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const SAVE_SLOT_IDS: SaveSlotId[] = ['autosave', 'slot_1', 'slot_2', 'slot_3'];

export const SAVE_SLOT_LABELS: Record<SaveSlotId, string> = {
  autosave: 'Autosave',
  slot_1: 'Slot 1',
  slot_2: 'Slot 2',
  slot_3: 'Slot 3',
};

export function getSlotStorageKey(slotId: SaveSlotId): string {
  return `the_last_echo_slot_${slotId}_v1`;
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage;
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

const MIGRATION_DONE_KEY = 'the_last_echo_slots_migrated_v1';

export function migrateLegacySaveIfNeeded(storage?: StorageLike | null): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    if (store.getItem(MIGRATION_DONE_KEY) === '1') return false;
    store.setItem(MIGRATION_DONE_KEY, '1');
    const legacyRaw = store.getItem(SAVE_STORAGE_KEY);
    if (!legacyRaw) return false;
    const slot1Key = getSlotStorageKey('slot_1');
    if (store.getItem(slot1Key)) return false;
    const parsed = parseSaveFile(legacyRaw);
    if (!parsed) return false;
    const migrated: SaveFileV1 = {
      ...parsed,
      slotId: 'slot_1',
      slotLabel: SAVE_SLOT_LABELS.slot_1,
    };
    store.setItem(slot1Key, serializeSaveFile(migrated));
    return true;
  } catch {
    return false;
  }
}

export function saveToSlot(
  slotId: SaveSlotId,
  saveData: SaveFileV1,
  storage?: StorageLike | null,
): { ok: boolean; error?: string } {
  const store = resolveStorage(storage);
  if (!store) return { ok: false, error: 'Browser storage is unavailable.' };
  try {
    const stamped: SaveFileV1 = {
      ...saveData,
      version: 1,
      savedAt: saveData.savedAt || Date.now(),
      slotId,
      slotLabel: saveData.slotLabel || SAVE_SLOT_LABELS[slotId],
    };
    const serialized = serializeSaveFile(stamped);
    store.setItem(MIGRATION_DONE_KEY, '1');
    store.setItem(getSlotStorageKey(slotId), serialized);
    // Keep legacy key synced to latest save for backward compatibility
    store.setItem(SAVE_STORAGE_KEY, serialized);
    return { ok: true };
  } catch {
    return { ok: false, error: 'Storage quota exceeded or blocked.' };
  }
}

export function loadFromSlot(
  slotId: SaveSlotId,
  storage?: StorageLike | null,
): { save: SaveFileV1 | null; corrupted: boolean } {
  const store = resolveStorage(storage);
  if (!store) return { save: null, corrupted: false };
  migrateLegacySaveIfNeeded(store);
  try {
    const raw = store.getItem(getSlotStorageKey(slotId));
    if (!raw) return { save: null, corrupted: false };
    const parsed = parseSaveFile(raw);
    if (!parsed) {
      return { save: null, corrupted: true };
    }
    return {
      save: {
        ...parsed,
        slotId,
        slotLabel: parsed.slotLabel || SAVE_SLOT_LABELS[slotId],
      },
      corrupted: false,
    };
  } catch {
    return { save: null, corrupted: true };
  }
}

export function deleteSaveSlot(slotId: SaveSlotId, storage?: StorageLike | null): boolean {
  const store = resolveStorage(storage);
  if (!store) return false;
  try {
    store.removeItem(getSlotStorageKey(slotId));
    return true;
  } catch {
    return false;
  }
}

export function listSaveSlots(storage?: StorageLike | null): SaveSlotSummary[] {
  const store = resolveStorage(storage);
  if (store) migrateLegacySaveIfNeeded(store);

  return SAVE_SLOT_IDS.map((slotId) => {
    const label = SAVE_SLOT_LABELS[slotId];
    if (!store) {
      return { slotId, label, exists: false };
    }
    const { save, corrupted } = loadFromSlot(slotId, store);
    if (corrupted) {
      return {
        slotId,
        label,
        exists: true,
        corrupted: true,
      };
    }
    if (!save) {
      return { slotId, label, exists: false };
    }
    return {
      slotId,
      label: save.slotLabel || label,
      exists: true,
      corrupted: false,
      savedAt: save.savedAt,
      elapsedSeconds: save.elapsedSeconds,
      region: save.region,
      missionStage: save.missionStage,
      cluesFound: save.worldFlags.investigationClues.length,
      safehouseRepaired: save.worldFlags.safehouseRepaired,
      marcusFollowing: save.worldFlags.marcusFollowing,
    };
  });
}

export function getMostRecentSave(storage?: StorageLike | null): SaveFileV1 | null {
  const store = resolveStorage(storage);
  if (!store) return null;
  migrateLegacySaveIfNeeded(store);
  let best: SaveFileV1 | null = null;
  for (const slotId of SAVE_SLOT_IDS) {
    const { save } = loadFromSlot(slotId, store);
    if (save && (!best || save.savedAt > best.savedAt)) {
      best = save;
    }
  }
  if (!best) {
    try {
      const legacy = parseSaveFile(store.getItem(SAVE_STORAGE_KEY));
      if (legacy) return legacy;
    } catch {
      return null;
    }
  }
  return best;
}

export function exportSaveJson(save: SaveFileV1): string {
  return JSON.stringify(save, null, 2);
}

export function importSaveJson(
  raw: string,
): { ok: true; save: SaveFileV1 } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste or upload a valid The Last Echo save JSON file.' };
  }
  const parsed = parseSaveFile(trimmed);
  if (!parsed) {
    return {
      ok: false,
      error: 'Save data is invalid or corrupted. Expected The Last Echo v1 schema.',
    };
  }
  return { ok: true, save: parsed };
}
