import { describe, expect, it } from 'vitest';
import { createHistory, createRuleset, currentState, play, type GameState, type History, type Move } from '../../src/core';
import { AI_PROBLEM, HINT_PROBLEM, createController, type ViewModel } from '../../src/app/controller';
import type { GameSettings } from '../../src/app/settings';
import type { Difficulty, Hint } from '../../src/ai';
import { mv } from '../helpers';

const rules = createRuleset();
const flush = () => new Promise<void>((r) => setTimeout(r, 0));

interface Call {
  state: GameState;
  difficulty: Difficulty;
  signal: AbortSignal | undefined;
  resolve(m: Move | null): void;
  reject(e: Error): void;
}

/** An AI whose answers the test controls. */
interface HintCall {
  state: GameState;
  signal: AbortSignal | undefined;
  resolve(h: Hint): void;
  reject(e: Error): void;
}

function fakeAi() {
  const calls: Call[] = [];
  const hints: HintCall[] = [];
  return {
    calls,
    hints,
    hint(state: GameState, signal?: AbortSignal) {
      return new Promise<Hint>((resolve, reject) => {
        hints.push({ state, signal, resolve, reject });
        signal?.addEventListener('abort', () => { reject(new DOMException('cancelled', 'AbortError')); });
      });
    },
    chooseMove(state: GameState, difficulty: Difficulty, signal?: AbortSignal) {
      return new Promise<Move | null>((resolve, reject) => {
        calls.push({ state, difficulty, signal, resolve, reject });
        signal?.addEventListener('abort', () => { reject(new DOMException('cancelled', 'AbortError')); });
      });
    },
    /** Answers the latest request with its first legal move. */
    answer() {
      const c = calls[calls.length - 1]!;
      c.resolve(rules.legalMoves(c.state)[0]!);
    },
  };
}

function setup(settings: Partial<GameSettings> = {}, extra: { history?: History; wait?: () => Promise<void> } = {}) {
  const ai = fakeAi();
  const views: ViewModel[] = [];
  const c = createController({
    rules,
    ai,
    settings: { opponent: 'ai', humanSide: 'fox', difficulty: 'easy', ...settings },
    onChange: (v) => views.push(v),
    ...(extra.history ? { history: extra.history } : {}),
    ...(extra.wait ? { waitForAnimation: extra.wait } : {}),
  });
  return { c, ai, views };
}

const sq = (name: string) => rules.geometry.parse(name);

describe('playing the fox against the AI', () => {
  it('the AI (geese) moves first; then the fox is pre-selected and the player can move', async () => {
    const { c, ai } = setup();
    await flush();
    expect(c.view.busy).toBe('thinking');
    expect(c.view.interactive).toBe(false);
    expect(ai.calls).toHaveLength(1);
    expect(ai.calls[0]!.difficulty).toBe('easy');
    ai.answer();
    await flush();
    expect(c.view.state.toMove).toBe('fox');
    expect(c.view.interactive).toBe(true);
    expect(c.view.selected).toBe(c.view.state.fox);
    expect(c.view.targets.map((t) => rules.geometry.name(t)).sort()).toEqual(['d7', 'f7']);
    expect(c.view.lastMove).not.toBeNull();
  });

  it('ignores clicks while the AI is thinking', async () => {
    const { c } = setup();
    await flush();
    const before = c.view;
    c.pressSquare(sq('b1'));
    c.pressSquare(sq('e8'));
    expect(c.view.state).toEqual(before.state);
    expect(c.view.selected).toBeNull();
  });

  it('moves the fox to a highlighted square, then the AI replies', async () => {
    const { c, ai } = setup();
    await flush();
    ai.answer();
    await flush();
    c.pressSquare(sq('d7'));
    await flush();
    expect(rules.geometry.name(c.view.state.fox)).toBe('d7');
    expect(c.view.animateLastMove).toBe(true);
    expect(c.view.busy).toBe('thinking');
    expect(ai.calls).toHaveLength(2);
  });

  it('clicking an empty, non-highlighted square deselects without using the turn', async () => {
    const { c, ai } = setup();
    await flush();
    ai.answer();
    await flush();
    const ply = c.view.state.ply;
    c.pressSquare(sq('d5'));
    expect(c.view.selected).toBeNull();
    expect(c.view.state.ply).toBe(ply);
    expect(c.view.interactive).toBe(true);
  });

  it('clicking the selected piece again deselects it; clicking it once more selects it', async () => {
    const { c, ai } = setup();
    await flush();
    ai.answer();
    await flush();
    const fox = c.view.state.fox;
    c.pressSquare(fox);
    expect(c.view.selected).toBeNull();
    c.pressSquare(fox);
    expect(c.view.selected).toBe(fox);
  });

  it('cannot select the other side’s pieces', async () => {
    const { c, ai } = setup();
    await flush();
    ai.answer();
    await flush();
    c.pressSquare(sq('d1'));
    expect(c.view.selected).toBeNull();
    expect(c.beginDrag(sq('d1'))).toBe(false);
  });
});

