/**
 * Game history with undo/redo, and conversion to/from a plain saved record.
 * All functions are pure: they return a new History and never mutate.
 */
import type { Ruleset, Move } from './rules';
import type { GameState } from './state';

export interface History {
  /** states[0] is the start position; states[i + 1] follows moves[i]. */
  readonly states: readonly GameState[];
  readonly moves: readonly Move[];
  /** Index into states of the position being shown/played. */
  readonly cursor: number;
}

export interface SavedGame {
  readonly version: 1;
  readonly configId: string;
  readonly moves: readonly (readonly [number, number])[];
  readonly cursor: number;
}

export const SAVED_GAME_VERSION = 1;

export function createHistory(rules: Ruleset): History {
  return { states: [rules.initialState()], moves: [], cursor: 0 };
}

export const currentState = (h: History): GameState => h.states[h.cursor]!;
export const canUndo = (h: History): boolean => h.cursor > 0;
export const canRedo = (h: History): boolean => h.cursor < h.moves.length;
export const lastMove = (h: History): Move | null => (h.cursor > 0 ? h.moves[h.cursor - 1]! : null);

/** Plays a move from the current position, discarding any redo moves. Throws if illegal. */
export function play(rules: Ruleset, h: History, move: Move): History {
  const next = rules.applyMove(currentState(h), move);
  const cut = h.cursor;
  return {
    states: [...h.states.slice(0, cut + 1), next],
    moves: [...h.moves.slice(0, cut), { from: move.from, to: move.to }],
    cursor: cut + 1,
  };
}

/** Moves the cursor back by up to `steps` plies (clamped at the start). */
export function undo(h: History, steps = 1): History {
  return { ...h, cursor: Math.max(0, h.cursor - Math.max(0, Math.floor(steps))) };
}

/** Moves the cursor forward by up to `steps` plies (clamped at the end). */
export function redo(h: History, steps = 1): History {
  return { ...h, cursor: Math.min(h.moves.length, h.cursor + Math.max(0, Math.floor(steps))) };
}

/** Jumps to a specific ply (clamped). */
export function goTo(h: History, ply: number): History {
  const p = Number.isFinite(ply) ? Math.floor(ply) : 0;
  return { ...h, cursor: Math.min(h.moves.length, Math.max(0, p)) };
}

export function toSavedGame(rules: Ruleset, h: History): SavedGame {
  return {
    version: SAVED_GAME_VERSION,
    configId: rules.config.id,
    moves: h.moves.map((m) => [m.from, m.to] as const),
    cursor: h.cursor,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Rebuilds a History from untrusted data (e.g. browser storage).
 * Every field is checked and every move is replayed through the rules,
 * so tampered or corrupted data can never produce an impossible position.
 * Returns null if anything is wrong.
 */
export function fromSavedGame(rules: Ruleset, data: unknown): History | null {
  if (!isRecord(data)) return null;
  if (data['version'] !== SAVED_GAME_VERSION) return null;
  if (data['configId'] !== rules.config.id) return null;
  const moves = data['moves'];
  const cursor = data['cursor'];
  if (!Array.isArray(moves)) return null;
  if (moves.length > Math.min(rules.maxPlies, 10_000)) return null;
  if (typeof cursor !== 'number' || !Number.isInteger(cursor) || cursor < 0 || cursor > moves.length) {
    return null;
  }
  let h = createHistory(rules);
  for (const m of moves) {
    if (!Array.isArray(m) || m.length !== 2) return null;
    const [from, to] = m as unknown[];
    if (typeof from !== 'number' || typeof to !== 'number') return null;
    const move = { from, to };
    if (!rules.isLegal(currentState(h), move)) return null;
    h = play(rules, h, move);
  }
  return goTo(h, cursor);
}
