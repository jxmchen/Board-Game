import { describe, expect, it } from 'vitest';
import { createHistory, createRuleset, currentState, play, type History } from '../../src/core';
import { announcement } from '../../src/app/announcements';
import { hintText } from '../../src/app/messages';
import type { ViewModel } from '../../src/app/controller';
import { DEFAULT_SETTINGS, type GameSettings } from '../../src/app/settings';
import { mv } from '../helpers';

const rules = createRuleset();
const name = (sq: number) => rules.geometry.name(sq);

function view(history: History, extra: Partial<ViewModel> = {}, settings: GameSettings = DEFAULT_SETTINGS): ViewModel {
  const state = currentState(history);
  return {
    state,
    status: rules.status(state),
    settings,
    history,
    selected: null,
    targets: [],
    lastMove: history.cursor > 0 ? history.moves[history.cursor - 1]! : null,
    animateLastMove: true,
    busy: 'none',
    interactive: true,
    humanToMove: true,
    canUndo: false,
    canRedo: false,
    reviewing: false,
    hint: null,
    hintLoading: false,
    notice: null,
    ...extra,
  };
}

const h0 = createHistory(rules);
const h1 = play(rules, h0, mv(rules, 'b1', 'a2'));
const h2 = play(rules, h1, mv(rules, 'e8', 'd7'));

describe('announcement', () => {
  it('says nothing on the first render', () => {
    expect(announcement(null, view(h0), name)).toBeNull();
  });

  it('reads out each move', () => {
    expect(announcement(view(h0), view(h1), name)).toBe('Geese: b1 to a2.');
    expect(announcement(view(h1), view(h2), name)).toBe('Fox: e8 to d7.');
  });

  it('says nothing when only the selection changes', () => {
    expect(announcement(view(h1), view(h1, { selected: 3 }), name)).toBeNull();
  });

  it('announces undo and redo', () => {
    expect(announcement(view(h2), view({ ...h2, cursor: 0 }), name)).toBe('Took back to move 0.');
    expect(announcement(view({ ...h2, cursor: 0 }), view(h2), name)).toBe('Replayed to move 2.');
  });

  it('announces a new game with the player’s side', () => {
    const geese = { ...DEFAULT_SETTINGS, humanSide: 'geese' as const };
    expect(announcement(view(h2), view(h0, {}, geese), name)).toBe('New game. You play the geese.');
    const two = { ...DEFAULT_SETTINGS, opponent: 'human' as const };
    expect(announcement(view(h0), view(h0, {}, two), name)).toBe('New game for two players.');
  });

  it('announces entering, stepping through and leaving review', () => {
    expect(announcement(view(h2), view({ ...h2, cursor: 1 }, { reviewing: true }), name)).toBe('After move 1 of 2.');
    expect(announcement(view({ ...h2, cursor: 1 }, { reviewing: true }), view({ ...h2, cursor: 0 }, { reviewing: true }), name)).toBe(
      'Start position (2 moves played).',
    );
    expect(announcement(view({ ...h2, cursor: 1 }, { reviewing: true }), view(h2), name)).toBe('Back to the game.');
  });

  it('announces the end of the game once', () => {
    let h = createHistory(rules);
    const script: [string, string][] = [
      ['h1', 'g2'], ['e8', 'd7'], ['g2', 'h3'], ['d7', 'c6'], ['f1', 'g2'], ['c6', 'b5'],
      ['g2', 'f3'], ['b5', 'a4'], ['b1', 'c2'], ['a4', 'b3'], ['c2', 'd3'], ['b3', 'a2'], ['h3', 'g4'],
    ];
    for (const [f, t] of script) h = play(rules, h, mv(rules, f, t));
    const won = play(rules, h, mv(rules, 'a2', 'b1'));
    const text = announcement(view(h), view(won), name);
    expect(text).toBe('Fox: a2 to b1. Game over. You win! The fox reached the far side.');
  });

  it('reads out hints and notices', () => {
    const hint = { move: mv(rules, 'h1', 'g2'), analysis: { winner: 'geese' as const, plies: 43 } };
    expect(announcement(view(h0), view(h0, { hint }), name)).toBe('Hint: h1 to g2.');
    expect(announcement(view(h0), view(h0, { notice: 'Careful!' }), name)).toBe('Careful!');
  });
});

describe('hintText', () => {
  it('explains a winning position', () => {
    expect(hintText({ move: null, analysis: { winner: 'geese', plies: 43 } }, 'geese')).toBe(
      'The geese can force a win in 43 more moves. The highlighted move keeps the win.',
    );
  });

  it('explains a losing position, with correct singular', () => {
    expect(hintText({ move: null, analysis: { winner: 'fox', plies: 1 } }, 'geese')).toBe(
      'Against perfect play, the geese lose in 1 more move. The highlighted move holds out longest.',
    );
    expect(hintText({ move: null, analysis: { winner: 'geese', plies: 42 } }, 'fox')).toMatch(/^Against perfect play, the fox loses in 42/);
  });
});
