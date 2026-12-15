import { FOX_WINS, board, expect, move, moveButtons, newGame, square, statusTitle, test, waitForTurn } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('loads with the board, the panel and the AI opening as the geese', async ({ page }) => {
  await expect(page).toHaveTitle('Fox and Geese');
  await expect(page.getByRole('heading', { name: 'Fox & Geese' })).toBeVisible();
  await expect(page.getByRole('gridcell').and(page.locator('button'))).toHaveCount(32);
  // Default: you play the fox against Medium; the geese (AI) move first.
  await expect(moveButtons(page)).toHaveCount(1);
  await expect(statusTitle(page)).toHaveText('Your move');
  await expect(square(page, 'e8')).toHaveAttribute('aria-label', 'e8, fox, selected');
});

test('playing the fox against the AI: a tap moves and the AI replies', async ({ page }) => {
  await move(page, 'e8', 'd7');
  await expect(moveButtons(page)).toHaveCount(3);
  await waitForTurn(page);
  await expect(statusTitle(page)).toHaveText('Your move');
});

test('playing the geese: pick a goose, then a square', async ({ page }) => {
  await newGame(page, 'Geese', 'easy');
  await move(page, 'b1', 'a2');
  await expect(moveButtons(page)).toHaveCount(2);
  await waitForTurn(page);
});

test('undo takes back the move and the AI reply; redo restores them', async ({ page }) => {
  await move(page, 'e8', 'd7');
  await expect(moveButtons(page)).toHaveCount(3);
  await waitForTurn(page);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(square(page, 'e8')).toHaveAttribute('aria-label', /fox/);
  await page.getByRole('button', { name: 'Redo' }).click();
  await expect(square(page, 'd7')).toHaveAttribute('aria-label', /fox/);
});

test('keyboard only: arrows to move focus, Enter to move', async ({ page }) => {
  await waitForTurn(page);
  await square(page, 'e8').focus();
  await page.keyboard.press('ArrowDown'); // to f7 or d7 (nearest playable square below)
  const focused = page.locator('.sq:focus');
  const name = ((await focused.getAttribute('aria-label')) ?? '').split(',')[0]!;
  expect(['d7', 'f7']).toContain(name);
  await page.keyboard.press('Enter');
  await expect(square(page, name)).toHaveAttribute('aria-label', /fox/);
  // The focused square still shows the fox (the focus ring doesn't cover it).
  await expect(page.locator('.piece.fox')).toBeVisible();
});

test('a full two-player game ends with the game-over dialog, then review works', async ({ page }) => {
  await newGame(page, '2 players');
  for (const [from, to] of FOX_WINS) await move(page, from, to);
  const dialog = page.getByRole('dialog', { name: 'The fox wins!' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('The fox reached the far side.');
  await dialog.getByRole('button', { name: 'Review game' }).click();
  await expect(statusTitle(page)).toHaveText('Reviewing the game');
  await expect(page.locator('.status-detail')).toHaveText('Start position (14 moves played).');
  // The board is read-only while reviewing.
  await expect(board(page)).not.toHaveClass(/is-interactive/);
  await moveButtons(page).nth(1).click();
  await expect(page.locator('.status-detail')).toHaveText('After move 2 of 14.');
  await page.getByRole('button', { name: 'Forward' }).click();
  await expect(page.locator('.status-detail')).toHaveText('After move 3 of 14.');
  await page.getByRole('button', { name: 'Back to game' }).click();
  await expect(statusTitle(page)).toHaveText('The fox wins!');
});

test('play from here continues an earlier position', async ({ page }) => {
  await newGame(page, '2 players');
  for (const [from, to] of FOX_WINS.slice(0, 4)) await move(page, from, to);
  await moveButtons(page).nth(1).click();
  await page.getByRole('button', { name: 'Play from here' }).click();
  await move(page, 'b1', 'c2');
  await expect(moveButtons(page)).toHaveCount(3);
});

test('a hint highlights a move and explains the position', async ({ page }) => {
  await waitForTurn(page);
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(page.locator('.hint-out')).toContainText(/Against perfect play, the fox loses in \d+ more moves/);
  await expect(page.locator('.sq.is-hint')).toHaveCount(2);
});

test('the game survives a reload', async ({ page }) => {
  await move(page, 'e8', 'd7');
  await expect(moveButtons(page)).toHaveCount(3);
  await waitForTurn(page);
  await page.reload();
  await expect(moveButtons(page)).toHaveCount(3);
  await expect(square(page, 'd7')).toHaveAttribute('aria-label', /fox/);
  await expect(statusTitle(page)).toHaveText('Your move');
});

test('corrupted or tampered saved data is ignored safely', async ({ page }) => {
  for (const bad of ['{not json', JSON.stringify({ v: 1, game: { moves: [[0, 31]] }, settings: { difficulty: '<img src=x>' } })]) {
    await page.evaluate((value) => { localStorage.setItem('fox-and-geese:v1', value); }, bad);
    await page.reload();
    await expect(statusTitle(page)).toHaveText('Your move');
    await expect(page.getByLabel('Difficulty')).toHaveValue('medium');
  }
});

test('starting a new game asks first, and Cancel keeps the game', async ({ page }) => {
  await move(page, 'e8', 'd7');
  await waitForTurn(page);
  await page.getByRole('button', { name: 'New game', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Start a new game?' });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirm).toBeHidden();
  await expect(moveButtons(page)).toHaveCount(3);
});

test('help opens with ? and closes with Escape', async ({ page }) => {
  await waitForTurn(page);
  await page.keyboard.press('?');
  const help = page.getByRole('dialog', { name: 'How to play' });
  await expect(help).toBeVisible();
  await expect(help.getByRole('heading', { name: 'How to play' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(help).toBeHidden();
});

test('the theme switch cycles and is remembered', async ({ page }) => {
  const toggle = page.getByRole('button', { name: /Theme/ });
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('the first-visit tip can be dismissed for good', async ({ page }) => {
  const tip = page.getByRole('region', { name: 'Tip' });
  await expect(tip).toBeVisible();
  await tip.getByRole('button', { name: 'Got it' }).click();
  await expect(tip).toBeHidden();
  await page.reload();
  await expect(statusTitle(page)).toBeVisible();
  await expect(tip).toBeHidden();
});

test('the Perfect AI answers quickly (solver runs off the main thread)', async ({ page }) => {
  await newGame(page, 'Geese', 'perfect');
  await move(page, 'b1', 'a2');
  await expect(moveButtons(page)).toHaveCount(2, { timeout: 10_000 });
});
