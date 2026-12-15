/**
 * Game-tree search for the Medium and Hard levels: negamax with alpha-beta
 * pruning, iterative deepening under a time budget, a transposition table
 * (a cache of positions already searched) and move ordering.
 */
import { stateKey, type GameState, type Move, type Ruleset } from '../core';
import type { Evaluator } from './evaluate';
import type { Random } from './types';

/** Scores above MATE - 1000 mean "forced win"; the exact value encodes how soon. */
export const MATE = 100_000;
const MATE_THRESHOLD = MATE - 1000;
const INF = MATE + 1;

/** How a cached score relates to the true value. */
const Bound = { Exact: 0, Lower: 1, Upper: 2 } as const;
type Bound = (typeof Bound)[keyof typeof Bound];

interface TTEntry {
  depth: number;
  score: number;
  bound: Bound;
  best: Move | null;
}

export interface ScoredMove {
  readonly move: Move;
  readonly score: number;
}

export interface SearchResult {
  readonly move: Move | null;
  readonly score: number;
  /** Deepest fully completed search depth. */
  readonly depth: number;
  readonly nodes: number;
}

export interface Search {
  /** Iterative deepening until maxDepth, a forced result, or the time budget runs out. */
  bestMove(state: GameState, maxDepth: number, timeBudgetMs: number, random?: Random): SearchResult;
  /** Exact score of every root move at a fixed depth (no root pruning). */
  scoreMoves(state: GameState, depth: number): ScoredMove[];
}

/** Thrown internally to unwind the search when time is up. */
class Timeout extends Error {
  override readonly name = 'Timeout';
}

const MAX_TT_SIZE = 1_000_000;

export function createSearch(
  rules: Ruleset,
  evaluator: Evaluator,
  clock: () => number = () => performance.now(),
): Search {
  const tt = new Map<number, TTEntry>();
  let nodes = 0;
  let deadline = Infinity;

  // Mate scores are stored relative to the node, so they stay valid at any depth.
  const toTT = (score: number, ply: number): number =>
    score > MATE_THRESHOLD ? score + ply : score < -MATE_THRESHOLD ? score - ply : score;
  const fromTT = (score: number, ply: number): number =>
    score > MATE_THRESHOLD ? score - ply : score < -MATE_THRESHOLD ? score + ply : score;

  const sameMove = (a: Move | null, b: Move): boolean => a?.from === b.from && a.to === b.to;

  /** TT move first, then moves whose resulting position looks best for the mover. */
  const orderMoves = (s: GameState, moves: Move[], ttMove: Move | null): Move[] => {
    const scored = moves.map((m) => {
      const child = rules.applyMove(s, m);
      const key = sameMove(ttMove, m) ? INF : -evaluator.evaluate(child);
      return { m, key };
    });
    scored.sort((a, b) => b.key - a.key);
    return scored.map((x) => x.m);
  };

  const negamax = (s: GameState, depth: number, alphaIn: number, beta: number, ply: number): number => {
    nodes++;
    if ((nodes & 1023) === 0 && clock() > deadline) throw new Timeout();

    const status = rules.status(s);
    if (status.kind === 'won') {
      return status.winner === s.toMove ? MATE - ply : -(MATE - ply);
    }
    if (depth <= 0) return evaluator.evaluate(s);

    let alpha = alphaIn;
    const key = stateKey(s);
    const entry = tt.get(key);
    if (entry && entry.depth >= depth) {
      const score = fromTT(entry.score, ply);
      if (entry.bound === Bound.Exact) return score;
      if (entry.bound === Bound.Lower && score >= beta) return score;
      if (entry.bound === Bound.Upper && score <= alpha) return score;
    }

    const moves = depth >= 2 ? orderMoves(s, rules.legalMoves(s), entry?.best ?? null) : rules.legalMoves(s);
    let best = -INF;
    let bestMove: Move | null = null;
    for (const m of moves) {
      const score = -negamax(rules.applyMove(s, m), depth - 1, -beta, -alpha, ply + 1);
      if (score > best) {
        best = score;
        bestMove = m;
      }
      if (score > alpha) alpha = score;
      if (alpha >= beta) break;
    }

    const bound = best <= alphaIn ? Bound.Upper : best >= beta ? Bound.Lower : Bound.Exact;
    if (tt.size >= MAX_TT_SIZE) tt.clear();
    tt.set(key, { depth, score: toTT(best, ply), bound, best: bestMove });
    return best;
  };

  const shuffle = <T>(items: T[], random: Random): T[] => {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j]!, items[i]!];
    }
    return items;
  };

  return {
    bestMove(state, maxDepth, timeBudgetMs, random) {
      nodes = 0;
      const root = rules.legalMoves(state);
      if (root.length === 0) return { move: null, score: 0, depth: 0, nodes };
      if (random) shuffle(root, random); // varies choices among equally good moves
      deadline = clock() + Math.max(1, timeBudgetMs);

      let best: SearchResult = { move: root[0]!, score: -INF, depth: 0, nodes: 0 };
      for (let depth = 1; depth <= maxDepth; depth++) {
        try {
          const ordered = orderMoves(state, root, best.depth > 0 ? best.move : null);
          let alpha = -INF;
          let iterBest: Move = ordered[0]!;
          for (const m of ordered) {
            const score = -negamax(rules.applyMove(state, m), depth - 1, -INF, -alpha, 1);
            if (score > alpha) {
              alpha = score;
              iterBest = m;
            }
          }
          best = { move: iterBest, score: alpha, depth, nodes };
          if (Math.abs(alpha) > MATE_THRESHOLD) break; // forced result found: deeper search can't change it
        } catch (e) {
          if (e instanceof Timeout) break;
          throw e;
        }
      }
      deadline = Infinity;
      return { ...best, nodes };
    },

    scoreMoves(state, depth) {
      deadline = Infinity;
      return rules.legalMoves(state).map((move) => ({
        move,
        score: -negamax(rules.applyMove(state, move), depth - 1, -INF, INF, 1),
      }));
    },
  };
}

/** True if the score means a forced win (positive) or loss (negative). */
export const isForced = (score: number): boolean => Math.abs(score) > MATE_THRESHOLD;

