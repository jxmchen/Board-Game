import type { Side } from '../core';
import type { Difficulty } from '../ai';

export type Opponent = 'ai' | 'human';

export interface GameSettings {
  /** Play against the AI, or two people on one device. */
  readonly opponent: Opponent;
  /** The side the (first) human plays when facing the AI. */
  readonly humanSide: Side;
  readonly difficulty: Difficulty;
}

export const DEFAULT_SETTINGS: GameSettings = Object.freeze({
  opponent: 'ai',
  humanSide: 'fox',
  difficulty: 'medium',
});
