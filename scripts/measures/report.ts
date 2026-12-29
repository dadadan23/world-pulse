/** Turns measurements into the success measures report. Pure, so every wording can be tested. */
import { ALERT_PERIOD, MAX_ALERTS_PER_WEEK, type AlertLoad } from './alertLoad';
import type { QualityGate } from './checks';
import type { Growth } from './growth';
import { RENDER_CEILINGS, type Quality, type RenderCost, type RenderCosts } from './renderCost';
import type { RecordedMeasure, RecordedResult } from './results';
import type { SoakResult } from './soak';

/** A measurement, or why there is none. */
export type Measured<T> = { value: T } | { unavailable: string };

export interface ReportInput {
  kind: 'pr' | 'release';
  version: string;
  commit: string;
  gate: Measured<QualityGate>;
  renderCost: Measured<RenderCosts>;
  soak: Measured<SoakResult>;
  alertLoad: Measured<AlertLoad>;
  results: Measured<readonly RecordedResult[]>;
}

export type Status = 'met' | 'missed' | 'attention' | 'not-measured';

export interface Row {
  measure: string;
  target: string;
  status: Status;
  detail: string;
}

const LABEL: Record<Status, string> = {
  met: '✅ Met',
  missed: '❌ Missed',
  attention: '⚠️ Look at this',
  'not-measured': '⬜ Not measured',
};

/**
 * What people or real hardware found. It counts for a release only if that version was tested. A
 * pull request changes the app, so there an earlier result is context and never a pass.
 */
function recorded(input: ReportInput, measure: RecordedMeasure): Pick<Row, 'status' | 'detail'> {
  if ('unavailable' in input.results) {
    return {
      status: 'not-measured',
      detail: `Recorded results could not be read: ${input.results.unavailable}.`,
    };
  }
  const last = input.results.value
    .filter((result) => result.measure === measure)
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1);
  if (!last) return { status: 'not-measured', detail: 'Never run.' };
  const outcome = `${last.passed ? 'Passed' : 'Failed'} on ${last.date} with v${last.version}: ${last.note}`;
  if (input.kind === 'release' && last.version === input.version) {
    return { status: last.passed ? 'met' : 'missed', detail: outcome };
  }
  return { status: 'not-measured', detail: `Not run for this version. ${outcome}` };
}

function gateRow(gate: ReportInput['gate']): Pick<Row, 'status' | 'detail'> {
  if ('unavailable' in gate) return { status: 'not-measured', detail: gate.unavailable };
  const { passed, failed, missing } = gate.value;
  if (failed.length > 0) return { status: 'missed', detail: `Failed: ${failed.join(', ')}.` };
  if (missing.length > 0) {
    return { status: 'not-measured', detail: `No result for: ${missing.join(', ')}.` };
  }
  return { status: 'met', detail: `All ${passed.length} checks passed.` };
}

const count = (n: number) => n.toLocaleString('en-US');
const plural = (n: number, noun: string) => `${count(n)} ${noun}${n === 1 ? '' : 's'}`;

/** An automatic check can raise a concern, but passing it never stands in for the real measure. */
function withStandIn(
  row: Pick<Row, 'status' | 'detail'>,
  standIn: { concern: boolean; text: string }
): Pick<Row, 'status' | 'detail'> {
  return {
    status: standIn.concern && row.status !== 'missed' ? 'attention' : row.status,
    detail: `${row.detail} ${standIn.text}`,
  };
}

const COSTS: { key: keyof RenderCost; label: string }[] = [
  { key: 'drawCalls', label: 'Draw calls per frame' },
  { key: 'triangles', label: 'Triangles per frame' },
  { key: 'shaderPrograms', label: 'Shader programs' },
  { key: 'textureMiB', label: 'Textures in memory, MiB' },
  { key: 'postPasses', label: 'Post-processing passes per frame' },
];
const QUALITIES = ['full', 'lite'] as const satisfies readonly Quality[];
const isOver = ({ costs }: RenderCosts, quality: Quality, key: keyof RenderCost) =>
  costs[quality][key] > RENDER_CEILINGS[quality][key];

function renderCostText(cost: ReportInput['renderCost']) {
  if ('unavailable' in cost) {
    // The probe refuses to count a page it can't trust, which is worth a look.
    return { concern: true, text: `Rendering work was not counted: ${cost.unavailable}` };
  }
  const over = QUALITIES.some((quality) =>
    COSTS.some(({ key }) => isOver(cost.value, quality, key))
  );
  return {
    concern: over,
    text: `Rendering work is ${over ? '**over a ceiling**' : 'within its ceilings'} (table below).`,
  };
}

/** Counts that are the same on any machine, for each display quality. */
function renderCostTable(cost: ReportInput['renderCost']): string[] {
  if ('unavailable' in cost) return [];
  const { costs, textureUploadMiB } = cost.value;
  const cellFor = (quality: Quality, key: keyof RenderCost) =>
    `${isOver(cost.value, quality, key) ? '⚠️ ' : ''}${count(costs[quality][key])} of ${count(RENDER_CEILINGS[quality][key])}`;
  return [
    '### Rendering work, 50 events on the globe',
    '',
    '| Count | Full quality | Lite quality |',
    '|---|---|---|',
    ...COSTS.map(
      ({ key, label }) => `| ${label} | ${cellFor('full', key)} | ${cellFor('lite', key)} |`
    ),
    '',
    `Each is "measured of ceiling". Textures ever created, deleted ones included: ` +
      `${count(textureUploadMiB.full)} MiB Full, ${count(textureUploadMiB.lite)} MiB Lite. ` +
      'Frame times are left out, because CI has no graphics hardware.',
    '',
  ];
}

