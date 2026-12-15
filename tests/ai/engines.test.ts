import { beforeAll, describe, expect, it } from 'vitest';
import { createRuleset, type GameState } from '../../src/core';
import { createEasyEngine, createEngineSet, createHardEngine, createMediumEngine } from '../../src/ai/engines';
import { createEvaluator } from '../../src/ai/evaluate';
import { seededRandom } from '../../src/ai/rng';
import { createSearch, isForced, MATE } from '../../src/ai/search';
import { createPerfectEngine, createSolver, type Solver } from '../../src/ai/solver';
import { DIFFICULTIES, type Engine } from '../../src/ai/types';
import { pos } from '../helpers';
import { playGame, samplePositions } from './helpers';

const rules = createRuleset();
const evaluator = createEvaluator(rules);
/** A clock that never advances: searches run to their depth limit, so results don't depend on machine speed. */
const frozenClock = () => 0;
let solver: Solver;

beforeAll(() => {
  solver = createSolver(rules);
});

/** Hard with a fixed depth instead of a time budget (deterministic for tests). */
function fixedDepthHard(depth: number, seed: number): Engine {
  const search = createSearch(rules, evaluator, frozenClock);
  const random = seededRandom(seed);
  return { id: 'hard', chooseMove: (s) => search.bestMove(s, depth, 1, random).move };
}

describe('every level', () => {
  const set = createEngineSet(rules, seededRandom(10));
  const positions = samplePositions(rules, seededRandom(11), 25);

  it.each(DIFFICULTIES)('%s always returns a legal move in ongoing positions', (d) => {
    const engine = d === 'hard' ? fixedDepthHard(4, 1) : set.get(d);
    for (const s of positions) {
      const m = engine.chooseMove(s);
      expect(m).not.toBeNull();
      expect(rules.isLegal(s, m!)).toBe(true);
    }
  });

  it.each(DIFFICULTIES)('%s returns null when the game is over', (d) => {
    const over = pos(rules, 'b1', ['a6', 'c6', 'e6', 'g6'], 'geese');
    expect(set.get(d).chooseMove(over)).toBeNull();
  });

  it.each(DIFFICULTIES)('%s takes an immediate win', (d) => {
    const s = pos(rules, 'c2', ['a6', 'c6', 'e6', 'g6'], 'fox');
    const engine = d === 'hard' ? fixedDepthHard(4, 1) : set.get(d);
    const m = engine.chooseMove(s)!;
    expect(rules.geometry.rowOf[m.to]).toBe(7);
  });

  it('reuses one engine instance per level', () => {
    expect(set.get('medium')).toBe(set.get('medium'));
  });
});

describe('search', () => {
  it('finds a winning move whenever a win is within its depth (checked against the solver)', () => {
    const search = createSearch(rules, evaluator, frozenClock);
    let checked = 0;
    for (const s of samplePositions(rules, seededRandom(20), 60)) {
      const a = solver.analyze(s);
      if (a.winner !== s.toMove || a.plies > 7) continue;
      const { move, score } = search.bestMove(s, 8, 1);
      const after = solver.analyze(rules.applyMove(s, move!));
      expect(after.winner).toBe(s.toMove);
      expect(isForced(score) && score > 0).toBe(true);
      checked++;
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('reports a forced loss when every move loses quickly', () => {
    const search = createSearch(rules, evaluator, frozenClock);
    // Fox in the corner; geese about to close it in.
    const s = pos(rules, 'a8', ['c6', 'd5', 'b1', 'f1'], 'geese');
    const { score } = search.bestMove(s, 6, 1);
    expect(score).toBeGreaterThan(MATE - 100); // geese win soon
  });

  it('scoreMoves scores every legal move', () => {
    const search = createSearch(rules, evaluator, frozenClock);
    const s = rules.initialState();
    const scored = search.scoreMoves(s, 3);
    expect(scored.map((x) => x.move)).toEqual(rules.legalMoves(s));
    for (const x of scored) expect(Number.isFinite(x.score)).toBe(true);
  });

  it('respects its time budget', () => {
    const search = createSearch(rules, evaluator);
    const t0 = performance.now();
    const r = search.bestMove(rules.initialState(), 64, 50);
    const elapsed = performance.now() - t0;
    expect(r.move).not.toBeNull();
    expect(r.depth).toBeGreaterThanOrEqual(1);
    expect(elapsed).toBeLessThan(50 + 150);
  });

  it('Hard uses its default budget and still answers on the start position', () => {
    const hard = createHardEngine(createSearch(rules, evaluator), seededRandom(1));
    const m = hard.chooseMove(rules.initialState(), { timeBudgetMs: 30 });
    expect(rules.isLegal(rules.initialState(), m!)).toBe(true);
  });
});

describe('strength (seeded, deterministic)', () => {
  const games = (fox: Engine, geese: Engine, n: number) => {
    let foxWins = 0;
    for (let i = 0; i < n; i++) if (playGame(rules, fox, geese).winner === 'fox') foxWins++;
    return foxWins;
  };

  it('Perfect geese never lose, whoever plays the fox', () => {
    const geese = createPerfectEngine(solver, seededRandom(30));
    expect(games(createEasyEngine(rules, seededRandom(31)), geese, 20)).toBe(0);
    expect(games(createMediumEngine(createSearch(rules, evaluator, frozenClock), seededRandom(32)), geese, 20)).toBe(0);
    expect(games(fixedDepthHard(6, 33), geese, 5)).toBe(0);
    expect(games(createPerfectEngine(solver, seededRandom(34)), geese, 20)).toBe(0);
  });

  it('Hard geese beat even the Perfect fox', () => {
    expect(games(createPerfectEngine(solver, seededRandom(40)), fixedDepthHard(8, 41), 5)).toBe(0);
  });

  it('levels are ordered: Medium geese beat Easy fox far more often than not', () => {
    const fox = createEasyEngine(rules, seededRandom(50));
    const geese = createMediumEngine(createSearch(rules, evaluator, frozenClock), seededRandom(51));
    expect(games(fox, geese, 40)).toBeLessThan(10);
  });

  it('Hard fox beats Easy geese', () => {
    expect(games(fixedDepthHard(6, 60), createEasyEngine(rules, seededRandom(61)), 10)).toBeGreaterThanOrEqual(8);
  });
});

describe('evaluation', () => {
  it('prefers an open path for the fox over a walled-in fox', () => {
    const open: GameState = pos(rules, 'd5', ['a2', 'c2', 'e2', 'g2'], 'fox');
    const walled: GameState = pos(rules, 'd5', ['a4', 'c4', 'e4', 'g4'], 'fox');
    expect(evaluator.foxScore(open)).toBeGreaterThan(evaluator.foxScore(walled));
  });

  it('a bigger pocket is better for a walled-in fox', () => {
    const big = pos(rules, 'b7', ['a4', 'c4', 'e4', 'g4'], 'fox');
    const small = pos(rules, 'b7', ['a6', 'c6', 'e6', 'g6'], 'fox');
    expect(evaluator.foxScore(big)).toBeGreaterThan(evaluator.foxScore(small));
  });

  it('is symmetric between the two sides', () => {
    const s = rules.initialState();
    expect(evaluator.evaluate(s)).toBe(-evaluator.evaluate({ ...s, toMove: 'fox' }));
  });
});