describe('drag and drop', () => {
  it('drops on a legal square without animation; illegal drops keep the selection', async () => {
    const { c, ai } = setup({ humanSide: 'geese' });
    await flush();
    expect(c.view.interactive).toBe(true);
    expect(c.beginDrag(sq('b1'))).toBe(true);
    expect(c.view.selected).toBe(sq('b1'));
    expect(c.dropOn(sq('d5'))).toBe(false);
    expect(c.view.selected).toBe(sq('b1'));
    expect(c.dropOn(sq('a2'))).toBe(true);
    expect(c.view.animateLastMove).toBe(false);
    expect(c.view.busy).toBe('thinking');
    expect(ai.calls).toHaveLength(1);
  });

  it('refuses to start a drag when it is not the player’s turn', async () => {
    const { c } = setup();
    await flush();
    expect(c.beginDrag(sq('e8'))).toBe(false);
    expect(c.dropOn(sq('d7'))).toBe(false);
  });
});

describe('animation', () => {
  it('blocks input until the move animation finishes', async () => {
    let finish!: () => void;
    const { c, ai } = setup({ humanSide: 'geese' }, { wait: () => new Promise<void>((r) => { finish = r; }) });
    await flush();
    c.pressSquare(sq('b1'));
    c.pressSquare(sq('a2'));
    expect(c.view.busy).toBe('animating');
    expect(c.view.interactive).toBe(false);
    expect(ai.calls).toHaveLength(0);
    finish();
    await flush();
    expect(c.view.busy).toBe('thinking');
    expect(ai.calls).toHaveLength(1);
  });
});

describe('undo and redo against the AI', () => {
  it('undo while the AI is thinking cancels it, and its late answer is ignored', async () => {
    const { c, ai } = setup({ humanSide: 'geese' });
    await flush();
    c.pressSquare(sq('b1'));
    c.pressSquare(sq('a2'));
    await flush();
    expect(c.view.busy).toBe('thinking');
    const pending = ai.calls[0]!;
    c.undo();
    expect(pending.signal?.aborted).toBe(true);
    expect(c.view.state).toEqual(rules.initialState());
    expect(c.view.interactive).toBe(true);
    pending.resolve(rules.legalMoves(pending.state)[0]!); // too late
    await flush();
    expect(c.view.state).toEqual(rules.initialState());
  });

  it('one undo takes back both the AI’s reply and the player’s move', async () => {
    const { c, ai } = setup({ humanSide: 'geese' });
    await flush();
    c.pressSquare(sq('b1'));
    c.pressSquare(sq('a2'));
    await flush();
    ai.answer();
    await flush();
    expect(c.view.state.ply).toBe(2);
    expect(c.view.canUndo).toBe(true);
    c.undo();
    expect(c.view.state.ply).toBe(0);
    expect(c.view.canUndo).toBe(false);
    expect(c.view.canRedo).toBe(true);
    c.redo();
    expect(c.view.state.ply).toBe(2);
    expect(c.view.interactive).toBe(true);
  });

  it('cannot undo the AI’s opening move when there is no earlier player turn', async () => {
    const { c, ai } = setup({ humanSide: 'fox' });
    await flush();
    ai.answer();
    await flush();
    expect(c.view.canUndo).toBe(false);
    c.undo();
    expect(c.view.state.ply).toBe(1);
  });

  it('playing after an undo discards the redo moves', async () => {
    const { c, ai } = setup({ humanSide: 'geese' });
    await flush();
    c.pressSquare(sq('b1'));
    c.pressSquare(sq('a2'));
    await flush();
    ai.answer();
    await flush();
    c.undo();
    c.pressSquare(sq('h1'));
    c.pressSquare(sq('g2'));
    await flush();
    expect(c.view.canRedo).toBe(false);
  });
});

