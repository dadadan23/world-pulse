/**
 * Short stand-in for the 7-day unattended run (PRD section 5): the real server and the built page,
 * fed days of synthetic updates in minutes. It finds leaks that grow with the number of updates.
 * It cannot find ones that grow with real time, or faults in live feeds, Electron or a real GPU.
 */
import { fork } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Browser } from '@playwright/test';
import { launchBrowser } from './browser';
import { measureGrowth, MEMORY_NOISE_MIB, NODE_NOISE, type Growth } from './growth';
import { installScaledClock } from './scaledClock';
import type { SoakCommand, SoakReply } from './soakServer';
import { TICK_MS, TICKS_PER_DAY } from './traffic';

export interface SoakResult {
  simulatedDays: number;
  realMinutes: number;
  updates: number;
  /** Crashes, reloads and uncaught errors. */
  faults: string[];
  /** JavaScript heap only: not graphics memory. */
  page: Growth;
  server: Growth;
  domNodes: Growth;
  samples: { pageMiB: number; serverMiB: number; domNodes: number }[];
}

const SAMPLES = 12;
/** Fast enough for a pull request; the software renderer in CI keeps up with it. */
const EVERY_MS = 15;
const CATCH_UP_MS = 60_000;
/** Longest wait for a reply, on top of the time that sending the updates should take. */
const REPLY_MS = 60_000;
const MIB = 1024 * 1024;

export async function runSoak(simulatedDays: number): Promise<SoakResult> {
  const began = Date.now();
  const clock = { start: began, speed: TICK_MS / EVERY_MS };
  const folder = mkdtempSync(path.join(tmpdir(), 'world-pulse-soak-'));
  const faults: string[] = [];
  let finished = false;

  const server = fork(
    path.join(import.meta.dirname, 'soakServer.ts'),
    [String(clock.start), String(clock.speed), path.join(folder, 'history.db')],
    {
      execArgv: ['--expose-gc', '--import', 'tsx'],
      env: { ...process.env, NODE_ENV: 'production' },
    }
  );
  const stopped = new Promise<never>((_, reject) => {
    server.once('error', reject);
    server.once('exit', (code, signal) => {
      if (!finished) reject(new Error(`The server stopped (${signal ?? `exit code ${code}`})`));
    });
  });
  // Handled by whichever call is waiting; this only silences the moments when none is.
  stopped.catch(() => {});

  const next = <N extends SoakReply['name']>(name: N, workMs = 0) => {
    let timer: NodeJS.Timeout;
    const late = new Promise<never>((_, reject) => {
      const fail = () => reject(new Error('The server stopped responding'));
      timer = setTimeout(fail, workMs * 4 + REPLY_MS);
    });
    let listener: (message: SoakReply) => void;
    const answer = new Promise<Extract<SoakReply, { name: N }>>((resolve) => {
      listener = (message) => {
        if (message.name === name) resolve(message as Extract<SoakReply, { name: N }>);
      };
      server.on('message', listener);
    });
    return Promise.race([answer, stopped, late]).finally(() => {
      clearTimeout(timer);
      server.off('message', listener);
    });
  };
  const ask = <N extends SoakReply['name']>(command: SoakCommand, name: N) => {
    const answer = next(name, command.name === 'send' ? command.ticks * command.everyMs : 0);
    server.send(command);
    return answer;
  };

  let browser: Browser | undefined;
  try {
    const ready = next('ready');
    ready.catch(() => {});
    browser = await launchBrowser();
    const { port } = await ready;
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    let received = 0;
    let loads = 0;
    let crashed = false;
    page.on('console', (message) => {
      if (/^\[Socket\] Received \d+ new events/.test(message.text())) received++;
    });
    page.on('pageerror', (error) => faults.push(`Page error: ${error.message}`));
    page.on('crash', () => {
      crashed = true;
      faults.push('The page crashed');
    });
    page.on('load', () => {
      if (++loads > 1) faults.push('The page reloaded');
    });
    // tsx compiles with esbuild, which wraps functions in a `__name` helper the page doesn't have.
    await page.addInitScript({ content: 'globalThis.__name = (fn) => fn;' });
    await page.addInitScript(installScaledClock, clock);
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForSelector('canvas');
    const devtools = await page.context().newCDPSession(page);
    await devtools.send('Performance.enable');

    const samples: SoakResult['samples'] = [];
    const ticks = Math.max(1, Math.round((simulatedDays * TICKS_PER_DAY) / SAMPLES));
    let updates = 0;
    for (let i = 0; i < SAMPLES && !crashed; i++) {
      updates += (await ask({ name: 'send', ticks, everyMs: EVERY_MS }, 'sent')).updates;
      // Updates still waiting in the page would look like growth.
      const deadline = Date.now() + CATCH_UP_MS;
      while (received < updates && !crashed && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      if (crashed) break;
      if (received < updates) {
        throw new Error(`The page handled ${received} of ${updates} updates and fell behind`);
      }
      await devtools.send('HeapProfiler.collectGarbage');
      const { metrics } = await devtools.send('Performance.getMetrics');
      const metric = (name: string) => metrics.find((entry) => entry.name === name)?.value ?? NaN;
      const measured = await ask({ name: 'measure' }, 'measured');
      if (!measured.historyOk) faults.push('Event history became unavailable');
      samples.push({
        pageMiB: metric('JSHeapUsedSize') / MIB,
        serverMiB: measured.heapBytes / MIB,
        domNodes: metric('Nodes'),
      });
      console.warn(
        `[soak] ${i + 1}/${SAMPLES}: page ${samples[i].pageMiB.toFixed(1)} MiB, ` +
          `server ${samples[i].serverMiB.toFixed(1)} MiB, ${samples[i].domNodes} DOM nodes`
      );
    }
    if (crashed) throw new Error('The page crashed');

    const growthOf = (key: keyof (typeof samples)[number], noise: number) =>
      measureGrowth(
        samples.map((sample) => sample[key]),
        noise
      );
    return {
      simulatedDays: (SAMPLES * ticks) / TICKS_PER_DAY,
      realMinutes: (Date.now() - began) / 60_000,
      updates,
      faults: [...new Set(faults)],
      page: growthOf('pageMiB', MEMORY_NOISE_MIB),
      server: growthOf('serverMiB', MEMORY_NOISE_MIB),
      domNodes: growthOf('domNodes', NODE_NOISE),
      samples,
    };
  } finally {
    finished = true;
    await browser?.close().catch(() => {});
    server.kill();
    rmSync(folder, { recursive: true, force: true });
  }
}
