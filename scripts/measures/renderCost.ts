/**
 * What the globe asks of the graphics hardware. Frame rate needs a real display (#434, #540), but
 * these counts are the same on any machine, and SPEC-384 section 3 sets ceilings for them.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { launchBrowser } from './browser';

export interface RenderCost {
  drawCalls: number;
  triangles: number;
  shaderPrograms: number;
  textureMiB: number;
}

/** Full quality, 50 markers. The draw call ceiling is the one that applies since #432. */
export const RENDER_CEILINGS: RenderCost = {
  drawCalls: 120,
  triangles: 100_000,
  shaderPrograms: 16,
  textureMiB: 96,
};

const PORT = 3917;
const WARM_UP_MS = 4000;
const SAMPLE_MS = 5000;
const root = path.resolve(import.meta.dirname, '../..');

interface ProbeSummary {
  contextsDrawing: number;
  drawCallsPerFrame: number;
  trianglesPerFrame: number;
  programsCreated: number;
  textureUploadMiB: number;
}

interface ProbeWindow {
  __wpPerf: { start(): void; stop(): { summary: ProbeSummary } };
}

export async function measureRenderCost(): Promise<RenderCost> {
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
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      await page.addInitScript({
        content: readFileSync(path.join(root, 'scripts/perf/probe.js'), 'utf8'),
      });
      // A software renderer would otherwise start at Lite quality, which has lower ceilings.
      await page.goto(`http://127.0.0.1:${PORT}/?tier=recommended`);
      await page.waitForSelector('canvas');
      await page.waitForTimeout(WARM_UP_MS);
      await page.evaluate(() => (window as unknown as ProbeWindow).__wpPerf.start());
      await page.waitForTimeout(SAMPLE_MS);
      const { summary } = await page.evaluate(() =>
        (window as unknown as ProbeWindow).__wpPerf.stop()
      );
      if (summary.contextsDrawing !== 1) {
        throw new Error(`Expected one drawing canvas, found ${summary.contextsDrawing}`);
      }
      return {
        drawCalls: Math.round(summary.drawCallsPerFrame),
        triangles: Math.round(summary.trianglesPerFrame),
        shaderPrograms: summary.programsCreated,
        textureMiB: summary.textureUploadMiB,
      };
    } finally {
      await browser.close();
    }
  } finally {
    server.kill();
  }
}
