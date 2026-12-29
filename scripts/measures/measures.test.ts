// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Event } from '../../src/shared/types';
import { DEFAULT_ALERTS, redDisasters, replayAlerts } from './alertLoad';
import { GATE_CHECKS, summarizeChecks } from './checks';
import { measureGrowth } from './growth';
import { buildRows, renderReport, type ReportInput } from './report';
import { parseResults, readResults, type RecordedResult } from './results';
import { installScaledClock } from './scaledClock';
import { createTraffic, TICK_MS, TICKS_PER_DAY } from './traffic';

const HOUR = 60 * 60_000;
const FROM = Date.UTC(2026, 0, 1);

const quake = (id: string, hours: number, severity: number): Event => ({
  id,
  timestamp: FROM + hours * HOUR,
  type: 'earthquake',
  source: 'test',
  location: { lat: 0, lon: 0 },
  severity,
  title: id,
  data: { magnitude: 6, depth: 10, region: id },
});

describe('replayAlerts', () => {
  const period = { from: FROM, days: 3 };

  it('counts each severe event once, on the day it alerted', () => {
    const load = replayAlerts(
      [quake('a', 5, 8), quake('minor', 6, 6.9), quake('b', 30, 7), quake('c', 40, 9)],
      DEFAULT_ALERTS,
      period
    );
    expect(load).toMatchObject({
      alerts: 3,
      perWeek: 7,
      busiestDay: { date: '2026-01-02', alerts: 2 },
      quietDays: 1,
    });
  });

  it('shows events that arrive together one after the other', () => {
    const load = replayAlerts([quake('a', 5, 8), quake('b', 5, 9)], DEFAULT_ALERTS, period);
    expect(load.alerts).toBe(2);
  });

  it('treats what happened before the display started as background', () => {
    expect(replayAlerts([quake('old', -1, 9)], DEFAULT_ALERTS, period).alerts).toBe(0);
  });

  it('follows the settings', () => {
    const events = [quake('a', 5, 8)];
    expect(replayAlerts(events, { ...DEFAULT_ALERTS, threshold: 9 }, period).alerts).toBe(0);
    expect(replayAlerts(events, { ...DEFAULT_ALERTS, enabled: false }, period).alerts).toBe(0);
  });
});

describe('redDisasters', () => {
  const period = { from: FROM, days: 3 };
  const disaster = (eventid: number, fromdate: string, alertlevel = 'Red') => ({
    geometry: null,
    properties: { eventtype: 'TC', eventid, fromdate, alertlevel, name: `Cyclone ${eventid}` },
  });

  it('adds one alert for each that was ever Red in the period', () => {
    const events = redDisasters(
      [
        disaster(1, '2025-12-20T00:00:00'), // already under way when the period starts
        disaster(2, '2026-01-02T06:00:00'),
        disaster(3, '2026-01-02T06:00:00', 'Orange'),
        disaster(4, '2026-01-09T06:00:00'),
      ],
      period
    );
    expect(events.map((e) => e.id)).toEqual(['gdacs-TC-1', 'gdacs-TC-2']);
    expect(replayAlerts(events, DEFAULT_ALERTS, period).alerts).toBe(2);
  });
});

describe('measureGrowth', () => {
  const noise = [0, 0.4, -0.3, 0.2, -0.1, 0.5, -0.4, 0.1, 0.3, -0.2, 0, 0.2];

  it('accepts a start-up jump followed by noise', () => {
    const samples = noise.map((n, i) => (i < 2 ? 10 : 20) + n);
    expect(measureGrowth(samples, 2).growing).toBe(false);
  });

  it('reports steady growth', () => {
    const samples = noise.map((n, i) => 20 + i * 0.5 + n);
    const result = measureGrowth(samples, 2);
    expect(result.growing).toBe(true);
    expect(result.growth).toBeGreaterThan(3);
  });

  it('ignores a single outlier', () => {
    expect(
      measureGrowth(
        noise.map((n, i) => 20 + n + (i === 11 ? 30 : 0)),
        2
      ).growing
    ).toBe(false);
  });

  it('refuses to judge a handful of samples', () => {
    expect(() => measureGrowth([1, 2, 3], 2)).toThrow('Too few');
  });
});

