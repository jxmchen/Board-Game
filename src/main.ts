/** Entry point: builds the page and connects the board, panel, dialogs, controller, AI and storage. */
import './ui/styles.css';
import { createRuleset } from './core';
import { createAiClient } from './ai';
import { createController, type Controller, type ViewModel } from './app/controller';
import { announcement } from './app/announcements';
import { describeStatus } from './app/messages';
import { browserStorage, loadSnapshot, saveSnapshot, type Preferences } from './app/persistence';
import type { GameSettings } from './app/settings';
import { createBoardView } from './ui/boardView';
import { attachBoardInput } from './ui/input';
import { createPanel } from './ui/panel';
import { createAnnouncer } from './ui/announcer';
import { confirmDialog, createDialog, howToPlayContent } from './ui/dialogs';
import { applyTheme, nextTheme, themeLabel } from './ui/theme';
import { el } from './ui/dom';

const rules = createRuleset();
const storage = browserStorage();
const saved = loadSnapshot(storage, rules);
let preferences: Preferences = saved.preferences;
applyTheme(preferences.theme);

const ai = createAiClient(rules);
const board = createBoardView(rules);
const announcer = createAnnouncer();
const host = el('div', { class: 'app' });

// ---- dialogs ----
const help = createDialog(howToPlayContent());
const gameOver = createDialog({ title: '', body: [], actions: [] });
host.append(help.element, gameOver.element);

// The controller is created after the panel, so actions look it up lazily.
let controller: Controller | null = null;

const persist = (): void => {
  if (!controller) return;
  const { settings, history, reviewing } = controller.view;
  // Review mode isn't saved: a reload returns to the latest position of the game.
  const toSave = reviewing ? { ...history, cursor: history.moves.length } : history;
  saveSnapshot(storage, rules, { settings, history: toSave, preferences });
};
const setPreferences = (next: Partial<Preferences>): void => {
  preferences = { ...preferences, ...next };
  persist();
};

const startNewGame = async (settings: GameSettings): Promise<void> => {
  const view = controller?.view;
  const inProgress = view !== undefined && view.history.moves.length > 0 && view.status.kind !== 'won';
  if (inProgress && !(await confirmDialog(host, 'Start a new game?', 'The current game will be lost.', 'New game'))) return;
  controller?.newGame(settings);
};

const panel = createPanel(rules, {
  onNewGame: (settings) => void startNewGame(settings),
  onUndo: () => controller?.undo(),
  onRedo: () => controller?.redo(),
  onHint: () => controller?.requestHint(),
  onReview: (ply) => controller?.review(ply),
  onBackToGame: () => controller?.backToGame(),
  onPlayFromHere: () => controller?.playFromHere(),
  onHelp: () => {
    help.open();
  },
  onDismissTip: () => {
    panel.showTip(false);
    setPreferences({ tipDismissed: true });
  },
});
panel.showTip(!preferences.tipDismissed);

// ---- game over ----
/** Set when a move ends the game; the dialog opens once the final move has finished animating. */
let gameOverPending = false;
let gameOverTimer: ReturnType<typeof setTimeout> | null = null;

const showGameOver = (view: ViewModel): void => {
  const text = describeStatus(view);
  gameOver.open({
    title: text.title,
    body: [el('p', {}, text.detail), el('p', { class: 'dialog-sub' }, `The game lasted ${view.history.moves.length} moves.`)],
    actions: [
      { label: 'Review game', onClick: () => controller?.review(0) },
      { label: 'New game', primary: true, onClick: () => controller?.newGame() },
    ],
  });
};

const trackGameOver = (prev: ViewModel | null, view: ViewModel): void => {
  if (prev && view.status.kind === 'won' && prev.status.kind !== 'won' && view.state.ply === prev.state.ply + 1) {
    gameOverPending = true;
  }
  if (view.status.kind !== 'won' || view.reviewing) {
    gameOverPending = false;
    if (gameOverTimer !== null) clearTimeout(gameOverTimer);
    gameOverTimer = null;
    return;
  }
  if (gameOverPending && view.busy === 'none') {
    gameOverPending = false;
    // A short pause so the final position can be seen before the dialog covers it.
    gameOverTimer = setTimeout(() => {
      gameOverTimer = null;
      if (controller?.view.status.kind === 'won' && !controller.view.reviewing) showGameOver(controller.view);
    }, 450);
  }
};

// ---- controller ----
let prevView: ViewModel | null = null;
const game = createController({
  rules,
  ai,
  ...(saved.history ? { history: saved.history } : {}),
  settings: saved.settings,
  waitForAnimation: () => board.waitForAnimation(),
  onChange: (view) => {
    board.render(view);
    panel.render(view);
    const said = announcement(prevView, view, (sq) => rules.geometry.name(sq));
    if (said) announcer.say(said);
    trackGameOver(prevView, view);
    if (prevView?.history !== view.history || prevView.settings !== view.settings) persist();
    prevView = view;
  },
});
controller = game;
prevView = game.view;
board.render(game.view);
panel.render(game.view);
attachBoardInput(board, game, rules);

// ---- keyboard shortcuts (ignored while typing in a form field or with a dialog open) ----
document.addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'u') game.undo();
  else if (e.key === 'U') game.redo();
  else if (e.key === 'h' || e.key === 'H') game.requestHint();
  else if (e.key === '?') help.open();
  else return;
  e.preventDefault();
});

// ---- header ----
const helpBtn = el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'How to play', 'aria-keyshortcuts': '?' }, '?');
helpBtn.addEventListener('click', () => {
  help.open();
});
const themeBtn = el('button', { type: 'button', class: 'icon-btn theme-btn' });
const syncThemeButton = (): void => {
  themeBtn.setAttribute('aria-label', `${themeLabel(preferences.theme)}. Change theme`);
  themeBtn.title = themeLabel(preferences.theme);
  themeBtn.dataset['theme'] = preferences.theme;
};
themeBtn.append(el('span', { class: 'theme-icon', 'aria-hidden': 'true' }));
syncThemeButton();
themeBtn.addEventListener('click', () => {
  setPreferences({ theme: nextTheme(preferences.theme) });
  applyTheme(preferences.theme);
  syncThemeButton();
  announcer.say(themeLabel(preferences.theme));
});

const header = el(
  'header',
  { class: 'app-header' },
  el(
    'div',
    { class: 'app-heading' },
    el('h1', { class: 'app-title' }, 'Fox & Geese'),
    el('p', { class: 'app-tagline' }, 'A classic chase on a checkerboard'),
  ),
  el('div', { class: 'app-tools' }, helpBtn, themeBtn),
);
host.prepend(header, el('div', { class: 'play-area' }, board.element, panel.element), announcer.element);
document.getElementById('app')?.replaceChildren(host);
