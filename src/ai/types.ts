import type { GameState, Move, Side } from '../core';

export type Difficulty = 'easy' | 'medium' | 'hard' | 'perfect';

export const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard', 'perfect'];

export const isDifficulty = (v: unknown): v is Difficulty =>
  typeof v === 'string' && (DIFFICULTIES as readonly string[]).includes(v);

/** Returns a float in [0, 1). Injected so games can be reproduced in tests. */
export type Random = () => number;

export interface ChooseOptions {
  /** Soft time limit for engines that search (ms). */
  readonly timeBudgetMs?: number;
}

/** Every AI level implements this. Engines are synchronous; the worker makes them async. */
export interface Engine {
  readonly id: Difficulty;
  /** A legal move for the side to move, or null if the game is over. */
  chooseMove(state: GameState, options?: ChooseOptions): Move | null;
}

/** Exact game-theoretic result of a position (from the solver). */
export interface Analysis {
  /** Who wins with perfect play from here. */
  readonly winner: Side;
  /** How many more moves (plies) the game lasts with perfect play. */
  readonly plies: number;
}
