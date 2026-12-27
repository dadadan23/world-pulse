/**
 * #559: the globe starts at the viewer's part of the world, holds still there, and then turns to
 * the featured event. India is far from every bundled historical site and US volcano.
 */
import { test, expect, type Page } from '@playwright/test';
import { prepareEventFreeze } from './freezeEvents';

test.use({
  viewport: { width: 800, height: 600 },
  timezoneId: 'Asia/Kolkata',
  contextOptions: { reducedMotion: 'reduce' },
});

/** Small greyscale copy of the globe's canvas. */
function globePixels(page: Page): Promise<number[]> {
  return page.evaluate(async () => {
    const path = '/src/renderer/components/Globe/frameLoop.ts';
    const { requestGlobeFrame } = await import(/* @vite-ignore */ path);
    const canvas = document.querySelector('canvas')!;
    const size = 96;
    const copy = Object.assign(document.createElement('canvas'), { width: size, height: size });
    const context = copy.getContext('2d')!;
    requestGlobeFrame(4);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    context.drawImage(canvas, 0, 0, size, size);
    const { data } = context.getImageData(0, 0, size, size);
    return Array.from({ length: size * size }, (_, i) => data[i * 4 + 1]);
  });
}

const difference = (a: number[], b: number[]) =>
  a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;

test('holds the start view, then turns to the featured event', async ({ page }) => {
  test.slow();
  const freezeEvents = await prepareEventFreeze(page);
  await page.goto('/');
  await expect(page.getByTestId('connection-status')).toHaveText('LIVE', { timeout: 30_000 });
  freezeEvents();
  await page.waitForTimeout(3000);
  const start = await globePixels(page);
  expect(Math.max(...start)).toBeGreaterThan(50);

  await page.waitForTimeout(3000);
  expect(difference(await globePixels(page), start)).toBeLessThan(0.5);

  await expect
    .poll(async () => difference(await globePixels(page), start), { timeout: 30_000 })
    .toBeGreaterThan(1);
});
