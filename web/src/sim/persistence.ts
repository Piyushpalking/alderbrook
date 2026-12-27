import type { SaveSnapshot, WorldState } from './types';

export const SAVE_STORAGE_PREFIX = 'alderbrook_save_';
export const AUTO_SLOT = 'autosave';

export function serializeWorld(state: WorldState, slotId = AUTO_SLOT): SaveSnapshot {
  return {
    schemaVersion: '1.0.0',
    savedAtIso: new Date().toISOString(),
    slotId,
    seed: state.seed,
    clock: { ...state.clock },
    weather: { ...state.weather },
    player: JSON.parse(JSON.stringify(state.player)),
    npcs: JSON.parse(JSON.stringify(state.npcs)),
    incidents: JSON.parse(JSON.stringify(state.incidents)),
    gossipLog: JSON.parse(JSON.stringify(state.gossipLog)),
    story: JSON.parse(JSON.stringify(state.story)),
    discoveries: JSON.parse(JSON.stringify(state.discoveries)),
    vehicles: JSON.parse(JSON.stringify(state.vehicles)),
    settings: { ...state.settings },
  };
}

export function validateSaveSnapshot(raw: unknown): { ok: true; data: SaveSnapshot } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Save file is not a valid JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== '1.0.0') {
    return { ok: false, error: `Unsupported save schema version: ${String(obj.schemaVersion ?? 'missing')}.` };
  }
  const required = ['clock', 'weather', 'player', 'npcs', 'incidents', 'gossipLog', 'story', 'discoveries', 'vehicles', 'settings'];
  for (const key of required) {
    if (!(key in obj) || obj[key] === null || obj[key] === undefined) {
      return { ok: false, error: `Save file is missing required section "${key}".` };
    }
  }
  const clock = obj.clock as Record<string, unknown>;
  if (typeof clock.day !== 'number' || typeof clock.hour !== 'number' || typeof clock.totalMinutes !== 'number') {
    return { ok: false, error: 'Save clock section is malformed.' };
  }
  const player = obj.player as Record<string, unknown>;
  if (!player.location || !player.vitals || typeof player.cash !== 'number') {
    return { ok: false, error: 'Save player section is incomplete.' };
  }
  const loc = player.location as Record<string, unknown>;
  if (typeof loc.districtId !== 'string' || !loc.localPos || typeof (loc.localPos as Record<string, unknown>).x !== 'number') {
    return { ok: false, error: 'Save player location anchor is invalid.' };
  }
  if (!Array.isArray(obj.incidents) || !Array.isArray(obj.gossipLog) || !Array.isArray(obj.vehicles)) {
    return { ok: false, error: 'Save log/vehicle lists are corrupted.' };
  }
  return { ok: true, data: obj as unknown as SaveSnapshot };
}

export function hydrateWorldFromSnapshot(target: WorldState, snap: SaveSnapshot): void {
  target.seed = snap.seed;
  target.clock = { ...snap.clock };
  target.weather = { ...snap.weather };
  target.player = JSON.parse(JSON.stringify(snap.player));
  target.npcs = JSON.parse(JSON.stringify(snap.npcs));
  target.incidents = JSON.parse(JSON.stringify(snap.incidents));
  target.gossipLog = JSON.parse(JSON.stringify(snap.gossipLog));
  target.story = JSON.parse(JSON.stringify(snap.story));
  target.discoveries = JSON.parse(JSON.stringify(snap.discoveries));
  target.vehicles = JSON.parse(JSON.stringify(snap.vehicles));
  target.settings = { ...target.settings, ...snap.settings };
  target.lastOffscreenTickMin = snap.clock.totalMinutes;
}

export function parseSaveJson(jsonText: string): { ok: true; data: SaveSnapshot } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText);
    return validateSaveSnapshot(parsed);
  } catch {
    return { ok: false, error: 'Invalid JSON syntax — import cancelled safely.' };
  }
}

export function saveToLocalStorage(state: WorldState, slotId = AUTO_SLOT): { ok: boolean; json: string } {
  const snap = serializeWorld(state, slotId);
  const json = JSON.stringify(snap);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(`${SAVE_STORAGE_PREFIX}${slotId}`, json);
    }
    return { ok: true, json };
  } catch {
    return { ok: false, json };
  }
}

export function loadFromLocalStorage(slotId = AUTO_SLOT): { ok: true; data: SaveSnapshot } | { ok: false; error: string } {
  try {
    if (typeof localStorage === 'undefined') {
      return { ok: false, error: 'Storage unavailable.' };
    }
    const raw = localStorage.getItem(`${SAVE_STORAGE_PREFIX}${slotId}`);
    if (!raw) return { ok: false, error: 'No save found in this slot.' };
    return parseSaveJson(raw);
  } catch {
    return { ok: false, error: 'Could not read save slot.' };
  }
}
