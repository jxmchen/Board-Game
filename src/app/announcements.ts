/**
 * What a screen reader should say after each update. Pure: compares the
 * previous and next view and returns a sentence (or null for "nothing new").
 */
import type { ViewModel } from './controller';
import { describeStatus, sideName } from './messages';

/** Square index -> spoken name, e.g. 12 -> "d5". */
export type SquareNamer = (square: number) => string;

export function announcement(prev: ViewModel | null, next: ViewModel, name: SquareNamer): string | null {
  const parts: string[] = [];
  const ply = next.state.ply;

  if (prev === null) return null;

  // A new game has an empty move list; undoing to the start keeps the moves (for redo).
  const newGame =
    next.history.moves.length === 0 &&
    (prev.history.moves.length > 0 || prev.settings !== next.settings) &&
    !next.reviewing;
  if (newGame) {
    parts.push(
      next.settings.opponent === 'human'
        ? 'New game for two players.'
        : `New game. You play the ${next.settings.humanSide}.`,
    );
  } else if (next.reviewing && (!prev.reviewing || prev.state.ply !== ply)) {
    parts.push(describeStatus(next).detail);
  } else if (!next.reviewing && prev.reviewing) {
    parts.push('Back to the game.');
  } else if (ply === prev.state.ply + 1 && next.lastMove) {
    const mover = next.state.toMove === 'fox' ? 'geese' : 'fox'; // the side that just moved
    parts.push(`${sideName(mover)}: ${name(next.lastMove.from)} to ${name(next.lastMove.to)}.`);
  } else if (ply < prev.state.ply) {
    parts.push(`Took back to move ${ply}.`);
  } else if (ply > prev.state.ply) {
    parts.push(`Replayed to move ${ply}.`);
  }

  if (next.status.kind === 'won' && prev.status.kind !== 'won' && !next.reviewing) {
    const t = describeStatus(next);
    parts.push(`Game over. ${t.title} ${t.detail}`);
  }

  if (next.hint && next.hint !== prev.hint && next.hint.move) {
    parts.push(`Hint: ${name(next.hint.move.from)} to ${name(next.hint.move.to)}.`);
  }

  if (next.notice && next.notice !== prev.notice) parts.push(next.notice);

  return parts.length > 0 ? parts.join(' ') : null;
}
