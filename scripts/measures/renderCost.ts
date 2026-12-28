/**
 * What the globe asks of the graphics hardware. Frame rate needs a real display (#434, #540), but
 * these counts are the same on any machine, and SPEC-384 section 3 sets ceilings for them.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Browser } from '@playwright/test';
import { launchBrowser } from './browser';

export interface RenderCost {
  drawCalls: number;
  triangles: number;
  shaderPrograms: number;
  /** Textures in memory: allocated and not deleted. */
  textureMiB: number;
  /** Full-screen post-processing passes. */
  postPasses: number;
}

export type Quality = 'full' | 'lite';

/** With 50 markers. The Full draw call ceiling is the one that applies since #432. */
export const RENDER_CEILINGS: Record<Quality, RenderCost> = {
  full: { drawCalls: 120, triangles: 100_000, shaderPrograms: 16, textureMiB: 96, postPasses: 4 },
  lite: { drawCalls: 80, triangles: 60_000, shaderPrograms: 12, textureMiB: 64, postPasses: 0 },
};

export interface RenderCosts {
  costs: Record<Quality, RenderCost>;
  /** All textures ever allocated, deleted ones included. Far above `textureMiB` means churn. */
  textureUploadMiB: Record<Quality, number>;
}

/** Display tier that starts at each quality. CI has no GPU, so detection would always say Lite. */
const TIER: Record<Quality, string> = { full: 'recommended', lite: 'floor' };

const PORT = 3917;
const WARM_UP_MS = 4000;
const SAMPLE_MS = 5000;
const root = path.resolve(import.meta.dirname, '../..');

interface ProbeSummary {
  contextsDrawing: number;
  drawCallsPerFrame: number;
  trianglesPerFrame: number;
  programsCreated: number;
  textureLiveMiB: number;
  textureUploadMiB: number;
  postPassesPerFrame: number;
}

interface ProbeWindow {
  __wpPerf: { start(): void; stop(): { summary: ProbeSummary } };
}

async function measureAt(browser: Browser, quality: Quality): Promise<ProbeSummary> {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  try {
    await page.addInitScript({
      content: readFileSync(path.join(root, 'scripts/perf/probe.js'), 'utf8'),
    });
    await page.goto(`http://127.0.0.1:${PORT}/?tier=${TIER[quality]}`);
    await page.waitForSelector('canvas');
    await page.waitForTimeout(WARM_UP_MS);
    await page.evaluate(() => (window as unknown as ProbeWindow).__wpPerf.start());
    await page.waitForTimeout(SAMPLE_MS);
    const { summary } = await page.evaluate(() =>
      (window as unknown as ProbeWindow).__wpPerf.stop()
    );
    if (summary.contextsDrawing !== 1) {
      throw new Error(
        `Expected one drawing canvas at ${quality} quality, found ${summary.contextsDrawing}`
      );
    }
    return summary;
  } finally {
    await page.close();
  }
}

const toCost = (summary: ProbeSummary): RenderCost => ({
  drawCalls: Math.round(summary.drawCallsPerFrame),
  triangles: Math.round(summary.trianglesPerFrame),
  shaderPrograms: summary.programsCreated,
  textureMiB: summary.textureLiveMiB,
  postPasses: Math.round(summary.postPassesPerFrame),
});

export async function measureRenderCost(): Promise<RenderCosts> {
  const server = spawn(
    process.execPath,
    [
      path.join(root, 'scripts/perf/mock-server.mjs'),
      ...['--port', String(PORT), '--markers', '50', '--static', path.join(root, 'dist/renderer')],
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  try {
    await new Promise<void>((resolve, reject) => {
      let output = '';
      server.stderr.on('data', (chunk) => {
        output += chunk;
        if (output.includes('listening')) resolve();
      });
      server.once('error', reject);
      server.once('exit', () => reject(new Error(`The mock server stopped: ${output.trim()}`)));
    });
    const browser = await launchBrowser();
    try {
      const full = await measureAt(browser, 'full');
      const lite = await measureAt(browser, 'lite');
      return {
        costs: { full: toCost(full), lite: toCost(lite) },
        textureUploadMiB: { full: full.textureUploadMiB, lite: lite.textureUploadMiB },
      };
    } finally {
      await browser.close();
    }
  } finally {
    server.kill();
  }
}
