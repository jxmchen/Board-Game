import { describe, expect, it } from 'vitest';
import { CLASSIC, IllegalMoveError, createRuleset, type GameConfig } from '../../src/core';
import { mv, pos, targets } from '../helpers';

const rules = createRuleset();
const START_GEESE = ['b1', 'd1', 'f1', 'h1'];

describe('initial position', () => {
  const s = rules.initialState();

  it('has the fox on e8, geese on rank 1, geese to move', () => {
    expect(rules.geometry.name(s.fox)).toBe('e8');
    expect(s).toEqual(pos(rules, 'e8', START_GEESE, 'geese'));
    expect(rules.status(s)).toEqual({ kind: 'ongoing' });
  });

  it('gives the geese 7 opening moves', () => {
    expect(targets(rules, rules.legalMoves(s))).toEqual(['a2', 'c2', 'c2', 'e2', 'e2', 'g2', 'g2']);
  });

  it('bounds the classic game at 57 plies (4 geese × 7 rows × 2 + 1)', () => {
    expect(rules.maxPlies).toBe(57);
  });
});

describe('movement', () => {
  it('fox on the top row can only move down (2013 bug: it could leave the board)', () => {
    const s = pos(rules, 'e8', START_GEESE, 'fox');
    expect(targets(rules, rules.legalMoves(s))).toEqual(['d7', 'f7']);
  });

  it('fox in a corner has a single move', () => {
    const s = pos(rules, 'a8', START_GEESE, 'fox');
    expect(targets(rules, rules.legalMoves(s))).toEqual(['b7']);
  });

  it('fox moves in all four diagonal directions in open space', () => {
    const s = pos(rules, 'd5', START_GEESE, 'fox');
    expect(targets(rules, rules.legalMoves(s))).toEqual(['c4', 'c6', 'e4', 'e6']);
  });

  it('geese move only upward (toward rank 8)', () => {
    const s = pos(rules, 'a8', ['d5', 'b1', 'f1', 'h1'], 'geese');
    expect(targets(rules, rules.movesFrom(s, rules.geometry.parse('d5')))).toEqual(['c6', 'e6']);
  });

  it('a goose on the top row has no moves and none off the board', () => {
    const s = pos(rules, 'd5', ['c8', 'b1', 'f1', 'h1'], 'geese');
    expect(rules.movesFrom(s, rules.geometry.parse('c8'))).toEqual([]);
  });

  it('a goose on the edge has one move', () => {
    const s = pos(rules, 'd5', ['h1', 'b1', 'd1', 'f1'], 'geese');
    expect(targets(rules, rules.movesFrom(s, rules.geometry.parse('h1')))).toEqual(['g2']);
  });

  it('pieces cannot move onto occupied squares', () => {
    const s = pos(rules, 'd5', ['c4', 'e4', 'c6', 'a2'], 'fox');
    expect(targets(rules, rules.legalMoves(s))).toEqual(['e6']); // surrounded on three sides
  });

  it('movesFrom returns nothing for the side not to move or an empty square', () => {
    const s = rules.initialState();
    expect(rules.movesFrom(s, s.fox)).toEqual([]);
    expect(rules.movesFrom(s, rules.geometry.parse('d5'))).toEqual([]);
  });
});

describe('applyMove', () => {
  it('moves a goose, passes the turn and counts the ply', () => {
    const s = rules.initialState();
    const next = rules.applyMove(s, mv(rules, 'b1', 'a2'));
    expect(next).toEqual(pos(rules, 'e8', ['a2', 'd1', 'f1', 'h1'], 'fox', 1));
  });

  it('moves the fox', () => {
    const s = pos(rules, 'e8', START_GEESE, 'fox', 1);
    expect(rules.applyMove(s, mv(rules, 'e8', 'd7'))).toEqual(pos(rules, 'd7', START_GEESE, 'geese', 2));
  });

  it('never mutates the input state', () => {
    const s = rules.initialState();
    const copy = { ...s };
    rules.applyMove(s, mv(rules, 'b1', 'a2'));
    expect(s).toEqual(copy);
  });

  it.each([
    ['moving the other side’s piece', 'e8', 'd7'],
    ['moving from an empty square', 'c3', 'b4'],
    ['moving off the board', 'b1', 'a0'],
    ['jumping two squares', 'b1', 'd3'],
    ['moving straight up', 'd1', 'd2'],
    ['moving to the same square', 'b1', 'b1'],
  ])('rejects %s', (_label, from, to) => {
    const s = rules.initialState();
    const move = mv(rules, from, to);
    expect(rules.isLegal(s, move)).toBe(false);
    expect(() => rules.applyMove(s, move)).toThrow(IllegalMoveError);
  });

  it('rejects out-of-range, fractional and NaN squares', () => {
    const s = rules.initialState();
    for (const move of [
      { from: -1, to: 0 },
      { from: 28, to: 32 },
      { from: 28.5, to: 24 },
      { from: Number.NaN, to: 24 },
      { from: 28, to: Infinity },
    ]) {
      expect(rules.isLegal(s, move)).toBe(false);
    }
  });

  it('rejects any move once the game is over', () => {
    const s = pos(rules, 'b1', ['a6', 'c6', 'e6', 'g6'], 'geese');
    expect(rules.legalMoves(s)).toEqual([]);
    expect(() => rules.applyMove(s, mv(rules, 'a6', 'b7'))).toThrow(IllegalMoveError);
  });
});

