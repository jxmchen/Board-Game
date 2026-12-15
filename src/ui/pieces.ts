/**
 * Original SVG artwork for the pieces. The fox and the geese differ in outline
 * (the fox has ears), not only in color, so they are easy to tell apart for
 * colorblind players and in high-contrast modes. Colors come from CSS variables.
 */
import { svg } from './dom';

export function foxSvg(): SVGSVGElement {
  return svg(
    'svg',
    { viewBox: '0 0 100 100', class: 'piece-art fox-art', 'aria-hidden': 'true', focusable: 'false' },
    // Ears (drawn first so the head overlaps their base)
    svg('path', { class: 'fox-body', d: 'M20 44 L26 8 L48 30 Z' }),
    svg('path', { class: 'fox-body', d: 'M80 44 L74 8 L52 30 Z' }),
    svg('path', { class: 'fox-ear-inner', d: 'M27 34 L30 17 L40 28 Z' }),
    svg('path', { class: 'fox-ear-inner', d: 'M73 34 L70 17 L60 28 Z' }),
    // Head
    svg('circle', { class: 'fox-body', cx: 50, cy: 56, r: 36 }),
    // Light muzzle and cheeks
    svg('path', { class: 'fox-muzzle', d: 'M18 58 Q34 62 50 90 Q66 62 82 58 Q70 76 50 92 Q30 76 18 58 Z' }),
    svg('path', { class: 'fox-muzzle', d: 'M36 62 Q50 70 64 62 Q58 84 50 90 Q42 84 36 62 Z' }),
    // Eyes and nose
    svg('ellipse', { class: 'piece-ink', cx: 38, cy: 52, rx: 4, ry: 5 }),
    svg('ellipse', { class: 'piece-ink', cx: 62, cy: 52, rx: 4, ry: 5 }),
    svg('path', { class: 'piece-ink', d: 'M44 74 Q50 70 56 74 Q50 82 44 74 Z' }),
  );
}

export function gooseSvg(): SVGSVGElement {
  return svg(
    'svg',
    { viewBox: '0 0 100 100', class: 'piece-art goose-art', 'aria-hidden': 'true', focusable: 'false' },
    // Round token
    svg('circle', { class: 'goose-body', cx: 50, cy: 50, r: 40 }),
    svg('circle', { class: 'goose-ring', cx: 50, cy: 50, r: 31 }),
    // Goose silhouette: body, neck, head, beak
    svg('path', { class: 'goose-mark', d: 'M30 66 Q34 52 50 54 Q64 56 72 66 Q56 76 40 74 Q32 72 30 66 Z' }),
    svg('path', { class: 'goose-neck', d: 'M50 56 C48 44 46 36 52 28' }),
    svg('circle', { class: 'goose-mark', cx: 54, cy: 27, r: 6 }),
    svg('path', { class: 'goose-beak', d: 'M59 25 L70 28 L59 31 Z' }),
  );
}
