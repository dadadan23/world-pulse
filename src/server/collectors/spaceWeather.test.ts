// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import type { SpaceWeather } from '@shared/types';
import { SpaceWeatherCollector } from './spaceWeather';

vi.mock('axios');

const NOW = Date.UTC(2026, 11, 27, 20, 0);
const MINUTE = 60_000;
const tag = (time: number) => new Date(time).toISOString().slice(0, 19);

type Feeds = Record<'speed' | 'field' | 'xray' | 'day', unknown>;

/** Shapes as published by NOAA on 2026-12-27. */
const feeds = (): Feeds => ({
  speed: [{ proton_speed: 419, time_tag: `${tag(NOW - 5 * MINUTE)}Z` }],
  field: [{ bt: 5, bz_gsm: -1, time_tag: `${tag(NOW - 4 * MINUTE)}Z` }],
  xray: [
    {
      time_tag: `${tag(NOW - 3 * MINUTE)}Z`,
      satellite: 18,
      current_class: 'B5.2',
      max_class: 'M1.0',
    },
  ],
  day: [
    { time_tag: tag(NOW - 40 * MINUTE), active: true, source: 'SOLAR1', proton_speed: 400 },
    { time_tag: tag(NOW - 40 * MINUTE), active: false, source: 'ACE', proton_speed: 900 },
    { time_tag: tag(NOW - 41 * MINUTE), active: true, source: 'SOLAR1', proton_speed: 410 },
    { time_tag: tag(NOW - 100 * MINUTE), active: true, source: 'SOLAR1', proton_speed: null },
    { time_tag: tag(NOW - 101 * MINUTE), active: true, source: 'SOLAR1', proton_speed: -9999 },
    { time_tag: tag(NOW - 25 * 60 * MINUTE), active: true, source: 'SOLAR1', proton_speed: 300 },
  ],
});

function serve(responses: Feeds) {
  vi.mocked(axios.get).mockImplementation(async (url: string) => {
    const key = url.includes('speed')
      ? 'speed'
      : url.includes('mag-field')
        ? 'field'
        : url.includes('xray')
          ? 'xray'
          : 'day';
    const data = responses[key];
    if (data instanceof Error) throw data;
    return { data };
  });
}

const dayRequests = () =>
  vi.mocked(axios.get).mock.calls.filter(([url]) => url.includes('rtsw')).length;

describe('SpaceWeatherCollector', () => {
  let readings: SpaceWeather[];
  let collector: SpaceWeatherCollector;
  const latest = () => readings[readings.length - 1];

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(axios.get).mockReset();
    readings = [];
    collector = new SpaceWeatherCollector((reading) => readings.push(reading));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reports each reading with its own time, and no events', async () => {
    serve(feeds());
    expect(await collector.fetch()).toEqual([]);
    expect(latest()).toMatchObject({
      solarWind: { speed: 419, time: NOW - 5 * MINUTE },
      magneticField: { bz: -1, time: NOW - 4 * MINUTE },
      xray: { fluxClass: 'B5.2', time: NOW - 3 * MINUTE },
    });
  });

  it('builds the history from the active spacecraft, with gaps left unknown', async () => {
    serve(feeds());
    await collector.fetch();
    const { history } = latest().solarWind!;
    expect(history).toHaveLength(48);
    expect(history.slice(-2)).toEqual([405, 419]);
    expect(history.slice(0, -2).every((value) => value === null)).toBe(true);
  });

  it('reads the large daily file once, and again only after a gap', async () => {
    const responses = feeds();
    serve(responses);
    await collector.fetch();
    await collector.fetch();
    expect(dayRequests()).toBe(1);

    vi.setSystemTime(NOW + 3 * 60 * MINUTE);
    responses.speed = [{ proton_speed: 500, time_tag: tag(Date.now()) }];
    await collector.fetch();
    expect(dayRequests()).toBe(2);
  });

  it('works without the daily file and tries it again', async () => {
    serve({ ...feeds(), day: new Error('503') });
    await collector.fetch();
    expect(latest().solarWind).toMatchObject({ speed: 419 });
    serve(feeds());
    await collector.fetch();
    expect(latest().solarWind!.history.slice(-2)).toEqual([405, 419]);
  });

  it.each([
    ['is down', new Error('503')],
    ['is empty', []],
    ['has the format from before 2026', { WindSpeed: '419', TimeStamp: '2026-12-27 19:55:00' }],
    ['has a missing value', [{ proton_speed: -9999, time_tag: tag(NOW) }]],
    ['has a null value', [{ proton_speed: null, time_tag: tag(NOW) }]],
    ['has an unusable time', [{ proton_speed: 419, time_tag: 'soon' }]],
  ])('keeps the other readings when one feed %s', async (_case, speed) => {
    serve({ ...feeds(), speed });
    await collector.fetch();
    expect(latest().solarWind).toBeNull();
    expect(latest().xray?.fluxClass).toBe('B5.2');
  });

  it('keeps the last reading and its time while a feed is down, and logs the outage once', async () => {
    serve(feeds());
    await collector.fetch();
    serve({ ...feeds(), xray: new Error('503') });
    vi.setSystemTime(NOW + 10 * MINUTE);
    await collector.fetch();
    await collector.fetch();
    expect(latest().xray).toEqual({ fluxClass: 'B5.2', time: NOW - 3 * MINUTE });
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('fails when every feed fails, so that the source shows as degraded', async () => {
    const down = new Error('503');
    serve({ speed: down, field: down, xray: down, day: down });
    await expect(collector.fetch()).rejects.toThrow('503');
    expect(readings).toEqual([]);
  });

  it('accepts the NUL bytes NOAA sometimes appends', async () => {
    const { xray } = feeds();
    serve({ ...feeds(), xray: `${JSON.stringify(xray)}\0\0` });
    await collector.fetch();
    expect(latest().xray?.fluxClass).toBe('B5.2');
  });
});
