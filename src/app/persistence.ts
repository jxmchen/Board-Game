/**
 * Saves the game in progress and the player's preferences in browser storage,
 * and loads them back on the next visit.
 *
 * Storage is treated as untrusted: it can be missing, corrupted, from an older
 * version, edited by hand, or unavailable (private browsing, full quota).
 * Every field is validated separately, games are replayed move by move through
 * the rules, and anything invalid falls back to a default. Nothing here throws.
 */
import { fromSavedGame, toSavedGame, type History, type Ruleset } from '../core';
import { isDifficulty } from '../ai';
import { DEFAULT_SETTINGS, type GameSettings } from './settings';

export type Theme = 'system' | 'light' | 'dark';

export interface Preferences {
  readonly theme: Theme;
  /** The first-visit tip has been dismissed. */
  readonly tipDismissed: boolean;
}

export const DEFAULT_PREFERENCES: Preferences = Object.freeze({ theme: 'system', tipDismissed: false });

export interface Snapshot {
  readonly settings: GameSettings;
  readonly history: History | null;
  readonly preferences: Preferences;
}

/** The subset of the Web Storage API we use (lets tests use a fake). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const STORAGE_KEY = 'fox-and-geese:v1';
/** Saved data larger than this is ignored (a real save is well under 2 KB). */
const MAX_BYTES = 20_000;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function parseSettings(v: unknown): GameSettings {
  if (!isRecord(v)) return DEFAULT_SETTINGS;
  const opponent = v['opponent'] === 'human' || v['opponent'] === 'ai' ? v['opponent'] : DEFAULT_SETTINGS.opponent;
  const humanSide = v['humanSide'] === 'fox' || v['humanSide'] === 'geese' ? v['humanSide'] : DEFAULT_SETTINGS.humanSide;
  const difficulty = isDifficulty(v['difficulty']) ? v['difficulty'] : DEFAULT_SETTINGS.difficulty;
  return { opponent, humanSide, difficulty };
}

export function parsePreferences(v: unknown): Preferences {
  if (!isRecord(v)) return DEFAULT_PREFERENCES;
  const t = v['theme'];
  return {
    theme: t === 'light' || t === 'dark' || t === 'system' ? t : DEFAULT_PREFERENCES.theme,
    tipDismissed: v['tipDismissed'] === true,
  };
}

/** Reads and validates saved data. Never throws; missing or bad parts become defaults. */
export function loadSnapshot(storage: StorageLike | null, rules: Ruleset): Snapshot {
  const fallback: Snapshot = { settings: DEFAULT_SETTINGS, history: null, preferences: DEFAULT_PREFERENCES };
  if (!storage) return fallback;
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return fallback;
  }
  if (raw === null || raw.length > MAX_BYTES) return fallback;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return fallback;
  }
  if (!isRecord(data) || data['v'] !== 1) return fallback;
  return {
    settings: parseSettings(data['settings']),
    history: fromSavedGame(rules, data['game']),
    preferences: parsePreferences(data['preferences']),
  };
}

/** Writes the snapshot. Returns false if storage is unavailable or full. Never throws. */
export function saveSnapshot(
  storage: StorageLike | null,
  rules: Ruleset,
  snapshot: { settings: GameSettings; history: History; preferences: Preferences },
): boolean {
  if (!storage) return false;
  try {
    const data = {
      v: 1,
      settings: snapshot.settings,
      game: toSavedGame(rules, snapshot.history),
      preferences: snapshot.preferences,
    };
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

/** The browser's localStorage, or null if it is blocked (some private modes throw on access). */
export function browserStorage(): StorageLike | null {
  try {
    const s = globalThis.localStorage;
    const probe = `${STORAGE_KEY}:probe`;
    s.setItem(probe, '1');
    s.removeItem(probe);
    return s;
  } catch {
    return null;
  }
}
