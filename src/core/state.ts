/**
 * Game state and bit helpers.
 *
 * The geese are a 32-bit mask over playable squares (bit i = square i) and the
 * fox is a square index. This keeps states tiny and immutable, makes move
 * generation a few bit operations, and gives every position a unique numeric key.
 */
import type { Side } from './config';

export interface GameState {
  readonly fox: number;
  /** Unsigned 32-bit mask of goose squares. */
  readonly geese: number;
  readonly toMove: Side;
  /** Number of moves (plies) played so far. */
  readonly ply: number;
}

/** Mask with only `square` set, as an unsigned 32-bit number. */
export const bit = (square: number): number => (1 << square) >>> 0;

export const hasBit = (mask: number, square: number): boolean => ((mask >>> square) & 1) === 1;

export function popcount(mask: number): number {
  let m = mask >>> 0;
  m = m - ((m >>> 1) & 0x55555555);
  m = (m & 0x33333333) + ((m >>> 2) & 0x33333333);
  return (Math.imul((m + (m >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24);
}

/** Square indices set in `mask`, lowest first. */
export function squaresOf(mask: number): number[] {
  const out: number[] = [];
  let m = mask >>> 0;
  while (m !== 0) {
    const low = m & -m;
    out.push(31 - Math.clz32(low));
    m = (m ^ low) >>> 0;
  }
  return out;
}

/**
 * Unique key for a position (ignores ply): geese * 64 + fox * 2 + side.
 * Fits safely in a JS number (< 2^38).
 */
export const stateKey = (s: GameState): number =>
  s.geese * 64 + s.fox * 2 + (s.toMove === 'fox' ? 1 : 0);

export function stateFromKey(key: number, ply = 0): GameState {
  return {
    geese: Math.floor(key / 64) >>> 0,
    fox: Math.floor(key / 2) % 32,
    toMove: key % 2 === 1 ? 'fox' : 'geese',
    ply,
  };
}

export const occupied = (s: GameState): number => (s.geese | bit(s.fox)) >>> 0;
