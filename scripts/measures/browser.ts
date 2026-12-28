import { chromium, type Browser } from '@playwright/test';

/** Chromium with a software renderer. `CHROME_PATH` overrides the one Playwright installed. */
export function launchBrowser(): Promise<Browser> {
  return chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
}
