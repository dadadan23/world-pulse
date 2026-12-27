/**
 * Mode Deck when somebody is there and when nobody is (#375 to #383): hold to preview, scenes,
 * the idle strip and Showtime, in a real browser with real pointer, focus and layout behaviour.
 */
import { test, expect, type Page } from '@playwright/test';

const SETTINGS = '/src/renderer/store/useSettingsStore.ts';

const deck = (page: Page) => page.getByRole('toolbar', { name: 'Display modes' });
const control = (page: Page, name: RegExp) => deck(page).getByRole('button', { name });

async function open(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('connection-status')).toHaveText('LIVE', { timeout: 30_000 });
}

/** Shorter waits than the settings offer, so that the test does not take minutes. */
async function configure(page: Page, settings: Record<string, unknown>): Promise<void> {
  await page.evaluate(
    async ({ path, settings }) => {
      const { useSettingsStore } = await import(path);
      useSettingsStore.setState(settings);
    },
    { path: SETTINGS, settings }
  );
}

test.use({ contextOptions: { reducedMotion: 'reduce' } });

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 768, height: 1024 },
  { width: 720, height: 560 },
]) {
  test.describe(`mode deck ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test('open deck stays clear of the panels and the ticker', async ({ page }) => {
      test.slow();
      await open(page);
      await configure(page, { deckIdleSeconds: 0, showtimeAuto: false });
      await page.keyboard.press('w');
      await expect(control(page, /^Analyst/)).toHaveAttribute('aria-pressed', 'true');
      await expect(control(page, /^Showtime/)).toBeVisible();
      // Its panel is the tallest in the right column.
      await page.keyboard.press('8');
      await expect(page.getByTestId('space-weather')).toBeVisible();

      const covered = await page.evaluate(() => {
        const visible = (rect: DOMRect) => rect.width > 0 && rect.height > 0;
        const buttons = Array.from(document.querySelectorAll('.ob-deck button'), (node) =>
          node.getBoundingClientRect()
        );
        const panels = Array.from(
          document.querySelectorAll('.ob-hud-panel, .ob-side-column, [data-callout-avoid]')
        ).filter(
          // Widgets in a side column scroll inside it, so only the column itself counts.
          (node) =>
            !node.closest('[role="dialog"], [aria-hidden="true"]') &&
            !node.parentElement?.closest('.ob-side-column')
        );
        return panels
          .filter((panel) => {
            const a = panel.getBoundingClientRect();
            return (
              visible(a) &&
              a.right > 0 &&
              a.left < innerWidth &&
              buttons.some(
                (b) =>
                  a.left < b.right - 1 &&
                  b.left < a.right - 1 &&
                  a.top < b.bottom - 1 &&
                  b.top < a.bottom - 1
              )
            );
          })
          .map((panel) => `${panel.className} ${panel.textContent?.slice(0, 40)}`);
      });
      expect(covered).toEqual([]);
    });
  });
}

test('holding a chip previews the mode, and moving off it reverts', async ({ page }) => {
  test.slow();
  await open(page);
  // A slow page load can outlast the idle delay, and a collapsed deck ignores the pointer.
  await configure(page, { deckIdleSeconds: 0, showtimeAuto: false });
  const chip = control(page, /^Terminator/);
  await chip.hover();
  await page.mouse.down();
  await expect(chip).toHaveAttribute('data-peeking', 'true');
  await page.mouse.move(5, 5);
  await expect(chip).not.toHaveAttribute('data-peeking');
  await page.mouse.up();
  await expect(chip).toHaveAttribute('aria-pressed', 'false');

  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
});

test('a mode without its API key stays off and says which key it needs', async ({ page }) => {
  // The test server may or may not have a key, so the answer is fixed here.
  await page.route('**/api/status', async (route) => {
    const response = await route.fetch();
    const status = await response.json();
    for (const source of status.collectors) {
      if (source.name === 'NASA Wildfires') {
        Object.assign(source, { status: 'unconfigured', isEnabled: false });
      }
    }
    await route.fulfill({ response, json: status });
  });
  await open(page);
  await configure(page, { deckIdleSeconds: 0, showtimeAuto: false });
  const chip = control(page, /^Fires/);
  await expect(chip).toContainText('NO KEY');
  await page.keyboard.press('9');
  await expect(page.getByTestId('mode-toast')).toContainText('FIRMS_MAP_KEY');
  await expect(chip).toHaveAttribute('aria-pressed', 'false');
});

test('left alone it collapses, runs Showtime, and gives everything back on a key', async ({
  page,
}) => {
  test.slow();
  await open(page);
  // The keyboard is in the deck, so it stays open.
  await configure(page, { deckIdleSeconds: 1 });
  await page.keyboard.press('ArrowRight');
  await expect(control(page, /^Terminator/)).toBeFocused();
  await page.waitForTimeout(2500);
  await expect(deck(page)).not.toHaveAttribute('data-idle');

  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await expect(deck(page)).toHaveAttribute('data-idle', 'true');
  expect((await deck(page).boundingBox())!.height).toBeLessThan(40);

  await configure(page, { showtimeIdleSeconds: 1, showtimeCycleSeconds: 2 });
  await expect(page.getByTestId('showtime-progress')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('mode-toast')).toContainText('Analyst', { timeout: 10_000 });

  await configure(page, { showtimeIdleSeconds: 900 });
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('showtime-progress')).toBeHidden();
  await expect(deck(page)).not.toHaveAttribute('data-idle');
  await expect(control(page, /^Terminator/)).toHaveAttribute('aria-pressed', 'false');
  await expect(control(page, /^Grid/)).toHaveAttribute('aria-pressed', 'true');
});
