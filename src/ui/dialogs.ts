/**
 * Dialogs built on the browser's native <dialog> element, which provides
 * focus trapping, Escape-to-close and correct screen-reader semantics.
 */
import { el } from './dom';

export interface DialogAction {
  readonly label: string;
  readonly primary?: boolean;
  readonly onClick: () => void;
}

export interface DialogContent {
  readonly title: string;
  readonly body: readonly (Node | string)[];
  readonly actions: readonly DialogAction[];
}

export interface DialogHandle {
  readonly element: HTMLDialogElement;
  open(content?: DialogContent): void;
  close(): void;
  readonly isOpen: boolean;
}

let nextId = 0;

export function createDialog(initial: DialogContent, options: { onClose?: () => void } = {}): DialogHandle {
  const id = `dialog-${++nextId}`;
  const heading = el('h2', { class: 'dialog-title', id: `${id}-title` });
  // Focusable, so keyboard users can scroll long content with the arrow keys.
  const body = el('div', { class: 'dialog-body', tabindex: 0 });
  const actions = el('div', { class: 'dialog-actions' });
  const closeBtn = el('button', { type: 'button', class: 'dialog-close', 'aria-label': 'Close' }, '×');
  const dialog = el(
    'dialog',
    { class: 'dialog', 'aria-labelledby': `${id}-title` },
    el('div', { class: 'dialog-header' }, heading, closeBtn),
    body,
    actions,
  );

  const close = (): void => {
    if (dialog.open) dialog.close();
  };
  closeBtn.addEventListener('click', close);
  // Clicking the backdrop (outside the dialog box) closes it.
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) close();
  });
  dialog.addEventListener('close', () => options.onClose?.());

  const fill = (content: DialogContent): void => {
    heading.textContent = content.title;
    body.replaceChildren(...content.body);
    actions.replaceChildren(
      ...content.actions.map((a) => {
        const b = el('button', { type: 'button', class: a.primary ? 'btn btn-primary' : 'btn' }, a.label);
        b.addEventListener('click', () => {
          close();
          a.onClick();
        });
        return b;
      }),
    );
  };
  fill(initial);

  return {
    element: dialog,
    open(content) {
      if (content) fill(content);
      if (dialog.open) return;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      // Focus the main action so Enter confirms it.
      // Only the body scrolls (see CSS), so focusing a button never hides the title.
      const primary = actions.querySelector<HTMLButtonElement>('.btn-primary');
      (primary ?? closeBtn).focus({ preventScroll: true });
      body.scrollTop = 0;
    },
    close,
    get isOpen() {
      return dialog.open;
    },
  };
}

/** Shows a yes/no question. Resolves true if confirmed. */
export function confirmDialog(
  host: HTMLElement,
  title: string,
  message: string,
  confirmLabel: string,
): Promise<boolean> {
  return new Promise((resolve) => {
    let answered = false;
    const d = createDialog(
      {
        title,
        body: [el('p', {}, message)],
        actions: [
          { label: 'Cancel', onClick: () => undefined },
          {
            label: confirmLabel,
            primary: true,
            onClick: () => {
              answered = true;
            },
          },
        ],
      },
      {
        onClose: () => {
          d.element.remove();
          resolve(answered);
        },
      },
    );
    host.append(d.element);
    d.open();
  });
}

/** Static "How to play" content. */
export function howToPlayContent(): DialogContent {
  const li = (...parts: (Node | string)[]): HTMLLIElement => el('li', {}, ...parts);
  const b = (text: string): HTMLElement => el('strong', {}, text);
  const kbd = (text: string): HTMLElement => el('kbd', {}, text);
  return {
    title: 'How to play',
    body: [
      el('p', {}, 'One fox against four geese, on the dark squares of a checkerboard. The geese move first.'),
      el('h3', {}, 'Rules'),
      el(
        'ul',
        {},
        li('Each turn, one piece moves one square diagonally onto an empty square. There is no jumping or capturing.'),
        li(b('The fox'), ' moves in any diagonal direction. ', b('A goose'), ' only moves diagonally upward.'),
        li(b('The fox wins'), ' by reaching the bottom row, or if the geese can’t move.'),
        li(b('The geese win'), ' by trapping the fox so it has no move.'),
      ),
      el('h3', {}, 'Playing'),
      el(
        'ul',
        {},
        li('Tap a piece, then a dotted square. Or drag the piece.'),
        li('Keyboard: ', kbd('←'), ' ', kbd('↑'), ' ', kbd('→'), ' ', kbd('↓'), ' move around the board, ', kbd('Enter'), ' selects and moves, ', kbd('Esc'), ' deselects.'),
        li('Shortcuts: ', kbd('U'), ' undo, ', kbd('Shift'), '+', kbd('U'), ' redo, ', kbd('H'), ' hint, ', kbd('?'), ' this help.'),
      ),
      el('h3', {}, 'Good to know'),
      el(
        'p',
        {},
        'This game is solved: with perfect play the geese always win, in 43 moves. So the fox can’t beat the Hard or Perfect AI — but the geese can beat every level. Hints come from the same perfect solver.',
      ),
    ],
    actions: [{ label: 'Got it', primary: true, onClick: () => undefined }],
  };
}
