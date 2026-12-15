/**
 * Property-based tests: fast-check generates thousands of random games and
 * checks invariants that must hold in every one of them.
 */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  CLASSIC,
  createHistory,
  createRuleset,
  currentState,
  fromSavedGame,
  hasBit,
  play,
  popcount,
  redo,
  stateFromKey,
  stateKey,
  toSavedGame,
  undo,
  type GameState,
  type Ruleset,
} from '../../src/core';

const RUNS = 2000;

const variants: [string, Ruleset][] = [
  ['classic', createRuleset()],
  [
    '6x6, 3 geese',
    createRuleset({
      ...CLASSIC,
      id: 'small',
      rows: 6,
      cols: 6,
      foxStart: { row: 0, col: 2 },
      geeseStart: [{ row: 5, col: 1 }, { row: 5, col: 3 }, { row: 5, col: 5 }],
      foxGoalRow: 5,
    }),
  ],
];

/** A random game: a list of choices, each picking one of the legal moves. */
const choices = fc.array(fc.nat(), { minLength: 0, maxLength: 80 });

function playOut(rules: Ruleset, picks: readonly number[]): GameState[] {
  const states = [rules.initialState()];
  for (const pick of picks) {
    const s = states[states.length - 1]!;
    const moves = rules.legalMoves(s);
    if (moves.length === 0) break;
    states.push(rules.applyMove(s, moves[pick % moves.length]!));
  }
  return states;
}

describe.each(variants)('properties (%s)', (_name, rules) => {
  const n = rules.geometry.squareCount;
  const geeseCount = rules.config.geeseStart.length;

  it('every random game stays valid: no overlaps, no lost pieces, nothing off the board', () => {
    fc.assert(
      fc.property(choices, (picks) => {
        for (const s of playOut(rules, picks)) {
          expect(rules.isValidState(s)).toBe(true);
          expect(popcount(s.geese)).toBe(geeseCount);
          expect(hasBit(s.geese, s.fox)).toBe(false);
          expect(s.fox).toBeLessThan(n);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('every game ends within maxPlies, with a winner', () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { minLength: 200, maxLength: 200 }), (picks) => {
        const states = playOut(rules, picks);
        const last = states[states.length - 1]!;
        expect(last.ply).toBeLessThanOrEqual(rules.maxPlies);
        expect(rules.status(last).kind).toBe('won');
      }),
      { numRuns: RUNS },
    );
  });

  it('legalMoves is exactly the set of moves isLegal accepts', () => {
    fc.assert(
      fc.property(choices, (picks) => {
        const states = playOut(rules, picks);
        const s = states[states.length - 1]!;
        const listed = new Set(rules.legalMoves(s).map((m) => m.from * 64 + m.to));
        for (let from = 0; from < n; from++) {
          for (let to = 0; to < n; to++) {
            expect(rules.isLegal(s, { from, to })).toBe(listed.has(from * 64 + to));
          }
        }
      }),
      { numRuns: 300 },
    );
  });

  it('status is ongoing exactly when the side to move has a legal move', () => {
    fc.assert(
      fc.property(choices, (picks) => {
        for (const s of playOut(rules, picks)) {
          const ongoing = rules.status(s).kind === 'ongoing';
          expect(ongoing).toBe(rules.legalMoves(s).length > 0);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('turns alternate and ply increases by one each move', () => {
    fc.assert(
      fc.property(choices, (picks) => {
        const states = playOut(rules, picks);
        for (let i = 1; i < states.length; i++) {
          expect(states[i]!.toMove).not.toBe(states[i - 1]!.toMove);
          expect(states[i]!.ply).toBe(i);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('position keys round-trip and differ for different positions', () => {
    fc.assert(
      fc.property(choices, (picks) => {
        const seen = new Map<number, string>();
        for (const s of playOut(rules, picks)) {
          const key = stateKey(s);
          const back = stateFromKey(key, s.ply);
          expect(back).toEqual(s);
          const id = `${s.fox}/${s.geese}/${s.toMove}`;
          const prev = seen.get(key);
          if (prev !== undefined) expect(prev).toBe(id);
          seen.set(key, id);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('history: undo then redo is the identity, and saved games round-trip', () => {
    fc.assert(
      fc.property(choices, fc.nat(100), (picks, back) => {
        let h = createHistory(rules);
        for (const pick of picks) {
          const moves = rules.legalMoves(currentState(h));
          if (moves.length === 0) break;
          h = play(rules, h, moves[pick % moves.length]!);
        }
        const steps = back % (h.moves.length + 1);
        const undone = undo(h, steps);
        expect(redo(undone, steps)).toEqual(h);
        const saved = JSON.parse(JSON.stringify(toSavedGame(rules, undone))) as unknown;
        expect(fromSavedGame(rules, saved)).toEqual(undone);
      }),
      { numRuns: 500 },
    );
  });

  it('fromSavedGame never throws on arbitrary JSON input', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        expect(() => fromSavedGame(rules, value)).not.toThrow();
      }),
      { numRuns: RUNS },
    );
  });

  it('fromSavedGame never throws on random move lists, and accepts only legal games', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: -2, max: 34 }), fc.integer({ min: -2, max: 34 })), { maxLength: 10 }),
        (moves) => {
          const data = { version: 1, configId: rules.config.id, moves, cursor: moves.length };
          const h = fromSavedGame(rules, data);
          if (h) {
            let s = rules.initialState();
            for (const [from, to] of moves) {
              expect(rules.isLegal(s, { from, to })).toBe(true);
              s = rules.applyMove(s, { from, to });
            }
          }
        },
      ),
      { numRuns: RUNS },
    );
  });
});
