/**
 * Side panel: a first-visit tip, whose turn it is, game status, hints,
 * undo/redo, review controls, the move list, and new-game setup.
 * Built once; render() updates only what changed.
 *
 * Screen-reader announcements come from the separate announcer (one voice),
 * so nothing here is a live region.
 */
import type { Ruleset, Side } from '../core';
import { DIFFICULTIES, isDifficulty, type Difficulty } from '../ai';
import type { ViewModel } from '../app/controller';
import { describeStatus, hintText, matchupNote, sideName } from '../app/messages';
import type { GameSettings } from '../app/settings';
import { el, setAttr, setText } from './dom';
import { foxSvg, gooseSvg } from './pieces';

export interface PanelActions {
  onNewGame(settings: GameSettings): void;
  onUndo(): void;
  onRedo(): void;
  onHint(): void;
  onReview(ply: number): void;
  onBackToGame(): void;
  onPlayFromHere(): void;
  onHelp(): void;
  onDismissTip(): void;
}

export interface Panel {
  readonly element: HTMLElement;
  render(view: ViewModel): void;
  showTip(visible: boolean): void;
}

/** Wait this long before showing "thinking…", so quick AI replies don't flicker. */
const THINKING_DELAY_MS = 200;

const DIFFICULTY_LABELS: Readonly<Record<Difficulty, string>> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  perfect: 'Perfect (unbeatable)',
};

type PlayAs = Side | 'two';

