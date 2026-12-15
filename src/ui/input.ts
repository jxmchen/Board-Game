/**
 * Turns pointer (mouse, touch, pen) and keyboard input on the board into
 * controller actions:
 *   tap/click        -> pressSquare
 *   drag and drop    -> beginDrag / dropOn
 *   arrows           -> move keyboard focus between playable squares
 *   Enter / Space    -> pressSquare on the focused square
 *   Escape           -> deselect
 */
import type { Ruleset } from '../core';
import type { Controller } from '../app/controller';
import type { BoardView } from './boardView';

/** Movement (px) before a press turns into a drag, so taps never drag by accident. */
const DRAG_THRESHOLD = 6;

interface Press {
  readonly pointerId: number;
  readonly square: number;
  readonly x: number;
  readonly y: number;
  dragging: boolean;
}

/** Attaches listeners. Returns a function that removes them. */
export function attachBoardInput(board: BoardView, controller: Controller, rules: Ruleset): () => void {
  const root = board.element;
  const { geometry } = rules;
  let press: Press | null = null;

  const onPointerDown = (e: PointerEvent): void => {
    if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const square = board.squareAt(e.clientX, e.clientY);
    if (square < 0) {
      controller.deselect();
      return;
    }
    press = { pointerId: e.pointerId, square, x: e.clientX, y: e.clientY, dragging: false };
    try {
      root.setPointerCapture(e.pointerId);
    } catch {
      /* capture is best-effort */
    }
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (press?.pointerId !== e.pointerId) return;
    if (!press.dragging) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_THRESHOLD) return;
      if (!controller.beginDrag(press.square)) {
        press = null; // not a draggable piece: ignore the rest of this gesture
        return;
      }
      press.dragging = true;
    }
    e.preventDefault();
    board.dragPiece(press.square, e.clientX, e.clientY);
  };

  const onPointerUp = (e: PointerEvent): void => {
    if (press?.pointerId !== e.pointerId) return;
    const p = press;
    press = null;
    const square = board.squareAt(e.clientX, e.clientY);
    if (p.dragging) {
      if (square >= 0) controller.dropOn(square);
      board.endDrag();
      return;
    }
    // A tap: act on the square where the press started.
    controller.pressSquare(p.square);
    board.focusSquare(p.square);
  };

  const onPointerCancel = (e: PointerEvent): void => {
    if (press?.pointerId !== e.pointerId) return;
    press = null;
    board.endDrag();
  };

  /** Next playable square in a direction, for arrow-key navigation. */
  const step = (from: number, key: string): number => {
    const r = geometry.rowOf[from]!;
    const c = geometry.colOf[from]!;
    const tryAt = (...cands: [number, number][]): number => {
      for (const [rr, cc] of cands) {
        const sq = geometry.indexOf(rr, cc);
        if (sq >= 0) return sq;
      }
      return from;
    };
    switch (key) {
      case 'ArrowLeft':
        return tryAt([r, c - 2]);
      case 'ArrowRight':
        return tryAt([r, c + 2]);
      case 'ArrowUp':
        return tryAt([r - 1, c - 1], [r - 1, c + 1]);
      case 'ArrowDown':
        return tryAt([r + 1, c + 1], [r + 1, c - 1]);
      default:
        return from;
    }
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const target = e.target as HTMLElement | null;
    const attr = target?.getAttribute('data-square');
    const current = attr === null || attr === undefined ? board.focusedSquare : Number(attr);
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown':
        e.preventDefault();
        board.focusSquare(step(current, e.key));
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        controller.pressSquare(current);
        break;
      case 'Escape':
        controller.deselect();
        break;
    }
  };

  // Buttons also fire "click" after pointer and keyboard events; we act on the
  // events above instead, so swallow clicks to avoid double actions.
  const onClick = (e: MouseEvent): void => {
    e.preventDefault();
  };

  const onFocusIn = (e: FocusEvent): void => {
    const attr = (e.target as HTMLElement | null)?.getAttribute('data-square');
    if (attr !== null && attr !== undefined && Number(attr) !== board.focusedSquare) {
      board.focusSquare(Number(attr));
    }
  };

  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerup', onPointerUp);
  root.addEventListener('pointercancel', onPointerCancel);
  root.addEventListener('lostpointercapture', onPointerCancel);
  root.addEventListener('keydown', onKeyDown);
  root.addEventListener('click', onClick);
  root.addEventListener('focusin', onFocusIn);
  return () => {
    root.removeEventListener('pointerdown', onPointerDown);
    root.removeEventListener('pointermove', onPointerMove);
    root.removeEventListener('pointerup', onPointerUp);
    root.removeEventListener('pointercancel', onPointerCancel);
    root.removeEventListener('lostpointercapture', onPointerCancel);
    root.removeEventListener('keydown', onKeyDown);
    root.removeEventListener('click', onClick);
    root.removeEventListener('focusin', onFocusIn);
  };
}