describe('two players on one device', () => {
  it('lets both sides move, never calls the AI, and undoes one move at a time', async () => {
    const { c, ai } = setup({ opponent: 'human' });
    await flush();
    expect(c.view.interactive).toBe(true);
    c.pressSquare(sq('b1'));
    c.pressSquare(sq('a2'));
    await flush();
    expect(c.view.state.toMove).toBe('fox');
    expect(c.view.interactive).toBe(true);
    c.pressSquare(sq('d7'));
    await flush();
    expect(c.view.state.ply).toBe(2);
    c.undo();
    expect(c.view.state.ply).toBe(1);
    expect(ai.calls).toHaveLength(0);
  });
});

describe('game over', () => {
  function nearlyWonForFox(): History {
    // Fox runs down the board while the geese shuffle on the far side.
    let h = createHistory(rules);
    const script: [string, string][] = [
      ['h1', 'g2'], ['e8', 'd7'], ['g2', 'h3'], ['d7', 'c6'], ['f1', 'g2'], ['c6', 'b5'],
      ['g2', 'f3'], ['b5', 'a4'], ['b1', 'c2'], ['a4', 'b3'], ['c2', 'd3'], ['b3', 'a2'],
    ];
    for (const [from, to] of script) h = play(rules, h, mv(rules, from, to));
    return h;
  }

  it('reports the winner and blocks further moves', async () => {
    const history = nearlyWonForFox();
    expect(currentState(history).toMove).toBe('geese');
    const { c } = setup({ opponent: 'human' }, { history });
    await flush();
    c.pressSquare(sq('h3'));
    c.pressSquare(sq('g4'));
    await flush();
    // The fox is pre-selected on its turn, so one tap on the destination moves it.
    expect(c.view.selected).toBe(sq('a2'));
    c.pressSquare(sq('b1'));
    await flush();
    expect(c.view.status).toEqual({ kind: 'won', winner: 'fox', reason: 'fox-reached-goal' });
    expect(c.view.interactive).toBe(false);
    expect(c.view.humanToMove).toBe(false);
    const ply = c.view.state.ply;
    c.pressSquare(sq('g4'));
    expect(c.view.state.ply).toBe(ply);
    expect(c.view.canUndo).toBe(true);
  });
});

describe('robustness', () => {
  it('plays a fallback move if the AI returns an illegal move', async () => {
    const { c, ai } = setup();
    await flush();
    ai.calls[0]!.resolve({ from: 0, to: 31 });
    await flush();
    expect(c.view.state.ply).toBe(1);
    expect(c.view.notice).toBe(AI_PROBLEM);
  });

  it('plays a fallback move if the AI fails', async () => {
    const { c, ai } = setup();
    await flush();
    ai.calls[0]!.reject(new Error('worker crashed'));
    await flush();
    expect(c.view.state.ply).toBe(1);
    expect(c.view.notice).toBe(AI_PROBLEM);
  });

  it('a new game cancels the AI and applies new settings', async () => {
    const { c, ai } = setup({ humanSide: 'fox' });
    await flush();
    const pending = ai.calls[0]!;
    c.newGame({ opponent: 'ai', humanSide: 'geese', difficulty: 'hard' });
    expect(pending.signal?.aborted).toBe(true);
    expect(c.view.settings.humanSide).toBe('geese');
    expect(c.view.interactive).toBe(true);
    expect(c.view.state).toEqual(rules.initialState());
  });

  it('resuming a saved game where the AI is to move starts the AI', async () => {
    const history = play(rules, createHistory(rules), mv(rules, 'b1', 'a2'));
    const { c, ai } = setup({ humanSide: 'geese' }, { history });
    await flush();
    expect(c.view.busy).toBe('thinking');
    expect(ai.calls[0]!.state).toEqual(currentState(history));
  });

  it('after dispose, nothing changes and no more updates are sent', async () => {
    const { c, ai, views } = setup();
    await flush();
    const n = views.length;
    c.dispose();
    expect(ai.calls[0]!.signal?.aborted).toBe(true);
    c.newGame();
    c.undo();
    await flush();
    expect(views).toHaveLength(n);
  });
});

