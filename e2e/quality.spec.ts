/**
 * SPEC-384 AC 1: the display tier caps the globe canvas pixel ratio, even on a 2x screen.
 */
import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });

for (const [tier, cap] of [
  ['floor', 1],
  ['recommended', 1.5],
] as const) {
  test(`${tier} tier renders at a pixel ratio of at most ${cap}`, async ({ page }) => {
    await page.goto(`/?tier=${tier}`);
    const canvas = page.locator('canvas').first();
    await expect
      .poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width / el.clientWidth))
      .toBe(cap);
  });
}
