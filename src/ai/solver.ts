/**
 * Exact solver: the "Perfect" AI and the source of exact hints.
 *
 * Geese only ever move forward, and every fox move is followed by a geese move,
 * so a position can never repeat: the game graph has no cycles. That means a
 * memoized depth-first search gives every reachable position its exact value
 * ("side to move wins/loses in N plies") without any search limits or guesswork.
 *
 * Values are from the point of view of the side to move:
 *   WIN - n  = wins in n plies,   -(WIN - n) = loses in n plies.
 * The winner prefers the fastest win; the loser the slowest loss.
 */
import { otherSide, stateKey, type GameState, type Move, type Ruleset } from '../core';
import { pick } from './rng';
import type { Analysis, Engine, Random } from './types';

export const WIN = 1000;

/** Value one ply earlier, seen from the other side. */
const backUp = (childValue: number): number => (childValue > 0 ? -childValue + 1 : -childValue - 1);

export interface Solver {
  /** Exact value of a position for the side to move. */
  value(state: GameState): number;
  analyze(state: GameState): Analysis;
  /** All moves that achieve the best possible value (empty if the game is over). */
  bestMoves(state: GameState): Move[];
  /** Number of positions solved so far. */
  readonly size: number;
}

/** Largest table we allocate (entries = bytes). Bigger variants fall back to a Map. */
const MAX_TABLE_ENTRIES = 16_000_000;

/** Memo storage: get returns undefined if the position has not been solved yet. */
interface Memo {
  get(s: GameState): number | undefined;
  set(s: GameState, value: number): void;
  readonly size: number;
}

/**
 * Compact memo: one signed byte per possible position, indexed by
 * (combination rank of the geese squares, fox square, side to move).
 * The byte stores ±(plies + 1): positive = side to move wins, 0 = unknown.
 * The classic game needs C(32,4) × 32 × 2 ≈ 2.3 million bytes.
 */
function createTableMemo(squares: number, geese: number): Memo | null {
  const binom: number[][] = [];
  for (let i = 0; i <= squares; i++) {
    binom.push([]);
    for (let j = 0; j <= geese; j++) {
      binom[i]![j] = j === 0 ? 1 : i === 0 ? 0 : binom[i - 1]![j - 1]! + binom[i - 1]![j]!;
    }
  }
  const combos = binom[squares]![geese]!;
  const entries = combos * squares * 2;
  if (entries > MAX_TABLE_ENTRIES) return null;
  const table = new Int8Array(entries);
  let size = 0;

  const index = (s: GameState): number => {
    // Colex rank of the set geese bits: sum of C(position, k) for the k-th lowest bit.
    let rank = 0;
    let k = 1;
    let m = s.geese >>> 0;
    while (m !== 0) {
      const low = m & -m;
      rank += binom[31 - Math.clz32(low)]![k]!;
      k++;
      m = (m ^ low) >>> 0;
    }
    return (rank * squares + s.fox) * 2 + (s.toMove === 'fox' ? 1 : 0);
  };

  return {
    get(s) {
      const b = table[index(s)]!;
      if (b === 0) return undefined;
      return b > 0 ? WIN - (b - 1) : -(WIN - (-b - 1));
    },
    set(s, v) {
      const i = index(s);
      if (table[i] === 0) size++;
      table[i] = v > 0 ? WIN - v + 1 : -(WIN + v + 1);
    },
    get size() {
      return size;
    },
  };
}

function createMapMemo(): Memo {
  const map = new Map<number, number>();
  return {
    get: (s) => map.get(stateKey(s)),
    set: (s, v) => map.set(stateKey(s), v),
    get size() {
      return map.size;
    },
  };
}

export interface SolverOptions {
  /** 'auto' (default) uses the compact table when it fits, else a Map. */
  readonly storage?: 'auto' | 'map';
}

export function createSolver(rules: Ruleset, options: SolverOptions = {}): Solver {
  // The table stores plies in a signed byte, so games must stay short.
  if (!Number.isFinite(rules.maxPlies) || rules.maxPlies > 120) {
    throw new Error('the exact solver needs a variant where the game always ends quickly');
  }
  const memo =
    (options.storage === 'map'
      ? null
      : createTableMemo(rules.geometry.squareCount, rules.config.geeseStart.length)) ?? createMapMemo();

  const value = (s: GameState): number => {
    const cached = memo.get(s);
    if (cached !== undefined) return cached;
    const status = rules.status(s);
    let best: number;
    if (status.kind === 'won') {
      best = status.winner === s.toMove ? WIN : -WIN;
    } else {
      best = -Infinity;
      for (const m of rules.legalMoves(s)) {
        const v = backUp(value(rules.applyMove(s, m)));
        if (v > best) best = v;
      }
    }
    memo.set(s, best);
    return best;
  };

  const bestMoves = (s: GameState): Move[] => {
    const moves = rules.legalMoves(s);
    if (moves.length === 0) return [];
    const scored = moves.map((m) => ({ m, v: backUp(value(rules.applyMove(s, m))) }));
    const top = Math.max(...scored.map((x) => x.v));
    return scored.filter((x) => x.v === top).map((x) => x.m);
  };

  return {
    value,
    bestMoves,
    analyze(s) {
      const v = value(s);
      return v > 0 ? { winner: s.toMove, plies: WIN - v } : { winner: otherSide(s.toMove), plies: WIN + v };
    },
    get size() {
      return memo.size;
    },
  };
}

/** Perfect play. Picks randomly among equally good moves so games vary. */
export function createPerfectEngine(solver: Solver, random: Random): Engine {
  return {
    id: 'perfect',
    chooseMove(state) {
      const moves = solver.bestMoves(state);
      return moves.length === 0 ? null : pick(moves, random);
    },
  };
}