describe('hints', () => {
  it('asks the solver, selects the suggested piece and exposes the analysis', async () => {
    const { c, ai } = setup({ humanSide: 'geese' });
    await flush();
    c.requestHint();
    expect(c.view.hintLoading).toBe(true);
    c.requestHint(); // a second request while loading is ignored
    expect(ai.hints).toHaveLength(1);
    const move = mv(rules, 'h1', 'g2');
    ai.hints[0]!.resolve({ move, analysis: { winner: 'geese', plies: 43 } });
    await flush();
    expect(c.view.hintLoading).toBe(false);
    expect(c.view.hint?.analysis).toEqual({ winner: 'geese', plies: 43 });
    expect(c.view.selected).toBe(move.from);
    expect(c.view.targets).toContain(move.to);
  });

  it('clears the hint after a move, and cancels a pending hint when the position changes', async () => {
    const { c, ai } = setup({ humanSide: 'geese' });
    await flush();
    c.requestHint();
    ai.hints[0]!.resolve({ move: mv(rules, 'h1', 'g2'), analysis: { winner: 'geese', plies: 43 } });
    await flush();
    c.pressSquare(sq('g2'));
    await flush();
    expect(c.view.hint).toBeNull();
    ai.answer();
    await flush();
    c.requestHint();
    const pending = ai.hints[1]!;
    c.undo();
    expect(pending.signal?.aborted).toBe(true);
    expect(c.view.hintLoading).toBe(false);
  });

  it('shows a notice if the hint fails', async () => {
    const { c, ai } = setup({ humanSide: 'geese' });
    await flush();
    c.requestHint();
    ai.hints[0]!.reject(new Error('solver failed'));
    await flush();
    expect(c.view.notice).toBe(HINT_PROBLEM);
    expect(c.view.hintLoading).toBe(false);
  });

  it('is not available while the AI is thinking', async () => {
    const { c, ai } = setup({ humanSide: 'fox' });
    await flush();
    c.requestHint();
    expect(ai.hints).toHaveLength(0);
  });
});

describe('reviewing a game', () => {
  async function playedGame() {
    const env = setup({ humanSide: 'geese' });
    await flush();
    env.c.pressSquare(sq('b1'));
    env.c.pressSquare(sq('a2'));
    await flush();
    env.ai.answer();
    await flush();
    env.c.pressSquare(sq('d1'));
    env.c.pressSquare(sq('c2'));
    await flush();
    env.ai.answer();
    await flush();
    return env; // 4 plies played, geese to move
  }

  it('shows past positions read-only, without the AI moving', async () => {
    const { c, ai } = await playedGame();
    const calls = ai.calls.length;
    c.review(1); // fox (the AI) to move here
    await flush();
    expect(c.view.reviewing).toBe(true);
    expect(c.view.state.ply).toBe(1);
    expect(c.view.interactive).toBe(false);
    expect(ai.calls).toHaveLength(calls);
    c.pressSquare(sq('d1'));
    expect(c.view.state.ply).toBe(1);
  });

  it('steps one move at a time with undo/redo while reviewing', async () => {
    const { c } = await playedGame();
    c.review(0);
    expect(c.view.canUndo).toBe(false);
    c.redo();
    c.redo();
    expect(c.view.state.ply).toBe(2);
    expect(c.view.reviewing).toBe(true);
    c.undo();
    expect(c.view.state.ply).toBe(1);
  });

  it('back to game returns to the latest position and resumes play', async () => {
    const { c } = await playedGame();
    c.review(1);
    c.backToGame();
    expect(c.view.reviewing).toBe(false);
    expect(c.view.state.ply).toBe(4);
    expect(c.view.interactive).toBe(true);
  });

  it('play from here continues from the reviewed position (AI moves if it is its turn)', async () => {
    const { c, ai } = await playedGame();
    c.review(1);
    const calls = ai.calls.length;
    c.playFromHere();
    await flush();
    expect(c.view.reviewing).toBe(false);
    expect(c.view.busy).toBe('thinking');
    expect(ai.calls).toHaveLength(calls + 1);
    ai.answer();
    await flush();
    expect(c.view.state.ply).toBe(2);
    expect(c.view.canRedo).toBe(false); // the old continuation was discarded
  });

  it('a new game ends review mode', async () => {
    const { c } = await playedGame();
    c.review(2);
    c.newGame();
    expect(c.view.reviewing).toBe(false);
  });

  it('backToGame and playFromHere do nothing outside review', async () => {
    const { c } = await playedGame();
    const before = c.view;
    c.backToGame();
    c.playFromHere();
    expect(c.view).toBe(before);
  });
});
