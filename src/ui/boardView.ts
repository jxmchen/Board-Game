/**
 * The board. Squares are real <button>s (focusable, labelled for screen
 * readers, keyboard-friendly); pieces are SVG art in a separate layer and are
 * positioned with CSS transforms, so moves animate on the GPU.
 *
 * The DOM is built once. render() only touches what changed.
 */
import { squaresOf, type GameState, type Ruleset } from '../core';
import type { ViewModel } from '../app/controller';
import { el, setAttr } from './dom';
import { foxSvg, gooseSvg } from './pieces';

export interface BoardView {
  readonly element: HTMLElement;
  render(view: ViewModel): void;
  /** Resolves when the current move animation has finished (immediately if none). */
  waitForAnimation(): Promise<void>;
  /** Playable square under a viewport point, or -1. */
  squareAt(clientX: number, clientY: number): number;
  /** Moves the piece on `square` to follow the pointer during a drag. */
  dragPiece(square: number, clientX: number, clientY: number): void;
  /** Ends a drag: the piece glides back unless the move was made. */
  endDrag(): void;
  readonly focusedSquare: number;
  focusSquare(square: number): void;
}

const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function createBoardView(rules: Ruleset): BoardView {
  const { geometry, config } = rules;
  const { rows, cols } = config;

  const root = el('div', { class: 'board' });
  root.style.setProperty('--rows', String(rows));
  root.style.setProperty('--cols', String(cols));

  // Squares: rows of gridcells. Light squares are decorative.
  const buttons: HTMLButtonElement[] = new Array<HTMLButtonElement>(geometry.squareCount);
  const squaresLayer = el('div', {
    class: 'squares',
    role: 'grid',
    'aria-label': 'Board',
    'aria-rowcount': rows,
    'aria-colcount': cols,
  });
  // Coordinates live in their own decorative layer, so each square's accessible
  // name ("a7, empty") isn't mixed with stray visible text ("7").
  const coordsLayer = el('div', { class: 'coords', 'aria-hidden': 'true' });
  const addCoord = (r: number, c: number, kind: 'rank' | 'file', text: string): void => {
    const cell = el('div', { class: `coord-cell${geometry.indexOf(r, c) >= 0 ? ' on-dark' : ''}` },
      el('span', { class: `coord coord-${kind}` }, text));
    cell.style.setProperty('--r', String(r));
    cell.style.setProperty('--c', String(c));
    coordsLayer.append(cell);
  };
  for (let r = 0; r < rows; r++) addCoord(r, 0, 'rank', String(rows - r));
  for (let c = 0; c < cols; c++) addCoord(rows - 1, c, 'file', String.fromCharCode(97 + c));

  for (let r = 0; r < rows; r++) {
    const row = el('div', { class: 'board-row', role: 'row', 'aria-rowindex': r + 1 });
    for (let c = 0; c < cols; c++) {
      const sq = geometry.indexOf(r, c);
      if (sq < 0) {
        row.append(el('div', { class: 'sq light', role: 'gridcell', 'aria-colindex': c + 1 }));
      } else {
        const b = el('button', {
          type: 'button',
          class: 'sq dark',
          role: 'gridcell',
          'aria-colindex': c + 1,
          tabindex: -1,
          'data-square': sq,
        });
        buttons[sq] = b;
        row.append(b);
      }
    }
    squaresLayer.append(row);
  }

  // Pieces layer.
  const piecesLayer = el('div', { class: 'pieces', 'aria-hidden': 'true' });
  const foxEl = el('div', { class: 'piece fox instant' }, foxSvg());
  piecesLayer.append(foxEl);
  const gooseEls: HTMLElement[] = config.geeseStart.map(() => {
    const g = el('div', { class: 'piece goose instant' }, gooseSvg());
    piecesLayer.append(g);
    return g;
  });

  root.append(squaresLayer, coordsLayer, piecesLayer);

  // ---- piece placement -------------------------------------------------------
  let foxSquare = -1;
  const gooseAt = new Map<number, HTMLElement>();
  let animation: Promise<void> = Promise.resolve();
  let prevState: GameState | null = null;

  const place = (pieceEl: HTMLElement, square: number, animate: boolean): void => {
    pieceEl.classList.toggle('instant', !animate);
    pieceEl.style.setProperty('--r', String(geometry.rowOf[square]));
    pieceEl.style.setProperty('--c', String(geometry.colOf[square]));
    if (animate) animation = transitionEnd(pieceEl);
  };

  const transitionEnd = (pieceEl: HTMLElement): Promise<void> => {
    if (prefersReducedMotion()) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let done = false;
      const finish = (): void => {
        if (done) return;
        done = true;
        pieceEl.removeEventListener('transitionend', onEnd);
        resolve();
      };
      const onEnd = (e: TransitionEvent): void => {
        if (e.target === pieceEl && e.propertyName === 'transform') finish();
      };
      pieceEl.addEventListener('transitionend', onEnd);
      // Safety net in case the transition never fires (e.g. tab hidden).
      setTimeout(finish, 400);
    });
  };

  const syncPieces = (s: GameState, animate: boolean): void => {
    animation = Promise.resolve();
    if (s.fox !== foxSquare) {
      place(foxEl, s.fox, animate && foxSquare >= 0);
      foxSquare = s.fox;
    }
    const want = squaresOf(s.geese);
    const wantSet = new Set(want);
    const free: HTMLElement[] = [];
    for (const [sq, g] of [...gooseAt]) {
      if (!wantSet.has(sq)) {
        gooseAt.delete(sq);
        free.push(g);
      }
    }
    if (gooseAt.size === 0 && free.length === 0) free.push(...gooseEls); // first render
    const added = want.filter((sq) => !gooseAt.has(sq));
    const single = added.length === 1 && free.length === 1;
    added.forEach((sq, i) => {
      const g = free[i]!;
      gooseAt.set(sq, g);
      place(g, sq, animate && single);
    });
  };

  // ---- square state ------------------------------------------------------------
  const labelFor = (view: ViewModel, sq: number, isTarget: boolean): string => {
    const piece = rules.pieceAt(view.state, sq);
    const parts = [geometry.name(sq), piece === 'fox' ? 'fox' : piece === 'geese' ? 'goose' : 'empty'];
    if (view.selected === sq) parts.push('selected');
    if (isTarget) parts.push('move here');
    const hint = view.hint?.move;
    if (hint?.from === sq) parts.push('hint: move this piece');
    if (hint?.to === sq) parts.push('hint: move here');
    return parts.join(', ');
  };

  let focused = rules.initialState().fox;
  buttons[focused]?.setAttribute('tabindex', '0');

  return {
    element: root,

    render(view) {
      const s = view.state;
      const prev = prevState;
      const animate =
        view.animateLastMove && view.lastMove !== null && prev !== null && prev.ply + 1 === s.ply;
      syncPieces(s, animate);
      prevState = s;

      const targets = new Set(view.targets);
      const last = view.lastMove;
      const hint = view.hint?.move ?? null;
      for (let sq = 0; sq < buttons.length; sq++) {
        const b = buttons[sq]!;
        const isTarget = targets.has(sq);
        const movable =
          view.interactive && rules.pieceAt(s, sq) === s.toMove && rules.movesFrom(s, sq).length > 0;
        b.classList.toggle('is-selected', view.selected === sq);
        b.classList.toggle('is-target', isTarget);
        b.classList.toggle('is-last', last !== null && (last.from === sq || last.to === sq));
        b.classList.toggle('is-movable', movable);
        b.classList.toggle('is-hint', hint !== null && (hint.from === sq || hint.to === sq));
        setAttr(b, 'aria-label', labelFor(view, sq, isTarget));
        setAttr(b, 'aria-selected', view.selected === sq ? 'true' : null);
      }
      foxEl.classList.toggle('is-selected', view.selected === s.fox);
      root.classList.toggle('is-interactive', view.interactive);
      root.classList.toggle('is-over', view.status.kind === 'won');
      root.classList.toggle('is-reviewing', view.reviewing);
      // Point out which geese can move, until the player picks one.
      root.classList.toggle('show-movable', view.interactive && s.toMove === 'geese' && view.selected === null);
      setAttr(squaresLayer, 'aria-busy', view.busy === 'thinking' ? 'true' : null);
    },

    waitForAnimation: () => animation,

    squareAt(x, y) {
      const rect = root.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return -1;
      const c = Math.floor(((x - rect.left) / rect.width) * cols);
      const r = Math.floor(((y - rect.top) / rect.height) * rows);
      return geometry.indexOf(r, c);
    },

    dragPiece(square, x, y) {
      const pieceEl = square === foxSquare ? foxEl : gooseAt.get(square);
      if (!pieceEl) return;
      const rect = root.getBoundingClientRect();
      const size = rect.width / cols;
      pieceEl.classList.add('dragging');
      pieceEl.style.transform = `translate(${x - rect.left - size / 2}px, ${y - rect.top - size / 2}px)`;
    },

    endDrag() {
      for (const p of [foxEl, ...gooseEls]) {
        if (p.classList.contains('dragging')) {
          p.classList.remove('dragging');
          p.style.removeProperty('transform');
        }
      }
    },

    get focusedSquare() {
      return focused;
    },

    focusSquare(square) {
      const b = buttons[square];
      if (!b) return;
      buttons[focused]?.setAttribute('tabindex', '-1');
      b.setAttribute('tabindex', '0');
      focused = square;
      b.focus();
    },
  };
}
