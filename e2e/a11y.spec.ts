/** Automated accessibility checks (axe-core, WCAG 2.2 AA) in the main states of the game. */
import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { FOX_WINS, expect, move, newGame, test, waitForTurn } from './helpers';

async function expectNoViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const summary = results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(' ')).join(', ')})`);
  expect(summary).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
  await waitForTurn(page);
});

test('start of a game', async ({ page }) => {
  await expectNoViolations(page);
});

test('dark theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await expectNoViolations(page);
});

test('with a hint showing', async ({ page }) => {
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(page.locator('.hint-out')).toBeVisible();
  await expectNoViolations(page);
});

test('help dialog', async ({ page }) => {
  await page.getByRole('button', { name: 'How to play' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectNoViolations(page);
});

test('game over and review', async ({ page }) => {
  await newGame(page, '2 players');
  for (const [from, to] of FOX_WINS) await move(page, from, to);
  await expect(page.getByRole('dialog', { name: 'The fox wins!' })).toBeVisible();
  await expectNoViolations(page);
  await page.getByRole('button', { name: 'Review game' }).click();
  await expectNoViolations(page);
});
