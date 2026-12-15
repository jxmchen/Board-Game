import { beforeAll, describe, expect, it } from 'vitest';
import { CLASSIC, createRuleset, otherSide } from '../../src/core';
import { seededRandom } from '../../src/ai/rng';
import { WIN, createPerfectEngine, createSolver, type Solver } from '../../src/ai/solver';
import { createEasyEngine } from '../../src/ai/engines';
import { pos } from '../helpers';
import { playGame, samplePositions } from './helpers';

const rules = createRuleset();
let solver: Solver;

beforeAll(() => {
  solver = createSolver(rules);
});

describe('solver (classic)', () => {
  it('solves the start position: the geese win in 43 plies with perfect play', () => {
    expect(solver.analyze(rules.initialState())).toEqual({ winner: 'geese', plies: 43 });
    expect(solver.size).toBeGreaterThan(800_000);
  });

  it('values finished games exactly', () => {
    const foxWon = pos(rules, 'b1', ['a6', 'c6', 'e6', 'g6'], 'geese');
    expect(solver.value(foxWon)).toBe(-WIN);
    expect(solver.analyze(foxWon)).toEqual({ winner: 'fox', plies: 0 });
    const trapped = pos(rules, 'a8', ['b7', 'b1', 'd1', 'f1'], 'fox');
    expect(solver.analyze(trapped)).toEqual({ winner: 'geese', plies: 0 });
    expect(solver.bestMoves(trapped)).toEqual([]);
  });

  it('finds a win in one', () => {
    const s = pos(rules, 'c2', ['a6', 'c6', 'e6', 'g6'], 'fox');
    expect(solver.analyze(s)).toEqual({ winner: 'fox', plies: 1 });
    for (const m of solver.bestMoves(s)) expect(rules.geometry.rowOf[m.to]).toBe(7);
  });

  it('is self-consistent: every position’s value follows from its best child', () => {
    for (const s of samplePositions(rules, seededRandom(1), 40)) {
      const a = solver.analyze(s);
      const best = solver.bestMoves(s);
      expect(best.length).toBeGreaterThan(0);
      for (const m of best) {
        const child = solver.analyze(rules.applyMove(s, m));
        expect(child.winner).toBe(a.winner);
        expect(child.plies).toBe(a.plies - 1);
      }
      // No move does better for the side to move than the best moves.
      for (const m of rules.legalMoves(s)) {
        const child = solver.analyze(rules.applyMove(s, m));
        if (a.winner !== s.toMove) expect(child.winner).toBe(otherSide(s.toMove));
      }
    }
  });

  it('perfect vs perfect from the start: geese win in exactly 43 plies', () => {
    const r = seededRandom(2);
    const perfect = createPerfectEngine(solver, r);
    expect(playGame(rules, perfect, perfect)).toEqual({ winner: 'geese', plies: 43 });
  });

  it('the winning side never loses, and never takes longer than predicted', () => {
    const r = seededRandom(3);
    const perfect = createPerfectEngine(solver, r);
    const easy = createEasyEngine(rules, r);
    for (const s of samplePositions(rules, seededRandom(4), 30).filter((_, i) => i % 5 === 0)) {
      const a = solver.analyze(s);
      const fox = a.winner === 'fox' ? perfect : easy;
      const geese = a.winner === 'geese' ? perfect : easy;
      const result = playGame(rules, fox, geese, s);
      expect(result.winner).toBe(a.winner);
      expect(result.plies).toBeLessThanOrEqual(a.plies);
    }
  });

  it('table storage and map storage agree', () => {
    const viaMap = createSolver(rules, { storage: 'map' });
    for (const s of samplePositions(rules, seededRandom(5), 15)) {
      expect(viaMap.value(s)).toBe(solver.value(s));
    }
  });
});

describe('solver (variants)', () => {
  it('solves a 6x6 board with three geese', () => {
    const small = createRuleset({
      ...CLASSIC,
      id: 'small',
      rows: 6,
      cols: 6,
      foxStart: { row: 0, col: 2 },
      geeseStart: [{ row: 5, col: 1 }, { row: 5, col: 3 }, { row: 5, col: 5 }],
      foxGoalRow: 5,
    });
    const s = createSolver(small);
    const a = s.analyze(small.initialState());
    expect(['fox', 'geese']).toContain(a.winner);
    expect(a.plies).toBeLessThanOrEqual(small.maxPlies);
  });

  it('refuses variants where the game might never end', () => {
    const endless = createRuleset({ ...CLASSIC, id: 'endless', geeseDirections: ['NW', 'NE', 'SW', 'SE'] });
    expect(() => createSolver(endless)).toThrow(/always ends/);
  });
});
