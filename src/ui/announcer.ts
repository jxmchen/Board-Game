/** A visually hidden live region: screen readers read out whatever is announced. */
import { el } from './dom';

export interface Announcer {
  readonly element: HTMLElement;
  say(text: string): void;
}

export function createAnnouncer(): Announcer {
  const region = el('div', { class: 'visually-hidden', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
  let toggle = false;
  return {
    element: region,
    say(text) {
      // Alternate a zero-width space so repeating the same sentence is still announced.
      toggle = !toggle;
      region.textContent = toggle ? text : `${text}\u200b`;
    },
  };
}