function growthText(name: string, { first, last, growing }: Growth, digits: number, unit = '') {
  return `${name} ${growing ? '**kept growing**' : 'steady'} (${first.toFixed(digits)} to ${last.toFixed(digits)}${unit})`;
}

function soakText(soak: ReportInput['soak']) {
  if ('unavailable' in soak) {
    // A soak that breaks is a finding: the app may have stopped.
    return { concern: true, text: `The simulated run did not finish: ${soak.unavailable}` };
  }
  const { simulatedDays, realMinutes, updates, faults, page, server, domNodes } = soak.value;
  return {
    concern: faults.length > 0 || page.growing || server.growing || domNodes.growing,
    text:
      `Simulated ${plural(Math.round(simulatedDays * 10) / 10, 'day')} of updates ` +
      `(${count(updates)} in ${plural(Math.max(1, Math.round(realMinutes)), 'minute')}): ` +
      `${growthText('page script memory', page, 1, ' MiB')}, ${growthText('server memory', server, 1, ' MiB')}, ` +
      `${growthText('page elements', domNodes, 0)}, ` +
      `${faults.length === 0 ? 'no crashes or errors' : `**${faults.join('; ')}**`}.`,
  };
}

function alertRow(input: ReportInput): Pick<Row, 'status' | 'detail'> {
  const row = recorded(input, 'alert-load');
  const load = input.alertLoad;
  if ('unavailable' in load) {
    return { ...row, detail: `${row.detail} The replay did not run: ${load.unavailable}` };
  }
  const { days, from, alerts, perWeek, busiestDay, quietDays, disasters } = load.value;
  const gdacs = typeof disasters === 'number' ? ` and ${plural(disasters, 'Red GDACS alert')}` : '';
  return {
    status: row.status === 'missed' || perWeek > MAX_ALERTS_PER_WEEK ? 'missed' : 'met',
    detail:
      `**${perWeek.toFixed(1)} alerts a week**: ${plural(alerts, 'alert')} from ` +
      `the real earthquakes${gdacs} of ${days} days from ${from}. At most ${busiestDay.alerts} in a day ` +
      `(${busiestDay.date}), and none on ${plural(quietDays, 'day')}. Geomagnetic storms${gdacs ? '' : ', cyclones, floods'} and volcanoes are not included.` +
      (row.detail === 'Never run.' ? '' : ` ${row.detail}`),
  };
}

export function buildRows(input: ReportInput): Row[] {
  return [
    {
      measure: 'Quality gate',
      target: 'Validation and end-to-end tests pass',
      ...gateRow(input.gate),
    },
    {
      measure: 'Unattended run',
      target: '7 days without a restart or growing memory',
      ...withStandIn(recorded(input, 'unattended-run'), soakText(input.soak)),
    },
    {
      measure: 'Alert load',
      target: `At most ${MAX_ALERTS_PER_WEEK} a week at the default settings`,
      ...alertRow(input),
    },
    {
      measure: 'Frame rate',
      target: '60 fps on recommended hardware, 30 fps on the minimum',
      ...withStandIn(recorded(input, 'frame-rate'), renderCostText(input.renderCost)),
    },
    {
      measure: 'Glance test',
      target: 'From 3 metres, name the most important event within 5 seconds',
      ...recorded(input, 'glance'),
    },
    {
      measure: '60-second test',
      target: 'Someone new says it looks like NASA or a film',
      ...recorded(input, 'first-impression'),
    },
  ];
}

const cell = (text: string) => text.replaceAll('|', '\\|').replace(/\s*\n\s*/g, ' ');

export function renderReport(input: ReportInput): string {
  const rows = buildRows(input);
  const total = (...statuses: Status[]) => rows.filter((r) => statuses.includes(r.status)).length;
  const problems = total('missed', 'attention');
  const subject = input.kind === 'pr' ? 'this pull request' : `v${input.version.replace(/^v/, '')}`;
  const lines = [
    `## Success measures for ${subject}`,
    '',
    `**${problems === 0 ? 'No problems in what was measured' : `${problems} of ${rows.length} need attention`}.** ` +
      `${total('met')} met, ${total('not-measured')} not measured.`,
    '',
    '| Measure | Target | Status | Result |',
    '|---|---|---|---|',
    ...rows.map((r) => `| ${r.measure} | ${r.target} | ${LABEL[r.status]} | ${cell(r.detail)} |`),
    '',
    ...renderCostTable(input.renderCost),
    'This report never blocks a merge or a release. "Not measured" is not a pass: those measures need ' +
      'people, real hardware or a real week. How to run and record them: ' +
      '[docs/measures](https://github.com/dadadan23/world-pulse/blob/main/docs/measures/README.md).',
    '',
    `<sub>Commit ${input.commit.slice(0, 7)}. Alert replay period: ${ALERT_PERIOD.days} days, always the same, so a change usually means the alert rules changed. USGS can also revise old earthquakes.</sub>`,
    '',
  ];
  return lines.join('\n');
}