describe('createTraffic', () => {
  it('sends a day of updates at the pace of the real sources', () => {
    const traffic = createTraffic();
    const byType = new Map<string, number>();
    for (let tick = 0; tick < TICKS_PER_DAY; tick++) {
      for (const [first] of traffic(tick, FROM + tick * TICK_MS)) {
        byType.set(first.type, (byType.get(first.type) ?? 0) + 1);
      }
    }
    expect(Object.fromEntries(byType)).toEqual({
      iss: 8640,
      earthquake: 288,
      aurora: 288,
      volcano: 96,
      cyclone: 96,
      news: 96,
    });
  });
});

describe('installScaledClock', () => {
  const RealDate = Date;
  afterEach(() => {
    globalThis.Date = RealDate;
    vi.useRealTimers();
  });

  it('speeds up the current time and leaves given times alone', () => {
    vi.useFakeTimers({ now: FROM });
    installScaledClock({ start: FROM, speed: 100 });
    vi.advanceTimersByTime(1000);
    expect(Date.now()).toBe(FROM + 100_000);
    expect(new Date().getTime()).toBe(FROM + 100_000);
    expect(new Date(5).getTime()).toBe(5);
    expect(new Date() instanceof Date).toBe(true);
  });
});

describe('summarizeChecks', () => {
  const all = GATE_CHECKS.map((name) => ({ name, conclusion: 'success' }));

  it('needs every check to have succeeded', () => {
    expect(summarizeChecks(all)).toEqual({ passed: GATE_CHECKS, failed: [], missing: [] });
    expect(summarizeChecks([])).toEqual({ passed: [], failed: [], missing: GATE_CHECKS });
  });

  it('separates failures from checks without a result', () => {
    const runs = [
      { name: 'Build', conclusion: 'failure' },
      { name: 'Test & Coverage', conclusion: null },
      ...all.filter(({ name }) => name !== 'Build' && name !== 'Test & Coverage'),
    ];
    expect(summarizeChecks(runs)).toMatchObject({
      failed: ['Build'],
      missing: ['Test & Coverage'],
    });
  });
});

describe('parseResults', () => {
  const entry = {
    measure: 'glance',
    version: '0.4.0',
    date: '2027-01-02',
    passed: true,
    note: 'x',
  };

  it('accepts complete entries', () => {
    expect(parseResults(JSON.stringify([entry]))).toEqual([entry]);
  });

  it('accepts the committed file', () => {
    expect(() => readResults('docs/measures/results.json')).not.toThrow();
  });

  it.each([{ measure: 'other' }, { passed: 'yes' }, { date: 'Jan 2' }, { note: ' ' }])(
    'rejects %o',
    (change) => {
      expect(() => parseResults(JSON.stringify([{ ...entry, ...change }]))).toThrow('Entry 1');
    }
  );
});

