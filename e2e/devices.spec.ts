/** Layout and input checks that depend on the device: drag on desktop, fit on phones, animation. */
import { expect, move, moveButtons, square, test, waitForTurn } from './helpers';

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test('the page fits the screen with no sideways scrolling, and the board is fully visible', async ({ page }) => {
  await waitForTurn(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const box = await page.locator('.board').boundingBox();
  const viewport = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 0.5);
  // Squares are big enough to tap (WCAG target size, 24 px minimum; we aim much higher).
  expect(box!.width / 8).toBeGreaterThanOrEqual(36);
});

test('drag and drop moves a piece', async ({ page, isMobile }) => {
  test.skip(isMobile, 'mouse drag is a desktop interaction (touch uses the same pointer code)');
  await waitForTurn(page);
  const from = (await square(page, 'e8').boundingBox())!;
  const to = (await square(page, 'f7').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(square(page, 'f7')).toHaveAttribute('aria-label', /fox/);
  await expect(moveButtons(page)).toHaveCount(3);
});

test('a drop on an illegal square changes nothing', async ({ page, isMobile }) => {
  test.skip(isMobile, 'desktop drag');
  await waitForTurn(page);
  const from = (await square(page, 'e8').boundingBox())!;
  const to = (await square(page, 'e6').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(square(page, 'e8')).toHaveAttribute('aria-label', /fox/);
  await expect(moveButtons(page)).toHaveCount(1);
});

test.describe('with animations on', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('moves animate and the game still flows', async ({ page }) => {
    await move(page, 'e8', 'd7');
    await expect(moveButtons(page)).toHaveCount(3);
    await waitForTurn(page);
    await move(page, 'd7', 'c6');
    await expect(moveButtons(page)).toHaveCount(5);
  });
});
