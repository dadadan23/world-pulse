import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { validateEventPayload } from '@shared/types';
import { VolcanoCollector } from './volcanoes';

vi.mock('axios');

// Field names and values from the live USGS lists, as stored on 2026-06-19.
const avo = {
  obs_fullname: 'Alaska Volcano Observatory',
  obs_abbr: 'avo',
  notice_type_cd: 'WU',
  notice_identifier: 'DOI-USGS-AVO-2026-06-19T17:56:24+00:00',
  sent_utc: '2026-06-19 19:22:36',
  sent_unixtime: 1781896956,
};
const greatSitkin = {
  ...avo,
  volcano_name: 'Great Sitkin',
  vnum: '311120',
  color_code: 'ORANGE',
  alert_level: 'WATCH',
};
const kupreanof = {
  ...avo,
  volcano_name: 'Kupreanof',
  vnum: '312060',
  color_code: 'YELLOW',
  alert_level: 'ADVISORY',
};
const akutan = {
  ...avo,
  volcano_name: 'Akutan',
  vnum: '311320',
  color_code: 'GREEN',
  alert_level: 'NORMAL',
};
const locations = [
  { vnum: '311120', volcano_name: 'Great Sitkin', latitude: 52.0765, longitude: -176.1109 },
  { vnum: '312060', volcano_name: 'Kupreanof', latitude: 56.0126, longitude: -159.7912 },
];

/** Answers by endpoint name; an Error rejects. */
function respond(answers: Record<string, unknown>) {
  vi.mocked(axios.get).mockImplementation(async (url: string) => {
    const answer = answers[url.split('/').at(-1)!];
    if (answer === undefined || answer instanceof Error) throw answer ?? new Error('HTTP 500');
    return { data: answer };
  });
}
const calls = (endpoint: string) =>
  vi.mocked(axios.get).mock.calls.filter(([url]) => url.endsWith(endpoint)).length;

describe('VolcanoCollector', () => {
  let collector: VolcanoCollector;

  beforeEach(() => {
    vi.mocked(axios.get).mockReset();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    collector = new VolcanoCollector();
  });

  it('turns the current USGS response into located events', async () => {
    respond({ getElevatedVolcanoes: [greatSitkin, kupreanof], getUSVolcanoes: locations });
    const events = await collector.fetch();
    expect(events).toHaveLength(2);
    expect(events[0]).toEqual({
      id: 'volcano-311120',
      timestamp: 1781896956000,
      type: 'volcano',
      source: 'USGS Volcano Hazards Program',
      location: { lat: 52.0765, lon: -176.1109, name: 'Great Sitkin' },
      severity: 7,
      title: 'Great Sitkin - WATCH',
      description: 'Alert: watch | Color: orange',
      data: { volcanoName: 'Great Sitkin', alertLevel: 'watch', colorCode: 'orange' },
    });
    expect(events.every((e) => validateEventPayload(e).valid)).toBe(true);
  });

  it.each([
    ['UNASSIGNED', 'WARNING', 'red', 'warning', 10],
    ['YELLOW', 'UNASSIGNED', 'yellow', 'advisory', 4],
    [null, 'WATCH', 'orange', 'watch', 7],
  ])('fills in %s / %s from the other scale', async (color, alert, colorCode, level, severity) => {
    const entry = { ...greatSitkin, color_code: color, alert_level: alert };
    respond({ getElevatedVolcanoes: [entry], getUSVolcanoes: locations });
    const [event] = await collector.fetch();
    expect(event).toMatchObject({ severity, data: { colorCode, alertLevel: level } });
  });

  it('uses only the elevated entries of the monitored list when the first list fails', async () => {
    // Both kinds of gap are in the live list.
    const regional = { ...akutan, volcano_name: 'Alaskan Volcanoes', vnum: null };
    const neverReported = { ...akutan, volcano_name: 'Mount Baker', sent_utc: null };
    respond({
      getMonitoredVolcanoes: [akutan, regional, neverReported, greatSitkin],
      getUSVolcanoes: locations,
    });
    expect((await collector.fetch()).map((e) => e.id)).toEqual(['volcano-311120']);
  });

  it('counts an unrecognised response as a fetch error', async () => {
    const old = { type: 'FeatureCollection', features: [] };
    respond({ getElevatedVolcanoes: old, getMonitoredVolcanoes: [{ volcanoName: 'Old' }] });
    await expect(collector.fetch()).rejects.toThrow('Unrecognised response');
    await collector.pollNow(() => {});
    expect(collector.getStatus().errorCount).toBe(1);
  });

  it('accepts that no volcano is elevated', async () => {
    respond({ getElevatedVolcanoes: [] });
    await expect(collector.fetch()).resolves.toEqual([]);
  });

  it('lists alerts without coordinates, then looks them up once', async () => {
    respond({ getElevatedVolcanoes: [greatSitkin] });
    expect((await collector.fetch())[0].location).toBeNull();

    respond({ getElevatedVolcanoes: [greatSitkin], getUSVolcanoes: locations });
    expect((await collector.fetch())[0].location).toMatchObject({ lat: 52.0765 });
    await collector.fetch();
    expect(calls('getUSVolcanoes')).toBe(2);
  });
});
