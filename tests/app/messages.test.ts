import { describe, expect, it } from 'vitest';
import { createRuleset, type GameStatus } from '../../src/core';
import { describeStatus, matchupNote } from '../../src/app/messages';
import type { ViewModel } from '../../src/app/controller';
import type { GameSettings } from '../../src/app/settings';

const rules = createRuleset();

function view(settings: Partial<GameSettings>, toMove: 'fox' | 'geese', status: GameStatus = { kind: 'ongoing' }): ViewModel {
  const state = { ...rules.initialState(), toMove };
  return {
    state,
    status,
    settings: { opponent: 'ai', humanSide: 'fox', difficulty: 'medium', ...settings },
    history: { states: [state], moves: [], cursor: 0 },
    selected: null,
    targets: [],
    lastMove: null,
    animateLastMove: false,
    busy: 'none',
    interactive: true,
    humanToMove: true,
    canUndo: false,
    canRedo: false,
    reviewing: false,
    hint: null,
    hintLoading: false,
    notice: null,
  };
}

describe('describeStatus', () => {
  it('tells the player when it is their move, with how-to text for their side', () => {
    expect(describeStatus(view({ humanSide: 'fox' }, 'fox'))).toMatchObject({ title: 'Your move', turn: 'fox' });
    expect(describeStatus(view({ humanSide: 'geese' }, 'geese')).detail).toMatch(/Tap a goose/);
  });

  it('shows the AI’s turn', () => {
    expect(describeStatus(view({ humanSide: 'fox' }, 'geese'))).toMatchObject({
      title: 'AI’s move',
      detail: 'The AI is playing the geese.',
    });
  });

  it('names the side to move in two-player games', () => {
    expect(describeStatus(view({ opponent: 'human' }, 'geese')).title).toBe('Geese to move');
  });

  it.each([
    ['fox', 'fox-reached-goal', 'You win!', 'The fox reached the far side.'],
    ['fox', 'fox-trapped', 'You lose', 'The fox is trapped.'],
    ['geese', 'fox-trapped', 'You win!', 'The fox is trapped.'],
    ['geese', 'geese-stuck', 'You lose', 'The geese can’t move.'],
  ] as const)('as the %s, a %s result reads "%s"', (side, reason, title, detail) => {
    const winner = reason === 'fox-trapped' ? 'geese' : 'fox';
    const t = describeStatus(view({ humanSide: side }, 'fox', { kind: 'won', winner, reason }));
    expect(t).toEqual({ title, detail, turn: null });
  });

  it('announces the winner by name in two-player games', () => {
    const t = describeStatus(view({ opponent: 'human' }, 'fox', { kind: 'won', winner: 'geese', reason: 'fox-trapped' }));
    expect(t.title).toBe('The geese win!');
  });
});

describe('matchupNote', () => {
  it('warns that Hard and Perfect geese cannot be beaten as the fox', () => {
    expect(matchupNote('fox', 'perfect', 'ai')).toMatch(/can’t be beaten/);
    expect(matchupNote('fox', 'hard', 'ai')).toMatch(/can’t be beaten/);
  });

  it('says nothing otherwise', () => {
    expect(matchupNote('fox', 'medium', 'ai')).toBeNull();
    expect(matchupNote('geese', 'perfect', 'ai')).toBeNull();
    expect(matchupNote('fox', 'perfect', 'human')).toBeNull();
  });
});