export function createPanel(rules: Ruleset, actions: PanelActions): Panel {
  const name = (sq: number): string => rules.geometry.name(sq);
  const button = (label: string, cls: string, onClick: () => void, attrs: Record<string, string> = {}): HTMLButtonElement => {
    const b = el('button', { type: 'button', class: cls, ...attrs }, label);
    b.addEventListener('click', onClick);
    return b;
  };

  // ---- first-visit tip ----
  const tip = el(
    'section',
    { class: 'card tip', 'aria-label': 'Tip' },
    el('p', { class: 'tip-text' }, el('strong', {}, 'New here? '), 'The geese move first and only go up. Trap the fox — or, as the fox, slip past them to the bottom row.'),
    el(
      'div',
      { class: 'row' },
      button('How to play', 'btn btn-small', () => { actions.onHelp(); }),
      button('Got it', 'btn btn-small btn-quiet', () => { actions.onDismissTip(); }),
    ),
  );
  tip.hidden = true;

  // ---- status card ----
  const badgeIcon = el('span', { class: 'turn-badge-icon' });
  const badgeText = el('span');
  const badge = el('div', { class: 'turn-badge' }, badgeIcon, badgeText);
  const titleText = el('span');
  const dots = el('span', { class: 'thinking-dots', 'aria-hidden': 'true' }, el('span'), el('span'), el('span'));
  dots.hidden = true;
  const title = el('h2', { class: 'status-title' }, titleText, dots);
  const detail = el('p', { class: 'status-detail' });
  const notice = el('p', { class: 'notice' });
  notice.hidden = true;
  const hintOut = el('p', { class: 'hint-out' });
  hintOut.hidden = true;

  const undoBtn = button('Undo', 'btn btn-grow', () => { actions.onUndo(); }, { 'aria-keyshortcuts': 'U' });
  const redoBtn = button('Redo', 'btn btn-grow', () => { actions.onRedo(); }, { 'aria-keyshortcuts': 'Shift+U' });
  const hintBtn = button('Hint', 'btn btn-grow', () => { actions.onHint(); }, { 'aria-keyshortcuts': 'H' });
  const controls = el('div', { class: 'row controls' }, undoBtn, redoBtn, hintBtn);

  const backBtn = button('Back to game', 'btn btn-primary btn-grow', () => { actions.onBackToGame(); });
  const fromHereBtn = button('Play from here', 'btn btn-grow', () => { actions.onPlayFromHere(); });
  const reviewBar = el('div', { class: 'row review-bar' }, backBtn, fromHereBtn);
  reviewBar.hidden = true;

  const statusCard = el(
    'section',
    { class: 'card status-card', 'aria-label': 'Game status' },
    badge,
    title,
    detail,
    hintOut,
    notice,
    controls,
    reviewBar,
  );

  // ---- move list ----
  const startBtn = button('Start', 'move move-start', () => { actions.onReview(0); });
  const moveList = el('ol', { class: 'move-list' });
  const emptyMoves = el('p', { class: 'moves-empty' }, 'No moves yet.');
  const movesScroll = el('div', { class: 'moves-scroll' }, startBtn, moveList, emptyMoves);
  const movesCard = el(
    'section',
    { class: 'card moves-card', 'aria-labelledby': 'moves-heading' },
    el('h2', { class: 'field-label', id: 'moves-heading' }, 'Moves'),
    movesScroll,
  );
  let moveButtons: HTMLButtonElement[] = [];
  let shownMoves: ViewModel['history']['moves'] | null = null;

  const rebuildMoves = (view: ViewModel): void => {
    const { moves, states } = view.history;
    moveButtons = moves.map((m, i) => {
      const mover = states[i]!.toMove;
      // Visible "h1–g2"; screen readers hear "Move 1, Geese: h1–g2". The visible
      // text stays part of the name, so voice control ("click h1–g2") works.
      const b = el(
        'button',
        { type: 'button', class: `move move-${mover}` },
        el('span', { class: 'visually-hidden' }, `Move ${i + 1}, ${sideName(mover)}: `),
        `${name(m.from)}–${name(m.to)}`,
      );
      b.addEventListener('click', () => { actions.onReview(i + 1); });
      return b;
    });
    // Geese move first: each numbered row holds a goose move and the fox's reply.
    const rows: HTMLLIElement[] = [];
    for (let i = 0; i < moveButtons.length; i += 2) {
      rows.push(el('li', { class: 'move-row' }, ...moveButtons.slice(i, i + 2)));
    }
    moveList.replaceChildren(...rows);
    emptyMoves.hidden = moves.length > 0;
  };

  // ---- setup card ----
  const playAsOptions: [PlayAs, string][] = [
    ['fox', 'Fox'],
    ['geese', 'Geese'],
    ['two', '2 players'],
  ];
  const radios = new Map<PlayAs, HTMLInputElement>();
  const choices = el('div', { class: 'choices' });
  for (const [value, label] of playAsOptions) {
    const input = el('input', { type: 'radio', name: 'play-as', value });
    radios.set(value, input);
    choices.append(el('label', { class: 'choice' }, input, el('span', {}, label)));
  }
  const playAs = el('fieldset', { class: 'field' }, el('legend', { class: 'field-label' }, 'Play as'), choices);

  const select = el('select', { id: 'difficulty' });
  for (const d of DIFFICULTIES) select.append(el('option', { value: d }, DIFFICULTY_LABELS[d]));
  const difficultyField = el(
    'div',
    { class: 'field' },
    el('label', { class: 'field-label', for: 'difficulty' }, 'Difficulty'),
    select,
  );
  const note = el('p', { class: 'hint-text' });
  const newGameBtn = el('button', { type: 'button', class: 'btn btn-primary btn-grow' }, 'New game');
  const setupCard = el(
    'section',
    { class: 'card', 'aria-label': 'New game' },
    playAs,
    difficultyField,
    el('div', { class: 'row' }, newGameBtn),
    note,
  );

  const readSettings = (): GameSettings => {
    let chosen: PlayAs = 'fox';
    for (const [value, input] of radios) if (input.checked) chosen = value;
    const difficulty = isDifficulty(select.value) ? select.value : 'medium';
    return chosen === 'two'
      ? { opponent: 'human', humanSide: 'fox', difficulty }
      : { opponent: 'ai', humanSide: chosen, difficulty };
  };

  const updateSetupHints = (): void => {
    const s = readSettings();
    select.disabled = s.opponent === 'human';
    const n = matchupNote(s.humanSide, s.difficulty, s.opponent);
    setText(note, n ?? '');
    note.hidden = n === null;
  };
  choices.addEventListener('change', updateSetupHints);
  select.addEventListener('change', updateSetupHints);
  newGameBtn.addEventListener('click', () => { actions.onNewGame(readSettings()); });

  const element = el('aside', { class: 'panel' }, tip, statusCard, movesCard, setupCard);

  // ---- rendering ----
  let lastSettings: GameSettings | null = null;
  let badgeSide: Side | null = null;
  let thinking = false;
  let thinkingTimer: ReturnType<typeof setTimeout> | null = null;

  const setThinking = (on: boolean): void => {
    thinking = on;
    if (!on) {
      if (thinkingTimer !== null) clearTimeout(thinkingTimer);
      thinkingTimer = null;
      dots.hidden = true;
      return;
    }
    if (thinkingTimer !== null || !dots.hidden) return;
    thinkingTimer = setTimeout(() => {
      thinkingTimer = null;
      // The AI may already have answered; only show the dots if it is still thinking.
      if (thinking) dots.hidden = false;
    }, THINKING_DELAY_MS);
  };

  return {
    element,

    showTip(visible) {
      tip.hidden = !visible;
    },

    render(view) {
      const text = describeStatus(view);
      setText(titleText, text.title);
      setText(detail, text.detail);
      setThinking(view.busy === 'thinking');
      statusCard.classList.toggle('is-reviewing', view.reviewing);

      if (text.turn !== badgeSide) {
        badgeSide = text.turn;
        badgeIcon.replaceChildren(...(text.turn === null ? [] : [text.turn === 'fox' ? foxSvg() : gooseSvg()]));
        setText(badgeText, text.turn === null ? 'Game over' : `${sideName(text.turn)}’s turn`);
      }

      notice.hidden = view.notice === null;
      setText(notice, view.notice ?? '');

      const hint = view.hint;
      hintOut.hidden = hint === null;
      setText(hintOut, hint ? hintText(hint, view.state.toMove) : '');

      // Undo/redo step through moves when reviewing.
      setText(undoBtn, view.reviewing ? 'Back' : 'Undo');
      setText(redoBtn, view.reviewing ? 'Forward' : 'Redo');
      undoBtn.disabled = !view.canUndo;
      redoBtn.disabled = !view.canRedo;
      hintBtn.hidden = view.reviewing || view.status.kind === 'won';
      hintBtn.disabled = !view.interactive || view.hintLoading;
      setText(hintBtn, view.hintLoading ? 'Thinking…' : 'Hint');
      reviewBar.hidden = !view.reviewing;
      // "Play from here" makes no sense at the latest position or after the game ended there.
      fromHereBtn.hidden = view.history.cursor === view.history.moves.length || view.status.kind === 'won';

      // Move list: rebuild only when the moves themselves change.
      if (shownMoves !== view.history.moves) {
        shownMoves = view.history.moves;
        rebuildMoves(view);
      }
      const cursor = view.history.cursor;
      setAttr(startBtn, 'aria-current', cursor === 0 ? 'step' : null);
      startBtn.hidden = view.history.moves.length === 0;
      moveButtons.forEach((b, i) => {
        setAttr(b, 'aria-current', i + 1 === cursor ? 'step' : null);
        b.classList.toggle('is-future', i + 1 > cursor);
      });
      const current = cursor === 0 ? startBtn : moveButtons[cursor - 1];
      // Keep the current move visible without scrolling the whole page.
      if (current && !current.hidden) {
        const top = current.offsetTop - movesScroll.offsetTop;
        if (top < movesScroll.scrollTop || top + current.offsetHeight > movesScroll.scrollTop + movesScroll.clientHeight) {
          movesScroll.scrollTop = top - movesScroll.clientHeight / 2;
        }
      }

      // Reflect the active game's settings in the setup form when a game starts.
      if (lastSettings !== view.settings) {
        lastSettings = view.settings;
        const playing: PlayAs = view.settings.opponent === 'human' ? 'two' : view.settings.humanSide;
        for (const [value, input] of radios) input.checked = value === playing;
        select.value = view.settings.difficulty;
        updateSetupHints();
      }
    },
  };
}