describe('report', () => {
  const steady = { first: 11, last: 11.2, growth: 0.1, growing: false };
  const light = {
    drawCalls: 44,
    triangles: 38032,
    shaderPrograms: 11,
    textureMiB: 55.8,
    postPasses: 0,
  };
  const input: ReportInput = {
    kind: 'release',
    version: '0.4.0',
    commit: 'abcdef1234',
    gate: { value: { passed: GATE_CHECKS, failed: [], missing: [] } },
    renderCost: {
      value: { costs: { full: light, lite: light }, textureUploadMiB: { full: 60.1, lite: 55.8 } },
    },
    soak: {
      value: {
        simulatedDays: 7,
        realMinutes: 20,
        updates: 66000,
        faults: [],
        page: steady,
        server: steady,
        domNodes: steady,
        samples: [],
      },
    },
    alertLoad: {
      value: {
        from: '2026-08-01',
        days: 91,
        events: 7000,
        alerts: 72,
        perWeek: 5.5,
        busiestDay: { date: '2026-09-01', alerts: 5 },
        quietDays: 30,
      },
    },
    results: { value: [] },
  };
  const passed = (measure: RecordedResult['measure'], version = '0.4.0'): RecordedResult => ({
    measure,
    version,
    date: '2027-01-02',
    passed: true,
    note: 'Living room TV',
  });
  const statusOf = (change: Partial<ReportInput>, measure: string) =>
    buildRows({ ...input, ...change }).find((row) => row.measure === measure)?.status;

  it('does not count a good simulation or rendering count as meeting the measure', () => {
    expect(statusOf({}, 'Unattended run')).toBe('not-measured');
    expect(statusOf({}, 'Frame rate')).toBe('not-measured');
    expect(statusOf({}, 'Quality gate')).toBe('met');
    expect(renderReport(input)).toContain(
      '**No problems in what was measured.** 2 met, 4 not measured.'
    );
  });

  it('counts a recorded result only for the release it was made with', () => {
    const results = { value: [passed('unattended-run')] };
    expect(statusOf({ results }, 'Unattended run')).toBe('met');
    expect(statusOf({ results, version: '0.5.0' }, 'Unattended run')).toBe('not-measured');
    expect(statusOf({ results, kind: 'pr' }, 'Unattended run')).toBe('not-measured');
  });

  it('uses the latest result', () => {
    const results = {
      value: [{ ...passed('glance'), date: '2027-02-01', passed: false }, passed('glance')],
    };
    expect(statusOf({ results }, 'Glance test')).toBe('missed');
  });

  it('raises growth, faults, unfinished runs and exceeded ceilings', () => {
    const { value: soak } = input.soak as {
      value: Extract<ReportInput['soak'], { value: unknown }>['value'];
    };
    const growing = { ...steady, growing: true };
    expect(statusOf({ soak: { value: { ...soak, page: growing } } }, 'Unattended run')).toBe(
      'attention'
    );
    expect(statusOf({ soak: { value: { ...soak, faults: ['x'] } } }, 'Unattended run')).toBe(
      'attention'
    );
    expect(statusOf({ soak: { unavailable: 'The page crashed' } }, 'Unattended run')).toBe(
      'attention'
    );
  });

  it('holds each quality to its own rendering ceilings', () => {
    const textureUploadMiB = { full: 60, lite: 60 };
    // 100 draw calls are fine at Full quality and too many at Lite.
    const busy = { ...light, drawCalls: 100 };
    const at = (full: typeof light, lite: typeof light) => ({
      renderCost: { value: { costs: { full, lite }, textureUploadMiB } },
    });
    expect(statusOf(at(busy, light), 'Frame rate')).toBe('not-measured');
    expect(statusOf(at(light, busy), 'Frame rate')).toBe('attention');
    const report = renderReport({ ...input, ...at(busy, busy) });
    expect(report).toContain('| Draw calls per frame | 100 of 120 | ⚠️ 100 of 80 |');
  });

  it('flags rendering work that could not be counted', () => {
    const renderCost = { unavailable: 'Expected one drawing canvas at lite quality, found 2' };
    expect(statusOf({ renderCost }, 'Frame rate')).toBe('attention');
    expect(renderReport({ ...input, renderCost })).not.toContain('### Rendering work');
  });

  it('misses the alert target only above 7 a week', () => {
    const { value: load } = input.alertLoad as {
      value: Extract<ReportInput['alertLoad'], { value: unknown }>['value'];
    };
    const at = (perWeek: number) =>
      statusOf({ alertLoad: { value: { ...load, perWeek } } }, 'Alert load');
    expect(at(7)).toBe('met');
    expect(at(7.1)).toBe('missed');
    const results = { value: [{ ...passed('alert-load'), passed: false }] };
    expect(statusOf({ results }, 'Alert load')).toBe('missed');
  });

  it('says whether cyclones and floods are in the alert replay', () => {
    const { value: load } = input.alertLoad as {
      value: Extract<ReportInput['alertLoad'], { value: unknown }>['value'];
    };
    const report = (disasters: number | null) =>
      renderReport({ ...input, alertLoad: { value: { ...load, disasters } } });
    expect(report(4)).toContain('the real earthquakes and 4 Red GDACS alerts of 91 days');
    expect(report(null)).toContain('storms, cyclones, floods and volcanoes are not included');
  });

  it('says so when something could not be measured', () => {
    const report = renderReport({ ...input, alertLoad: { unavailable: 'USGS is down | sorry' } });
    expect(report).toContain('The replay did not run: USGS is down \\| sorry');
    expect(statusOf({ alertLoad: { unavailable: 'x' } }, 'Alert load')).toBe('not-measured');
    expect(statusOf({ results: { unavailable: 'x' } }, 'Glance test')).toBe('not-measured');
    expect(statusOf({ gate: { unavailable: 'x' } }, 'Quality gate')).toBe('not-measured');
  });
});