describe('game status', () => {
  it('fox wins by reaching rank 1', () => {
    const s = pos(rules, 'c2', ['a6', 'c6', 'e6', 'g6'], 'fox');
    const next = rules.applyMove(s, mv(rules, 'c2', 'b1'));
    expect(rules.status(next)).toEqual({ kind: 'won', winner: 'fox', reason: 'fox-reached-goal' });
  });

  it('geese win the moment the fox is trapped, before the fox moves', () => {
    const s = pos(rules, 'a8', ['c6', 'b1', 'd1', 'f1'], 'geese');
    expect(rules.status(s)).toEqual({ kind: 'ongoing' });
    const next = rules.applyMove(s, mv(rules, 'c6', 'b7'));
    expect(rules.status(next)).toEqual({ kind: 'won', winner: 'geese', reason: 'fox-trapped' });
    expect(rules.legalMoves(next)).toEqual([]);
  });

  it('fox wins if the geese cannot move on their turn', () => {
    const s = pos(rules, 'd5', ['a8', 'c8', 'e8', 'g8'], 'geese');
    expect(rules.status(s)).toEqual({ kind: 'won', winner: 'fox', reason: 'geese-stuck' });
  });

  it('geese blocked only on the fox’s turn is not a loss (turn-based rule)', () => {
    const s = pos(rules, 'd5', ['a8', 'c8', 'e8', 'g8'], 'fox');
    expect(rules.status(s)).toEqual({ kind: 'ongoing' });
  });

  it('reaching the goal counts even if the fox would otherwise be trapped', () => {
    // Fox on b1 with a2 and c2 blocked has no moves, but it has already won.
    const s = pos(rules, 'b1', ['a2', 'c2', 'd1', 'f1'], 'fox');
    expect(rules.status(s)).toEqual({ kind: 'won', winner: 'fox', reason: 'fox-reached-goal' });
  });

  it('a goose can never move backward', () => {
    const s = pos(rules, 'a8', ['d5', 'b1', 'f1', 'h1'], 'geese');
    expect(rules.isLegal(s, mv(rules, 'd5', 'c4'))).toBe(false);
    expect(rules.isLegal(s, mv(rules, 'd5', 'e4'))).toBe(false);
  });
});

describe('helpers', () => {
  it('pieceAt identifies fox, geese and empty squares', () => {
    const s = rules.initialState();
    expect(rules.pieceAt(s, s.fox)).toBe('fox');
    expect(rules.pieceAt(s, rules.geometry.parse('b1'))).toBe('geese');
    expect(rules.pieceAt(s, rules.geometry.parse('d5'))).toBeNull();
    expect(rules.pieceAt(s, 40)).toBeNull();
  });

  it('describeMove uses readable notation', () => {
    const s = rules.initialState();
    expect(rules.describeMove(s, mv(rules, 'b1', 'a2'))).toBe('G b1–a2');
    const f = pos(rules, 'e8', START_GEESE, 'fox');
    expect(rules.describeMove(f, mv(rules, 'e8', 'd7'))).toBe('F e8–d7');
  });

  it('isValidState rejects impossible states', () => {
    const ok = rules.initialState();
    expect(rules.isValidState(ok)).toBe(true);
    expect(rules.isValidState({ ...ok, fox: 32 })).toBe(false);
    expect(rules.isValidState({ ...ok, fox: -1 })).toBe(false);
    expect(rules.isValidState({ ...ok, geese: ok.geese | (1 << ok.fox) })).toBe(false); // overlap (5 bits, too)
    expect(rules.isValidState({ ...ok, geese: 0b111 })).toBe(false); // 3 geese
    expect(rules.isValidState({ ...ok, geese: -1 })).toBe(false);
    expect(rules.isValidState({ ...ok, geese: 2 ** 33 })).toBe(false);
    expect(rules.isValidState({ ...ok, toMove: 'owl' as never })).toBe(false);
    expect(rules.isValidState({ ...ok, ply: -1 })).toBe(false);
    expect(rules.isValidState({ ...ok, ply: 0.5 })).toBe(false);
  });
});

describe('variants', () => {
  const small: GameConfig = {
    ...CLASSIC,
    id: 'small-6x6',
    rows: 6,
    cols: 6,
    foxStart: { row: 0, col: 2 },
    geeseStart: [
      { row: 5, col: 1 },
      { row: 5, col: 3 },
      { row: 5, col: 5 },
    ],
    foxGoalRow: 5,
  };

  it('supports a smaller board with three geese', () => {
    const r = createRuleset(small);
    expect(r.geometry.squareCount).toBe(18);
    expect(r.maxPlies).toBe(3 * 5 * 2 + 1);
    expect(r.legalMoves(r.initialState())).toHaveLength(5);
    expect(r.isValidState({ ...r.initialState(), geese: (1 << 20) | 0b11 })).toBe(false); // bit beyond the board
  });

  it('reports unbounded length when geese can move both up and down', () => {
    const r = createRuleset({ ...CLASSIC, id: 'free-geese', geeseDirections: ['NW', 'NE', 'SW', 'SE'] });
    expect(r.maxPlies).toBe(Infinity);
  });
});
