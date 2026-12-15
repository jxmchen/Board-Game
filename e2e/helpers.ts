/** Shared helpers for the end-to-end tests. */
import { expect, test as base, type Locator, type Page } from '@playwright/test';

/** A playable square, by its name (e.g. "d7"). Its accessible name starts with the square name. */
export const square = (page: Page, name: string): Locator =>
  page.getByRole('gridcell', { name: new RegExp(`^${name},`) });

export const board = (page: Page): Locator => page.locator('.board');
export const statusTitle = (page: Page): Locator => page.locator('.status-title');
export const moveButtons = (page: Page): Locator => page.locator('.move-list .move');

/** Waits until the human may act on the board. */
export async function waitForTurn(page: Page): Promise<void> {
  await expect(board(page)).toHaveClass(/is-interactive/);
}

/** Taps (or clicks) a piece and then its destination, the way a player would. */
export async function move(page: Page, from: string, to: string): Promise<void> {
  await waitForTurn(page);
  const fromSq = square(page, from);
  // The fox is pre-selected on its turn; pressing it again would deselect it.
  if (!((await fromSq.getAttribute('aria-label')) ?? '').includes('selected')) await fromSq.click();
  await square(page, to).click();
  await expect(square(page, to)).toHaveAttribute('aria-label', /, (fox|goose)/);
}

/** Starts a new game with the given setup from the panel (confirming if asked). */
export async function newGame(page: Page, playAs: 'Fox' | 'Geese' | '2 players', difficulty?: string): Promise<void> {
  await page.locator('.choice', { hasText: playAs }).click();
  if (difficulty) await page.getByLabel('Difficulty').selectOption(difficulty);
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Start a new game?' });
  if (await confirm.isVisible()) await confirm.getByRole('button', { name: 'New game' }).click();
}

/** A short two-player game the fox wins in 14 moves (geese move first). */
export const FOX_WINS: readonly (readonly [string, string])[] = [
  ['h1', 'g2'], ['e8', 'd7'], ['g2', 'h3'], ['d7', 'c6'], ['f1', 'g2'], ['c6', 'b5'], ['g2', 'f3'],
  ['b5', 'a4'], ['b1', 'c2'], ['a4', 'b3'], ['c2', 'd3'], ['b3', 'a2'], ['h3', 'g4'], ['a2', 'b1'],
];

/**
 * A test fixture that fails the test on any page error, console error or
 * Content Security Policy violation, and on any request to another origin.
 */
export const test = base.extend<{ guard: undefined }>({
  guard: [
    async ({ page, baseURL }, use) => {
      const problems: string[] = [];
      const origin = new URL(baseURL ?? 'http://localhost').origin;
      page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
      page.on('console', (m) => {
        if (m.type() === 'error') problems.push(`console error: ${m.text()}`);
      });
      page.on('request', (r) => {
        const url = r.url();
        if (!url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:')) {
          problems.push(`request to another origin: ${url}`);
        }
      });
      await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (e) => {
          console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`);
        });
      });
      await use(undefined);
      expect(problems, 'the page should run cleanly').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
