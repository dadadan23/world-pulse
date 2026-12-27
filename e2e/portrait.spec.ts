/**
 * Portrait layout: the header never covers the widget row (#546), and the callout is readable for
 * every featured event on the near side of the globe (#547).
 */
import { test, expect, type Page } from '@playwright/test';

const STORE = '/src/renderer/store/useAppStore.ts';
const SETTINGS = '/src/renderer/store/useSettingsStore.ts';

const FAILING = Array.from({ length: 10 }, (_, i) => ({
  name: `Source with a long name ${i}`,
  type: 'news',
  status: 'degraded',
  errorCount: 3,
  lastFetchAt: Date.now(),
  isStale: false,
}));

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

async function boxes(page: Page, selector: string): Promise<Box[]> {
  const all = await page.locator(selector).all();
  const found = await Promise.all(all.map((node) => node.boundingBox()));
  return found.filter((box): box is Box => box !== null && box.width > 0 && box.height > 0);
}

async function open(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('connection-status')).toHaveText('LIVE', { timeout: 30_000 });
}

for (const viewport of [
  { width: 768, height: 1024 },
  { width: 1024, height: 1366 },
]) {
  test.describe(`portrait ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    for (const [name, collectors] of [
      ['as reported', null],
      ['at its longest', FAILING],
    ] as const) {
      test(`header panels clear the widget row, source list ${name}`, async ({ page }) => {
        test.slow();
        if (collectors) {
          await page.route('**/api/status', (route) =>
            route.fulfill({ json: { status: 'degraded', collectors } })
          );
        }
        await open(page);
        if (collectors) await expect(page.getByText(/LONG NAME 9/)).toBeVisible();

        const band = (await boxes(page, '.ob-portrait-header > .overflow-x-auto'))[0];
        expect(band.height).toBeGreaterThan(100);
        const panels = await boxes(page, '.ob-portrait-header-row > *');
        expect(panels).toHaveLength(2);
        for (const panel of panels) expect(overlaps(panel, band)).toBe(false);
      });
    }

    test('the callout is readable wherever the featured event is', async ({ page }) => {
      test.slow();
      // Reduced motion turns the globe to the event at once and then holds it there.
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page);
      await page.evaluate(async (path) => {
        const { useSettingsStore } = await import(path);
        useSettingsStore.setState({
          modeOverrides: { callouts: true },
          mutedEventTypes: [],
          // Not every Showtime scene has callouts.
          showtimeAuto: false,
        });
      }, SETTINGS);

      // The camera sees latitudes from about 59S to 76N at the facing longitude.
      for (const [lat, lon] of [
        [0, 0],
        [38, 142],
        [62, -150],
        [72, 20],
        [-33, 151],
        [-55, -30],
      ]) {
        await page.evaluate(
          async ({ path, lat, lon }) => {
            const { useAppStore } = await import(path);
            useAppStore.getState().setFeaturedEvent({
              id: `test-${lat}-${lon}`,
              timestamp: Date.now(),
              type: 'earthquake',
              source: 'test',
              location: { lat, lon },
              severity: 6,
              title: 'Test quake',
              data: { magnitude: 6, depth: 10 },
            });
          },
          { path: STORE, lat, lon }
        );
        const readout = page.locator('.ob-callout-box');
        const latText = `${Math.abs(lat).toFixed(1)}${lat < 0 ? 'S' : 'N'}`;
        await expect(readout, `event at ${lat}, ${lon}`).toContainText(latText);
        await expect(readout, `event at ${lat}, ${lon}`).toBeVisible({ timeout: 10_000 });
        const box = (await readout.boundingBox())!;
        for (const panel of await boxes(page, '.ob-hud-panel, .ob-deck')) {
          expect(overlaps(panel, box), `event at ${lat}, ${lon}`).toBe(false);
        }
      }
    });
  });
}
