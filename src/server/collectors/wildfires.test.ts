// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import type { CollectorManifest, FiresPayload } from '@shared/types';
import { CollectorRegistry } from './registry';
import { getMode } from '@renderer/modes/registry';
import { WILDFIRE_KEY_VARIABLE, WILDFIRE_SOURCE_NAME, WildfireCollector } from './wildfires';

vi.mock('axios');

const NOW = Date.UTC(2026, 11, 27, 20, 0);
const KEY = 'secret-map-key';

/** Header and row shape as published by NASA FIRMS, checked on 2026-12-27. */
const HEADER =
  'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,confidence,version,bright_ti5,frp,daynight';
interface Row {
  lat?: string;
  lon?: string;
  brightness?: string;
  date?: string;
  time?: string;
  confidence?: string;
  frp?: string;
}
const row = (r: Row = {}) =>
  [
    r.lat ?? '8.40588',
    r.lon ?? '25.43521',
    r.brightness ?? '367',
    '0.32',
    '0.55',
    r.date ?? '2026-12-27',
    r.time ?? '0920',
    'N21',
    r.confidence ?? 'nominal',
    '2.0NRT',
    '292.11',
    r.frp ?? '9.49',
    'N',
  ].join(',');
const csv = (...rows: Row[]) => [HEADER, ...rows.map(row), ''].join('\n');

/** Answers per satellite: text, or an error to throw. */
function serve(noaa21: unknown, noaa20: unknown = noaa21) {
  vi.mocked(axios.get).mockImplementation(async (url: string) => {
    const data = url.includes('NOAA21') ? noaa21 : noaa20;
    if (data instanceof Error) throw data;
    return { data };
  });
}

describe('WildfireCollector', () => {
  let received: FiresPayload[];
  let collector: WildfireCollector;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.stubEnv(WILDFIRE_KEY_VARIABLE, KEY);
    received = [];
    collector = new WildfireCollector((fires) => received.push(fires));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.mocked(axios.get).mockReset();
  });

  it('groups the detections of the last 24 hours and returns no events', async () => {
    serve(csv({}, { lat: '8.41', confidence: 'high', frp: '20.07' }, { lat: '-20', frp: '1' }));
    expect(await collector.fetch()).toEqual([]);
    expect(received).toEqual([
      {
        satellite: 'NOAA-21',
        timestamp: NOW,
        clusters: [
          expect.objectContaining({ lat: 8.41, detections: 2, highConfidence: 1, power: 29.6 }),
          expect.objectContaining({ lat: -20, detections: 1, highConfidence: 0, power: 1 }),
        ],
      },
    ]);
    expect(received[0].clusters[0].time).toBe(Date.UTC(2026, 11, 27, 9, 20));
  });

  it('asks for the whole world once an hour, for two days, with the key', async () => {
    serve(csv({}));
    await collector.fetch();
    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(vi.mocked(axios.get).mock.calls[0][0]).toBe(
      `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${KEY}/VIIRS_NOAA21_NRT/world/2`
    );
    expect(collector.interval).toBe(60 * 60 * 1000);
  });

  it('reads short times and confidence letters, and Windows line ends', async () => {
    serve(csv({ time: '37', confidence: 'h' }, { lat: '-20' }).replaceAll('\n', '\r\n'));
    await collector.fetch();
    expect(received[0].clusters[0]).toMatchObject({
      time: Date.UTC(2026, 11, 27, 0, 37),
      highConfidence: 1,
    });
  });

  it.each<[string, Row]>([
    ['low confidence', { confidence: 'low' }],
    ['older than 24 hours', { date: '2026-12-26', time: '1959' }],
    ['in the future', { time: '2330' }],
    ['an impossible position', { lat: '95' }],
    ['no position', { lon: '' }],
    ['no power', { frp: '' }],
    ['a bad time', { time: 'noon' }],
    ['a bad brightness', { brightness: '-999' }],
  ])('leaves out a row with %s', async (_name, bad) => {
    serve(csv(bad, { lat: '40' }));
    await collector.fetch();
    expect(received[0].clusters.map(({ lat }) => lat)).toEqual([40]);
  });

  it('leaves out a row that is cut short', async () => {
    serve(`${csv({ lat: '40' })}8.4,25.4,367`);
    await collector.fetch();
    expect(received[0].clusters).toHaveLength(1);
  });

  it.each([
    ['fails', new Error('boom')],
    ['has no recent detections', csv({ date: '2026-12-20' })],
    ['stopped more than 12 hours ago', csv({ time: '0759' })],
  ])('uses the other satellite when the first %s', async (_name, first) => {
    serve(first, csv({}));
    await collector.fetch();
    expect(received[0].satellite).toBe('NOAA-20');
  });

  it('fails without sending anything when neither satellite has data', async () => {
    serve(csv());
    await expect(collector.fetch()).rejects.toThrow('no detections in the last 24 hours');
    expect(received).toEqual([]);
  });

  it('points to the key when the answer is not fire data', async () => {
    serve('Invalid MAP_KEY.');
    await expect(collector.fetch()).rejects.toThrow(`check ${WILDFIRE_KEY_VARIABLE}`);
  });

  it('never writes the key to the log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const url = `https://firms.modaps.eosdis.nasa.gov/api/area/csv/${KEY}/VIIRS_NOAA21_NRT/world/2`;
    serve(
      Object.assign(new Error(`GET ${url} failed`), {
        config: { url },
        response: { status: 403, data: url },
      })
    );
    await collector.pollNow(() => {});
    const [message, error] = log.mock.calls[0] as [string, Error];
    expect(error.message).toContain('request failed (403)');
    expect(error.cause).toBeUndefined();
    expect(`${message} ${error.stack} ${JSON.stringify(error)}`).not.toContain(KEY);
  });

  it('is skipped without a key, under the name that the display knows it by', () => {
    vi.stubEnv(WILDFIRE_KEY_VARIABLE, '');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const manifest: CollectorManifest = {
      id: 'wildfires',
      version: '1.0.0',
      displayName: WILDFIRE_SOURCE_NAME,
      capabilities: ['wildfire'],
      qualityTier: 'supplementary',
      enabledByDefault: true,
      requiredEnvVars: [WILDFIRE_KEY_VARIABLE],
    };
    const registry = new CollectorRegistry();
    registry.register(manifest, () => collector);
    expect(registry.start(() => {})).toEqual([]);
    expect(registry.getSkippedManifests()).toEqual([manifest]);
    expect(axios.get).not.toHaveBeenCalled();
    expect(collector.name).toBe(WILDFIRE_SOURCE_NAME);
    expect(getMode('fires')).toMatchObject({
      collector: WILDFIRE_SOURCE_NAME,
      keyVariable: WILDFIRE_KEY_VARIABLE,
    });
  });
});
