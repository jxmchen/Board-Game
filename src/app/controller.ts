/**
 * The game controller: owns the game history and turn flow, decides what the
 * player may do right now, and asks the AI for moves and hints. It has no DOM
 * access, so all of its behavior is unit-tested.
 *
 * Every user action is checked against the current situation (whose turn,
 * whether the AI is thinking or a piece is animating, whether the game is over
 * or being reviewed), which rules out double moves, moves during animations,
 * and races between undo and a late AI answer.
 */
import {
  canRedo as historyCanRedo,
  createHistory,
  currentState,
  goTo,
  lastMove,
  play,
  type GameState,
  type GameStatus,
  type History,
  type Move,
  type Ruleset,
} from '../core';
import type { AiClient, Hint } from '../ai';
import { DEFAULT_SETTINGS, type GameSettings } from './settings';

export type Busy = 'none' | 'animating' | 'thinking';

export interface ViewModel {
  readonly state: GameState;
  readonly status: GameStatus;
  readonly settings: GameSettings;
  readonly history: History;
  /** Square of the selected piece, if any. */
  readonly selected: number | null;
  /** Legal destination squares of the selected piece. */
  readonly targets: readonly number[];
  readonly lastMove: Move | null;
  /** Whether the latest move should be animated (false after a drag-and-drop or a jump). */
  readonly animateLastMove: boolean;
  readonly busy: Busy;
  /** True when a human may act on the board right now. */
  readonly interactive: boolean;
  /** True when it is a human's turn in a live (not reviewed, not finished) game. */
  readonly humanToMove: boolean;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** Stepping through past moves; the board is read-only and the AI waits. */
  readonly reviewing: boolean;
  /** The latest hint for the current position, if one was requested. */
  readonly hint: Hint | null;
  readonly hintLoading: boolean;
  /** A short message for the player (e.g. the AI had a problem), or null. */
  readonly notice: string | null;
}

export interface ControllerDeps {
  readonly rules: Ruleset;
  readonly ai: Pick<AiClient, 'chooseMove' | 'hint'>;
  readonly onChange: (view: ViewModel) => void;
  /** Resolves when the board has finished animating the latest move. */
  readonly waitForAnimation?: () => Promise<void>;
  readonly settings?: GameSettings;
  /** Restores a saved game instead of starting a new one. */
  readonly history?: History;
}

export interface Controller {
  readonly view: ViewModel;
  /** A tap, click or Enter on a square: select a piece, move, or deselect. */
  pressSquare(square: number): void;
  /** Starts dragging the piece on `square`. Returns false if that piece can't be moved now. */
  beginDrag(square: number): boolean;
  /** Drops the dragged piece on `square`. Returns true if a move was made. */
  dropOn(square: number): boolean;
  deselect(): void;
  newGame(settings?: GameSettings): void;
  /** In a live game: take back the last move (and the AI's reply). In review: step back one move. */
  undo(): void;
  /** In a live game: replay undone moves. In review: step forward one move. */
  redo(): void;
  /** Asks the solver for the best move here and highlights it. */
  requestHint(): void;
  /** Shows the position after `ply` moves without playing on from it. */
  review(ply: number): void;
  /** Leaves review mode at the latest position. */
  backToGame(): void;
  /** Leaves review mode and continues playing from the reviewed position (later moves are discarded on the next move). */
  playFromHere(): void;
  dispose(): void;
}

const isAbort = (e: unknown): boolean => e instanceof Error && e.name === 'AbortError';

export const AI_PROBLEM = 'The AI had a problem, so it played a simple move instead.';
export const HINT_PROBLEM = 'A hint isn’t available right now.';

