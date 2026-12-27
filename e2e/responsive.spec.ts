/**
 * Cross-viewport validation pass - Issue #238
 *
 * Validates the responsive layout (DESIGN.md "Responsive Layout" addendum,
 * implemented for #236/#237) across the three deployment surfaces named in
 * project scope: TV/large monitor (landscape), iPad portrait, iPad landscape.
 *
 * For each viewport, asserts: no clipped/overlapping HUD elements, the globe
 * canvas is present and correctly sized, the ticker is visible, no document
 * scrollbar is introduced, and the Oblivion styling (corner-tick panels,
 * JetBrains Mono) is intact.
 *
 * Run: npm run test:e2e
 */

import { test, expect, type Page } from '@playwright/test';

const CONNECT_TIMEOUT_MS = 20_000;

const VIEWPORTS = [
  { name: 'TV / large monitor landscape (16:9)', width: 1920, height: 1080 },
  { name: 'iPad portrait', width: 768, height: 1024 },
  { name: 'iPad landscape', width: 1024, height: 768 },
];

async function waitForConnected(page: Page) {
  await expect(page.getByTestId('connection-status')).toHaveText('LIVE', {
    timeout: CONNECT_TIMEOUT_MS,
  });
}

// These tests measure the open deck one button at a time, so it must not collapse half way.
test.beforeEach(({ page }) =>
  page.addInitScript(() =>
    localStorage.setItem(
      'world-pulse-settings',
      JSON.stringify({ state: { deckIdleSeconds: 0, showtimeAuto: false }, version: 0 })
    )
  )
);

test('Tailwind spacing classes take effect (#554)', async ({ page }) => {
  await page.goto('/');
  await waitForConnected(page);
  // px-4 on the ticker's label
  await expect(page.getByText('LIVE FEED').locator('..')).toHaveCSS('padding-left', '16px');
});

test.describe('Responsive layout - narrow landscape window', () => {
  test.use({ viewport: { width: 720, height: 560 } });

  test('mode deck stays on screen, clear of the ticker and side columns', async ({ page }) => {
    await page.goto('/');
    await waitForConnected(page);
    const ticker = (await page.getByText('LIVE FEED').boundingBox())!;
    const columns = await page.locator('.ob-side-column').all();
    // The right column has no height at this size, with or without the deck, so nothing can cover it.
    const columnBoxes = (
      await Promise.all(columns.map(async (c) => (await c.boundingBox())!))
    ).filter((box) => box.height > 0);
    expect(columnBoxes.length).toBeGreaterThan(0);
    const chips = await page
      .getByRole('toolbar', { name: 'Display modes' })
      .getByRole('button')
      .all();

    for (const chip of chips) {
      const box = (await chip.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(720);
      expect(box.y + box.height).toBeLessThanOrEqual(ticker.y);
      for (const column of columnBoxes) {
        const overlaps =
          box.x < column.x + column.width &&
          column.x < box.x + box.width &&
          box.y < column.y + column.height &&
          column.y < box.y + box.height;
        expect(overlaps).toBe(false);
      }
    }
  });
});

for (const viewport of VIEWPORTS) {
  test.describe(`Responsive layout - ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test.beforeEach(async ({ page }) => {
      await page.goto('/');
      await waitForConnected(page);
    });

    test('renders the globe canvas at the viewport size, with no clipping', async ({ page }) => {
      const canvas = page.locator('canvas').first();
      await expect(canvas).toBeVisible();

      const box = await canvas.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeGreaterThan(0);
      expect(box!.height).toBeGreaterThan(0);
      // Globe fills the viewport (Design Principle #1: "the globe is the hero")
      expect(box!.width).toBeCloseTo(viewport.width, -1);
      expect(box!.height).toBeCloseTo(viewport.height, -1);
    });

    test('HUD columns and ticker are visible and do not overlap each other', async ({ page }) => {
      await expect(page.getByText('WORLD PULSE')).toBeVisible();
      await expect(page.getByText('◆ GEOLOGIC PULSE', { exact: false })).toBeVisible();
      await expect(page.getByText('◆ NIGHT SKY', { exact: false })).toBeVisible();

      const ticker = page.getByText('LIVE FEED');
      await expect(ticker).toBeVisible();

      const geologicBox = await page
        .getByText('◆ GEOLOGIC PULSE', { exact: false })
        .first()
        .boundingBox();
      const tickerBox = await ticker.boundingBox();
      expect(geologicBox).not.toBeNull();
      expect(tickerBox).not.toBeNull();

      // The bottom ticker sits below the left-column widgets, never overlapping them.
      expect(tickerBox!.y).toBeGreaterThanOrEqual(geologicBox!.y + geologicBox!.height);
    });

    test('mode deck stays on screen, clear of the ticker and side panels', async ({ page }) => {
      const deck = page.getByRole('toolbar', { name: 'Display modes' });
      await expect(deck).toBeVisible();
      const ticker = (await page.getByText('LIVE FEED').boundingBox())!;
      const chips = await deck.getByRole('button').all();
      const boxes = await Promise.all(chips.map(async (c) => (await c.boundingBox())!));
      const panels = await page.locator('.ob-hud-panel').all();
      const panelBoxes = (await Promise.all(panels.map((p) => p.boundingBox()))).filter(Boolean);

      for (const box of boxes) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.y + box.height).toBeLessThanOrEqual(ticker.y);
        for (const panel of panelBoxes) {
          const overlaps =
            box.x < panel!.x + panel!.width &&
            panel!.x < box.x + box.width &&
            box.y < panel!.y + panel!.height &&
            panel!.y < box.y + box.height;
          expect(overlaps).toBe(false);
        }
      }
    });

    test('status panel does not cover the left column', async ({ page }) => {
      test.skip(viewport.height > viewport.width, 'portrait has no left-hand column');
      const panel = (await page.getByTestId('status-panel').boundingBox())!;
      const column = (await page.locator('.ob-side-column').first().boundingBox())!;
      expect(panel.y + panel.height).toBeLessThanOrEqual(column.y);
    });

    test('data sources panel does not cover the right column', async ({ page }) => {
      test.skip(viewport.height > viewport.width, 'portrait has no right-hand column');
      await page.goto('/');
      await waitForConnected(page);
      const sources = page.locator('.ob-sources');
      await expect(sources.getByText('USGS EARTHQUAKES')).toBeVisible();
      const top = (await sources.boundingBox())!;
      const column = (await page.locator('.ob-side-column').last().boundingBox())!;
      expect(top.y + top.height).toBeLessThanOrEqual(column.y);
    });

    test('introduces no document-level scrollbar', async ({ page }) => {
      const hasNoOverflow = await page.evaluate(() => {
        const root = document.documentElement;
        return root.scrollWidth <= root.clientWidth && root.scrollHeight <= root.clientHeight;
      });
      expect(hasNoOverflow).toBe(true);
    });

    test('keeps corner-tick panels and JetBrains Mono typography intact', async ({ page }) => {
      const panel = page.locator('.ob-hud-panel').first();
      await expect(panel).toBeVisible();

      const fontFamily = await page
        .getByText('◆ GEOLOGIC PULSE', { exact: false })
        .first()
        .evaluate((el) => getComputedStyle(el).fontFamily);
      expect(fontFamily).toContain('JetBrains Mono');
    });
  });
}
