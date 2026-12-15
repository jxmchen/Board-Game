/**
 * The four AI levels, all behind the same Engine interface.
 * Adding a level = add a factory here and a name in types.ts.
 */
import type { GameState, Ruleset } from '../core';
import { createEvaluator } from './evaluate';
import { pick } from './rng';
import { createSearch, type Search } from './search';
import { createPerfectEngine, createSolver, type Solver } from './solver';
import type { Difficulty, Engine, Random } from './types';

/** Default time budgets (ms). Hard stops earlier when it finds a forced result. */
export const HARD_TIME_BUDGET_MS = 300;
const HARD_MAX_DEPTH = 64;
const MEDIUM_DEPTH = 4;
/** Chance that Medium plays its best move; otherwise one of its top three. */
const MEDIUM_ACCURACY = 0.75;
/** Chance that Easy avoids a move that hands the opponent an immediate win. */
const EASY_CAUTION = 0.6;

const wins = (rules: Ruleset, s: GameState): boolean => {
  const st = rules.status(s);
  return st.kind === 'won' && st.winner !== s.toMove; // the side that just moved won
};

/** Easy: takes an immediate win; otherwise random, usually avoiding blunders. */
export function createEasyEngine(rules: Ruleset, random: Random): Engine {
  return {
    id: 'easy',
    chooseMove(state) {
      const moves = rules.legalMoves(state);
      if (moves.length === 0) return null;
      const winning = moves.filter((m) => wins(rules, rules.applyMove(state, m)));
      if (winning.length > 0) return pick(winning, random);
      if (random() < EASY_CAUTION) {
        const safe = moves.filter((m) => {
          const next = rules.applyMove(state, m);
          return !rules.legalMoves(next).some((r) => wins(rules, rules.applyMove(next, r)));
        });
        if (safe.length > 0) return pick(safe, random);
      }
      return pick(moves, random);
    },
  };
}

/** Medium: a shallow search that usually, but not always, plays its best move. */
export function createMediumEngine(search: Search, random: Random): Engine {
  return {
    id: 'medium',
    chooseMove(state) {
      const scored = search.scoreMoves(state, MEDIUM_DEPTH);
      if (scored.length === 0) return null;
      scored.sort((a, b) => b.score - a.score);
      const top = scored[0]!.score;
      if (random() < MEDIUM_ACCURACY) {
        return pick(scored.filter((x) => x.score === top), random).move;
      }
      return pick(scored.slice(0, 3), random).move;
    },
  };
}

/** Hard: deep iterative-deepening search under a time budget. */
export function createHardEngine(search: Search, random: Random): Engine {
  return {
    id: 'hard',
    chooseMove(state, options) {
      return search.bestMove(state, HARD_MAX_DEPTH, options?.timeBudgetMs ?? HARD_TIME_BUDGET_MS, random).move;
    },
  };
}

/**
 * Creates engines on demand and shares the expensive parts between them:
 * one search cache for Medium/Hard and one solver for Perfect and hints.
 */
export interface EngineSet {
  get(difficulty: Difficulty): Engine;
  /** The exact solver (built on first use). */
  solver(): Solver;
}

export function createEngineSet(rules: Ruleset, random: Random): EngineSet {
  let search: Search | null = null;
  let solver: Solver | null = null;
  const engines = new Map<Difficulty, Engine>();
  const getSearch = (): Search => (search ??= createSearch(rules, createEvaluator(rules)));
  const getSolver = (): Solver => (solver ??= createSolver(rules));

  const make = (d: Difficulty): Engine => {
    switch (d) {
      case 'easy':
        return createEasyEngine(rules, random);
      case 'medium':
        return createMediumEngine(getSearch(), random);
      case 'hard':
        return createHardEngine(getSearch(), random);
      case 'perfect':
        return createPerfectEngine(getSolver(), random);
    }
  };

  return {
    get(d) {
      let e = engines.get(d);
      if (!e) {
        e = make(d);
        engines.set(d, e);
      }
      return e;
    },
    solver: getSolver,
  };
}

