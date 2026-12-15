import type { GameState, Move, Ruleset, Side } from '../src/core';

/** Builds a state from square names, e.g. pos(rules, 'e8', ['b1','d1','f1','h1'], 'geese'). */
export function pos(rules: Ruleset, fox: string, geese: readonly string[], toMove: Side, ply = 0): GameState {
  const sq = (name: string): number => {
    const i = rules.geometry.parse(name);
    if (i < 0) throw new Error(`bad square ${name}`);
    return i;
  };
  let mask = 0;
  for (const g of geese) mask |= 1 << sq(g);
  return { fox: sq(fox), geese: mask >>> 0, toMove, ply };
}

/** Builds a move from square names, e.g. mv(rules, 'b1', 'a2'). */
export function mv(rules: Ruleset, from: string, to: string): Move {
  return { from: rules.geometry.parse(from), to: rules.geometry.parse(to) };
}

/** Sorted square names of the destinations in a move list. */
export function targets(rules: Ruleset, moves: readonly Move[]): string[] {
  return moves.map((m) => rules.geometry.name(m.to)).sort();
}
