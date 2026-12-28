/**
 * Writes the success measures report. See docs/measures/README.md.
 *
 * Usage: npm run measures -- [--kind pr|release] [--days 1] [--out measures-report]
 *
 * Needs `npm run build:renderer` first. GITHUB_TOKEN, GITHUB_REPOSITORY and MEASURES_COMMIT are
 * needed for the quality gate row. Exits with 0 whatever the results are: it reports, it never
 * blocks. The one exception is rendering work that could not be counted, which exits with 1 after
 * the report is written. The workflow shows that step as failed and carries on.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { measureAlertLoad } from './alertLoad';
import { readQualityGate, type QualityGate } from './checks';
import { measureRenderCost } from './renderCost';
import { renderReport, type Measured, type ReportInput } from './report';
import { readResults } from './results';
import { runSoak } from './soak';

const root = path.resolve(import.meta.dirname, '../..');
const { values } = parseArgs({
  options: {
    kind: { type: 'string', default: 'pr' },
    days: { type: 'string', default: '1' },
    out: { type: 'string', default: 'measures-report' },
  },
});
const { kind } = values;
const days = Number(values.days);
if (kind !== 'pr' && kind !== 'release') throw new Error('--kind must be pr or release');
if (!(days > 0)) throw new Error('--days must be a positive number');

async function attempt<T>(name: string, measure: () => Promise<T>): Promise<Measured<T>> {
  try {
    return { value: await measure() };
  } catch (error) {
    console.error(`[measures] ${name} failed:`, error);
    const message = error instanceof Error ? error.message : String(error);
    return { unavailable: message.split('\n')[0] };
  }
}

function checkQualityGate(commit: string): Promise<QualityGate> {
  const { GITHUB_TOKEN: token, GITHUB_REPOSITORY: repository } = process.env;
  if (!token || !repository) throw new Error('Check results are only available on GitHub.');
  return readQualityGate(repository, commit, token);
}

const commit =
  process.env.MEASURES_COMMIT ||
  execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
const { version } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));

const results = await attempt('Recorded results', async () =>
  readResults(path.join(root, 'docs/measures/results.json'))
);

// The two browser measurements run one after the other, so that they don't slow each other down.
const [alertLoad, { renderCost, soak }] = await Promise.all([
  attempt('Alert load', measureAlertLoad),
  (async () => ({
    renderCost: await attempt('Rendering work', measureRenderCost),
    soak: await attempt('Simulated run', () => runSoak(days)),
  }))(),
]);
// Read last: right after a merge, the checks of a release commit finish during the simulated run.
const gate = await attempt('Quality gate', async () => checkQualityGate(commit));

const input: ReportInput = {
  kind,
  version,
  commit,
  gate,
  renderCost,
  soak,
  alertLoad,
  results,
};
const report = renderReport(input);
mkdirSync(values.out, { recursive: true });
writeFileSync(path.join(values.out, 'success-measures.md'), report);
writeFileSync(path.join(values.out, 'success-measures.json'), JSON.stringify(input, null, 2));
process.stdout.write(report);
if ('unavailable' in renderCost) process.exitCode = 1;
