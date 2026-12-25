/**
 * #385: with reduced motion on, the globe is redrawn only when something changes.
 * Drawn frames are counted by the colour-buffer clear each one starts with.
 */
import { test, expect, type Page } from '@playwright/test';

test.use({ viewport: { width: 800, height: 600 } });

async function countFrames(page: Page, ms: number): Promise<number> {
  const read = () => page.evaluate(() => (window as unknown as { __frames: number }).__frames);
  const before = await read();
  await page.waitForTimeout(ms);
  return (await read()) - before;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const counter = window as unknown as { __frames: number };
    counter.__frames = 0;
    const clear = WebGL2RenderingContext.prototype.clear;
    WebGL2RenderingContext.prototype.clear = function (mask: number) {
      if (mask & this.COLOR_BUFFER_BIT) counter.__frames++;
      clear.call(this, mask);
    };
  });
  // No live data, so nothing but the test itself changes the picture.
  await page.route('**/socket.io/**', (route) => route.abort());
});

test('globe stops redrawing when idle with reduced motion', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });

  // Connection retries update the store now and then, so allow a few frames.
  await expect.poll(() => countFrames(page, 3000), { timeout: 45_000 }).toBeLessThan(10);

  // Zooming is a change, so it must be drawn.
  const before = await page.evaluate(() => (window as unknown as { __frames: number }).__frames);
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 200);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __frames: number }).__frames), {
      timeout: 30_000,
    })
    .toBeGreaterThan(before);
});

test('globe keeps redrawing without reduced motion', async ({ page }) => {
  test.slow();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => countFrames(page, 3000), { timeout: 45_000 }).toBeGreaterThan(5);
});
