import type { GameState, Ruleset, Side } from '../../src/core';
import type { Engine, Random } from '../../src/ai/types';

/** Reachable positions from seeded random games (all ongoing). */
export function samplePositions(rules: Ruleset, random: Random, games: number): GameState[] {
  const out: GameState[] = [];
  for (let g = 0; g < games; g++) {
    let s = rules.initialState();
    while (rules.status(s).kind === 'ongoing') {
      out.push(s);
      const moves = rules.legalMoves(s);
      s = rules.applyMove(s, moves[Math.floor(random() * moves.length)]!);
    }
  }
  return out;
}

export interface GameResult {
  readonly winner: Side;
  readonly plies: number;
}

/** Plays a full game between two engines from `start` (default: the initial position). */
export function playGame(rules: Ruleset, fox: Engine, geese: Engine, start?: GameState): GameResult {
  let s = start ?? rules.initialState();
  const startPly = s.ply;
  for (;;) {
    const status = rules.status(s);
    if (status.kind === 'won') return { winner: status.winner, plies: s.ply - startPly };
    const move = (s.toMove === 'fox' ? fox : geese).chooseMove(s);
    if (!move) throw new Error('engine returned no move in an ongoing game');
    s = rules.applyMove(s, move);
  }
}
