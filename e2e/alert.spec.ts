/**
 * Alert mode (#396, #397): the globe brings the event to the centre of the screen, the card stays
 * on screen in both orientations, and the globe returns to exactly where it was.
 */
import { test, expect, type Page } from '@playwright/test';
import { prepareEventFreeze } from './freezeEvents';

test.use({ contextOptions: { reducedMotion: 'reduce' } });

async function drill(page: Page): Promise<void> {
  await page.getByRole('button', { name: /settings/i }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'RUN ALERT DRILL' }).click();
}

/** Small greyscale copy of the globe's canvas, without the clocks and tickers around it. */
function globePixels(page: Page): Promise<number[]> {
  return page.evaluate(async () => {
    const path = '/src/renderer/components/Globe/frameLoop.ts';
    const { requestGlobeFrame } = await import(/* @vite-ignore */ path);
    const canvas = document.querySelector('canvas')!;
    const size = 96;
    const copy = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const context = copy.getContext('2d')!;
    requestGlobeFrame(4);
    // Registered after the globe's own callback, so it reads the frame that was just drawn.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    context.drawImage(canvas, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    return Array.from({ length: size * size }, (_, i) => data[i * 4 + 1]);
  });
}

const difference = (a: number[], b: number[]) =>
  a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 720, height: 560 },
]) {
  test.describe(`alert ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('drill takes over, stays on screen, and gives everything back', async ({ page }) => {
      test.slow();
      await page.route('**/api/status', (route) =>
        route.fulfill({ json: { status: 'ready', collectors: [] } })
      );
      const freezeEvents = await prepareEventFreeze(page);
      await page.goto('/');
      await expect(page.getByTestId('connection-status')).toHaveText('LIVE', { timeout: 30_000 });
      freezeEvents();
      // Taking hold of the globe ends the start view, which would otherwise time out mid-test.
      await page.locator('.cursor-grab').dispatchEvent('pointerdown');
      await page.waitForTimeout(1500);
      const before = await globePixels(page);
      // Guards against comparing blank frames.
      expect(Math.max(...before)).toBeGreaterThan(50);

      await drill(page);
      const card = page.locator('.ob-alert-card');
      await expect(card).toBeVisible();
      await expect(card).toContainText('NOT A REAL EVENT');
      const box = (await card.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      const marker = (await page.locator('.ob-alert-reticle').boundingBox())!;
      const covers =
        box.x < marker.x && marker.x < box.x + box.width && marker.y < box.y + box.height;
      expect(covers).toBe(false);
      await expect(page.getByTestId('status-panel')).toHaveCSS('filter', 'opacity(0.3)');
      expect(difference(await globePixels(page), before)).toBeGreaterThan(1);

      await page.keyboard.press('Escape');
      await expect(card).toBeHidden();
      await expect(page.getByTestId('status-panel')).toHaveCSS('filter', 'none');
      expect(difference(await globePixels(page), before)).toBeLessThan(0.2);
    });
  });
}
