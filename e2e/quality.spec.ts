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
    // CI draws the globe in software, so the page can take well over 5 s to answer.
    test.slow();
    await page.goto(`/?tier=${tier}`);
    const canvas = page.locator('canvas').first();
    await expect(canvas).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(() => canvas.evaluate((el: HTMLCanvasElement) => el.width / el.clientWidth), {
        timeout: 30_000,
      })
      .toBe(cap);
  });
}

test('the quality choice in settings survives a reload', async ({ page }) => {
  test.slow();
  await page.goto('/?tier=recommended');
  await page.getByRole('button', { name: /settings/i }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'LITE', exact: true }).click();
  await expect(page.getByText(/NOW: REDUCED/)).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: /settings/i }).click({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'LITE', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  );
});