export function createController(deps: ControllerDeps): Controller {
  const { rules, ai, onChange } = deps;
  const waitForAnimation = deps.waitForAnimation ?? (() => Promise.resolve());

  let settings: GameSettings = deps.settings ?? DEFAULT_SETTINGS;
  let history: History = deps.history ?? createHistory(rules);
  let selected: number | null = null;
  let busy: Busy = 'none';
  let animateLast = false;
  let notice: string | null = null;
  let reviewing = false;
  let hint: Hint | null = null;
  let hintLoading = false;
  let aiAbort: AbortController | null = null;
  let hintAbort: AbortController | null = null;
  /** Bumped whenever the position changes or jumps, so stale async work is ignored. */
  let generation = 0;
  let disposed = false;

  const state = (): GameState => currentState(history);
  const isHumanTurn = (s: GameState): boolean => settings.opponent === 'human' || s.toMove === settings.humanSide;
  const isOver = (): boolean => rules.status(state()).kind === 'won';
  const interactive = (): boolean =>
    !disposed && !reviewing && busy === 'none' && !isOver() && isHumanTurn(state());

  /** Undo target: the latest earlier position where a human is to move. */
  const undoTarget = (): number => {
    for (let c = history.cursor - 1; c >= 0; c--) {
      if (isHumanTurn(history.states[c]!)) return c;
    }
    return -1;
  };
  /** Redo target: the next position where a human is to move, or the end of the game. */
  const redoTarget = (): number => {
    for (let c = history.cursor + 1; c <= history.moves.length; c++) {
      if (isHumanTurn(history.states[c]!) || c === history.moves.length) return c;
    }
    return -1;
  };

  const buildView = (): ViewModel => {
    const s = state();
    return {
      state: s,
      status: rules.status(s),
      settings,
      history,
      selected,
      targets: selected === null ? [] : rules.movesFrom(s, selected).map((m) => m.to),
      lastMove: lastMove(history),
      animateLastMove: animateLast,
      busy,
      interactive: interactive(),
      humanToMove: !reviewing && !isOver() && isHumanTurn(s),
      canUndo: !disposed && (reviewing ? history.cursor > 0 : undoTarget() >= 0),
      canRedo: !disposed && historyCanRedo(history),
      reviewing,
      hint,
      hintLoading,
      notice,
    };
  };

  let view = buildView();
  const emit = (): void => {
    view = buildView();
    if (!disposed) onChange(view);
  };

  const cancelAsync = (): void => {
    aiAbort?.abort();
    aiAbort = null;
    hintAbort?.abort();
    hintAbort = null;
    hintLoading = false;
  };

  /** Decides what happens next after the position changed. */
  const proceed = (): void => {
    if (disposed) return;
    selected = null;
    hint = null;
    const s = state();
    if (reviewing || isOver()) {
      emit();
      return;
    }
    if (!isHumanTurn(s)) {
      startAi();
      return;
    }
    // The fox is a single piece: pre-select it so its moves show right away.
    if (s.toMove === 'fox' && rules.movesFrom(s, s.fox).length > 0) selected = s.fox;
    emit();
  };

  const makeMove = (move: Move, animate: boolean): void => {
    generation++;
    cancelAsync();
    history = play(rules, history, move);
    selected = null;
    hint = null;
    animateLast = animate;
    notice = null;
    const gen = generation;
    if (!animate) {
      proceed();
      return;
    }
    busy = 'animating';
    emit();
    void waitForAnimation().then(() => {
      if (gen !== generation || disposed) return;
      busy = 'none';
      proceed();
    });
  };

  const startAi = (): void => {
    const gen = generation;
    const s = state();
    const abort = new AbortController();
    aiAbort = abort;
    busy = 'thinking';
    emit();
    const finish = (move: Move | null): void => {
      aiAbort = null;
      busy = 'none';
      const ok = move !== null && rules.isLegal(s, move);
      // Never leave the player stuck: if the AI fails, play the first legal move.
      const chosen = ok ? move : (rules.legalMoves(s)[0] ?? null);
      if (!chosen) {
        proceed();
        return;
      }
      makeMove(chosen, true);
      if (!ok) {
        notice = AI_PROBLEM;
        emit();
      }
    };
    ai.chooseMove(s, settings.difficulty, abort.signal).then(
      (move) => {
        if (gen !== generation || disposed || abort.signal.aborted) return;
        finish(move);
      },
      (e: unknown) => {
        if (isAbort(e) || gen !== generation || disposed) return;
        finish(null);
      },
    );
  };

  /** Jump to a history position (undo/redo/new game/review): cancel async work, no animation. */
  const jump = (next: History): void => {
    generation++;
    cancelAsync();
    history = next;
    busy = 'none';
    animateLast = false;
    notice = null;
    proceed();
  };

  const ownPiece = (square: number): boolean => rules.pieceAt(state(), square) === state().toMove;

  const controller: Controller = {
    get view() {
      return view;
    },

    pressSquare(square) {
      if (!interactive()) return;
      if (ownPiece(square)) {
        selected = selected === square ? null : square;
        emit();
        return;
      }
      if (selected !== null) {
        const move = { from: selected, to: square };
        if (rules.isLegal(state(), move)) {
          makeMove(move, true);
          return;
        }
      }
      if (selected !== null) {
        selected = null;
        emit();
      }
    },

    beginDrag(square) {
      if (!interactive() || !ownPiece(square)) return false;
      if (selected !== square) {
        selected = square;
        emit();
      }
      return true;
    },

    dropOn(square) {
      if (!interactive() || selected === null) return false;
      const move = { from: selected, to: square };
      if (!rules.isLegal(state(), move)) return false;
      makeMove(move, false);
      return true;
    },

    deselect() {
      if (selected === null) return;
      selected = null;
      emit();
    },

    newGame(next) {
      if (next) settings = next;
      reviewing = false;
      jump(createHistory(rules));
    },

    undo() {
      if (disposed) return;
      if (reviewing) {
        if (history.cursor > 0) jump(goTo(history, history.cursor - 1));
        return;
      }
      const target = settings.opponent === 'human' ? history.cursor - 1 : undoTarget();
      if (target < 0) return;
      jump(goTo(history, target));
    },

    redo() {
      if (disposed || !historyCanRedo(history)) return;
      if (reviewing) {
        jump(goTo(history, history.cursor + 1));
        return;
      }
      const target = settings.opponent === 'human' ? history.cursor + 1 : redoTarget();
      jump(goTo(history, target));
    },

    requestHint() {
      if (!interactive() || hintLoading) return;
      const gen = generation;
      const abort = new AbortController();
      hintAbort = abort;
      hintLoading = true;
      emit();
      ai.hint(state(), abort.signal).then(
        (h) => {
          if (gen !== generation || disposed || abort.signal.aborted) return;
          hintAbort = null;
          hintLoading = false;
          hint = h;
          // Select the suggested piece so the suggested square is one tap away.
          if (h.move && interactive()) selected = h.move.from;
          emit();
        },
        (e: unknown) => {
          if (isAbort(e) || gen !== generation || disposed) return;
          hintAbort = null;
          hintLoading = false;
          notice = HINT_PROBLEM;
          emit();
        },
      );
    },

    review(ply) {
      if (disposed) return;
      reviewing = true;
      jump(goTo(history, ply));
    },

    backToGame() {
      if (disposed || !reviewing) return;
      reviewing = false;
      jump(goTo(history, history.moves.length));
    },

    playFromHere() {
      if (disposed || !reviewing) return;
      reviewing = false;
      jump(history);
    },

    dispose() {
      disposed = true;
      generation++;
      cancelAsync();
    },
  };

  // Start (or resume): if the AI moves first, it starts thinking now.
  queueMicrotask(proceed);
  return controller;
}
