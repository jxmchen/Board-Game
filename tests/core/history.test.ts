import { describe, expect, it } from 'vitest';
import {
  canRedo,
  canUndo,
  createHistory,
  createRuleset,
  currentState,
  fromSavedGame,
  goTo,
  lastMove,
  play,
  redo,
  toSavedGame,
  undo,
  IllegalMoveError,
} from '../../src/core';
import { mv } from '../helpers';

const rules = createRuleset();

function sampleGame() {
  let h = createHistory(rules);
  h = play(rules, h, mv(rules, 'b1', 'a2'));
  h = play(rules, h, mv(rules, 'e8', 'd7'));
  h = play(rules, h, mv(rules, 'd1', 'c2'));
  return h;
}

describe('history', () => {
  it('starts at the initial position with nothing to undo or redo', () => {
    const h = createHistory(rules);
    expect(currentState(h)).toEqual(rules.initialState());
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
    expect(lastMove(h)).toBeNull();
  });

  it('plays moves and tracks the last move', () => {
    const h = sampleGame();
    expect(h.moves).toHaveLength(3);
    expect(currentState(h).ply).toBe(3);
    expect(lastMove(h)).toEqual(mv(rules, 'd1', 'c2'));
  });

  it('undo and redo move the cursor and clamp at both ends', () => {
    const h = sampleGame();
    const back2 = undo(h, 2);
    expect(currentState(back2)).toEqual(h.states[1]);
    expect(canRedo(back2)).toBe(true);
    expect(redo(back2, 2)).toEqual(h);
    expect(undo(h, 99).cursor).toBe(0);
    expect(redo(h, 99).cursor).toBe(3);
    expect(undo(h, -5).cursor).toBe(3);
  });

  it('playing after undo discards the redo tail', () => {
    const h = undo(sampleGame(), 2); // back to fox to move after b1–a2
    const branched = play(rules, h, mv(rules, 'e8', 'f7'));
    expect(branched.moves).toHaveLength(2);
    expect(canRedo(branched)).toBe(false);
    expect(lastMove(branched)).toEqual(mv(rules, 'e8', 'f7'));
  });

  it('play rejects illegal moves without changing history', () => {
    const h = sampleGame();
    expect(() => play(rules, h, mv(rules, 'b1', 'b1'))).toThrow(IllegalMoveError);
    expect(h.moves).toHaveLength(3);
  });

  it('goTo clamps and handles non-finite input', () => {
    const h = sampleGame();
    expect(goTo(h, 1).cursor).toBe(1);
    expect(goTo(h, 10).cursor).toBe(3);
    expect(goTo(h, -3).cursor).toBe(0);
    expect(goTo(h, Number.NaN).cursor).toBe(0);
    expect(goTo(h, 1.9).cursor).toBe(1);
  });
});

describe('saved games', () => {
  it('round-trips through JSON', () => {
    const h = undo(sampleGame(), 1);
    const saved = JSON.parse(JSON.stringify(toSavedGame(rules, h))) as unknown;
    expect(fromSavedGame(rules, saved)).toEqual(h);
  });

  const valid = () => JSON.parse(JSON.stringify(toSavedGame(rules, sampleGame()))) as Record<string, unknown>;

  it.each<[string, unknown]>([
    ['null', null],
    ['a string', 'hello'],
    ['an array', []],
    ['wrong version', { ...valid(), version: 2 }],
    ['missing version', { ...valid(), version: undefined }],
    ['another variant', { ...valid(), configId: 'other' }],
    ['moves not an array', { ...valid(), moves: 'b1a2' }],
    ['a move with 3 numbers', { ...valid(), moves: [[28, 24, 1]] }],
    ['a move with strings', { ...valid(), moves: [['28', '24']] }],
    ['an object as a move', { ...valid(), moves: [{ from: 28, to: 24 }] }],
    ['an illegal move', { ...valid(), moves: [[0, 4]] }],
    ['a fox move on the geese turn', { ...valid(), moves: [[2, 6]] }],
    ['cursor too large', { ...valid(), cursor: 99 }],
    ['negative cursor', { ...valid(), cursor: -1 }],
    ['fractional cursor', { ...valid(), cursor: 1.5 }],
    ['string cursor', { ...valid(), cursor: '1' }],
    ['too many moves', { ...valid(), moves: Array.from({ length: 1000 }, () => [28, 24]) }],
  ])('rejects %s', (_label, data) => {
    expect(fromSavedGame(rules, data)).toBeNull();
  });

  it('ignores prototype-pollution keys and does not pollute Object.prototype', () => {
    const tampered = JSON.parse(
      '{"version":1,"configId":"classic-8x8","moves":[],"cursor":0,"__proto__":{"polluted":true}}',
    ) as unknown;
    const h = fromSavedGame(rules, tampered);
    expect(h?.cursor).toBe(0);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });
});
