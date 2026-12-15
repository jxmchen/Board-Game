/** Player-facing text for the current situation. Pure, so it is unit-tested. */
import type { Side, WinReason } from '../core';
import type { Hint } from '../ai';
import type { ViewModel } from './controller';

export interface StatusText {
  readonly title: string;
  readonly detail: string;
  /** Whose turn it is, or null once the game is over. */
  readonly turn: Side | null;
}

const REASONS: Readonly<Record<WinReason, string>> = {
  'fox-reached-goal': 'The fox reached the far side.',
  'fox-trapped': 'The fox is trapped.',
  'geese-stuck': 'The geese can’t move.',
};

export const sideName = (side: Side): string => (side === 'fox' ? 'Fox' : 'Geese');

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`;

export function describeStatus(view: ViewModel): StatusText {
  const { status, state, settings } = view;
  if (view.reviewing) {
    const total = view.history.moves.length;
    return {
      title: 'Reviewing the game',
      detail: state.ply === 0 ? `Start position (${plural(total, 'move')} played).` : `After move ${state.ply} of ${total}.`,
      turn: status.kind === 'won' ? null : state.toMove,
    };
  }
  if (status.kind === 'won') {
    const reason = REASONS[status.reason];
    if (settings.opponent === 'human') {
      return { title: status.winner === 'fox' ? 'The fox wins!' : 'The geese win!', detail: reason, turn: null };
    }
    const won = status.winner === settings.humanSide;
    return { title: won ? 'You win!' : 'You lose', detail: reason, turn: null };
  }

  const how =
    state.toMove === 'fox'
      ? 'Tap a highlighted square, or drag the fox.'
      : 'Tap a goose, then a highlighted square — or drag it.';

  if (settings.opponent === 'human') {
    return { title: `${sideName(state.toMove)} to move`, detail: how, turn: state.toMove };
  }
  if (state.toMove !== settings.humanSide) {
    return { title: 'AI’s move', detail: `The AI is playing the ${state.toMove}.`, turn: state.toMove };
  }
  return { title: 'Your move', detail: how, turn: state.toMove };
}

/** An honest note for match-ups that cannot be won. */
export function matchupNote(humanSide: Side, difficulty: string, opponent: string): string | null {
  if (opponent !== 'ai' || humanSide !== 'fox') return null;
  if (difficulty === 'perfect' || difficulty === 'hard') {
    return 'With perfect play the geese always win, so this AI can’t be beaten as the fox. See how long you can last!';
  }
  return null;
}

/** Explains a solver hint in plain words. */
export function hintText(hint: Hint, toMove: Side): string {
  const { winner, plies } = hint.analysis;
  const moves = plural(plies, 'more move');
  const side = toMove === 'fox' ? 'The fox' : 'The geese';
  return winner === toMove
    ? `${side} can force a win in ${moves}. The highlighted move keeps the win.`
    : `Against perfect play, ${side.toLowerCase()} lose${toMove === 'fox' ? 's' : ''} in ${moves}. The highlighted move holds out longest.`;
}
