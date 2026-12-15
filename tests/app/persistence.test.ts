import { afterEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { createHistory, createRuleset, play } from '../../src/core';
import {
  DEFAULT_PREFERENCES,
  STORAGE_KEY,
  browserStorage,
  loadSnapshot,
  parsePreferences,
  parseSettings,
  saveSnapshot,
  type StorageLike,
} from '../../src/app/persistence';
import { DEFAULT_SETTINGS } from '../../src/app/settings';
import { mv } from '../helpers';

const rules = createRuleset();

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

const throwingStorage: StorageLike = {
  getItem: () => {
    throw new Error('SecurityError');
  },
  setItem: () => {
    throw new Error('QuotaExceededError');
  },
};

const sampleHistory = () => play(rules, play(rules, createHistory(rules), mv(rules, 'b1', 'a2')), mv(rules, 'e8', 'd7'));

describe('save and load', () => {
  it('round-trips settings, the game (including undo position) and preferences', () => {
    const storage = memoryStorage();
    const history = { ...sampleHistory(), cursor: 1 };
    const settings = { opponent: 'ai' as const, humanSide: 'geese' as const, difficulty: 'hard' as const };
    const preferences = { theme: 'dark' as const, tipDismissed: true };
    expect(saveSnapshot(storage, rules, { settings, history, preferences })).toBe(true);
    expect(loadSnapshot(storage, rules)).toEqual({ settings, history, preferences });
  });

  it('returns defaults when nothing is saved', () => {
    expect(loadSnapshot(memoryStorage(), rules)).toEqual({
      settings: DEFAULT_SETTINGS,
      history: null,
      preferences: DEFAULT_PREFERENCES,
    });
  });

  it('works without storage at all (blocked or unavailable)', () => {
    expect(loadSnapshot(null, rules).history).toBeNull();
    expect(saveSnapshot(null, rules, { settings: DEFAULT_SETTINGS, history: createHistory(rules), preferences: DEFAULT_PREFERENCES })).toBe(false);
  });

  it('survives storage that throws on every access (private mode, full quota)', () => {
    expect(loadSnapshot(throwingStorage, rules).history).toBeNull();
    expect(saveSnapshot(throwingStorage, rules, { settings: DEFAULT_SETTINGS, history: createHistory(rules), preferences: DEFAULT_PREFERENCES })).toBe(false);
  });

  it.each<[string, string]>([
    ['not JSON', '{oops'],
    ['JSON null', 'null'],
    ['an array', '[]'],
    ['a wrong version', JSON.stringify({ v: 2 })],
    ['oversized data', JSON.stringify({ v: 1, pad: 'x'.repeat(50_000) })],
  ])('ignores %s', (_label, raw) => {
    const snap = loadSnapshot(memoryStorage({ [STORAGE_KEY]: raw }), rules);
    expect(snap.history).toBeNull();
    expect(snap.settings).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid parts when only one part is corrupted', () => {
    const storage = memoryStorage();
    saveSnapshot(storage, rules, {
      settings: { opponent: 'human', humanSide: 'fox', difficulty: 'easy' },
      history: sampleHistory(),
      preferences: { theme: 'light', tipDismissed: true },
    });
    const data = JSON.parse(storage.data[STORAGE_KEY]!) as Record<string, unknown>;
    data['game'] = { version: 1, configId: 'classic-8x8', moves: [[0, 31]], cursor: 1 }; // illegal move
    storage.data[STORAGE_KEY] = JSON.stringify(data);
    const snap = loadSnapshot(storage, rules);
    expect(snap.history).toBeNull();
    expect(snap.settings.opponent).toBe('human');
    expect(snap.preferences.theme).toBe('light');
  });

  it('never throws on arbitrary stored strings or JSON', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.json(), fc.jsonValue().map((v) => JSON.stringify({ v: 1, game: v, settings: v, preferences: v }))), (raw) => {
        expect(() => loadSnapshot(memoryStorage({ [STORAGE_KEY]: raw }), rules)).not.toThrow();
      }),
      { numRuns: 1000 },
    );
  });
});

describe('field parsers', () => {
  it('fills in defaults for unknown or missing settings', () => {
    expect(parseSettings({ opponent: 'robot', humanSide: 'owl', difficulty: 'godlike' })).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ difficulty: 'perfect' })).toEqual({ ...DEFAULT_SETTINGS, difficulty: 'perfect' });
    expect(parseSettings('nope')).toEqual(DEFAULT_SETTINGS);
  });

  it('accepts only known themes and a strict boolean for the tip', () => {
    expect(parsePreferences({ theme: 'neon', tipDismissed: 'yes' })).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences({ theme: 'dark', tipDismissed: true })).toEqual({ theme: 'dark', tipDismissed: true });
  });
});

describe('browserStorage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns localStorage when it works, leaving no probe key behind', () => {
    const data = new Map<string, string>();
    const fake = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => data.set(k, v),
      removeItem: (k: string) => data.delete(k),
    };
    vi.stubGlobal('localStorage', fake);
    expect(browserStorage()).toBe(fake);
    expect(data.size).toBe(0);
  });

  it('returns null when storage is blocked', () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new Error('SecurityError');
      },
    });
    expect(browserStorage()).toBeNull();
  });

  it('returns null when storage does not exist', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(browserStorage()).toBeNull();
  });
});
