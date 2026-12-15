/**
 * Tiny, safe DOM builders. Text is always added as text nodes and attributes
 * via setAttribute, so no string is ever parsed as HTML (no XSS by construction).
 * Inline `style` attributes are refused because the Content Security Policy
 * blocks them; set styles through `element.style` (CSSOM) or classes instead.
 */
type AttrValue = string | number | boolean | undefined;
export type Attrs = Readonly<Record<string, AttrValue>>;
type Child = Node | string;

function applyAttrs(e: Element, attrs: Attrs): void {
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style') throw new Error('inline style attributes are blocked by the CSP; use element.style');
    if (k.toLowerCase().startsWith('on')) throw new Error('inline event handlers are not allowed');
    if (v === undefined || v === false) continue;
    e.setAttribute(k, v === true ? '' : String(v));
  }
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  applyAttrs(e, attrs);
  e.append(...children);
  return e;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: Child[]
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(SVG_NS, tag);
  applyAttrs(e, attrs);
  e.append(...children);
  return e;
}

/** Sets textContent only if it changed (avoids needless DOM work and screen-reader repeats). */
export function setText(node: Node, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** Sets or removes an attribute only if it changed. */
export function setAttr(e: Element, name: string, value: string | null): void {
  if (value === null) {
    if (e.hasAttribute(name)) e.removeAttribute(name);
  } else if (e.getAttribute(name) !== value) {
    e.setAttribute(name, value);
  }
}
