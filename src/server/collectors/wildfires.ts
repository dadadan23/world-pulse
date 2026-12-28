/**
 * Wildfire collector (#409, ADR-409).
 * API: NASA FIRMS, https://firms.modaps.eosdis.nasa.gov/api/area/ (free MAP_KEY).
 *
 * It produces groups of heat detections rather than events, so `fetch()` returns none and the
 * groups go to the callback.
 */

import axios from 'axios';
import type { Event, FiresPayload } from '@shared/types';
import { BaseCollector } from './base';
import { clusterFires, type FireDetection } from './fireClusters';

/** Shown for this source everywhere; the display finds the source by this name. */
export const WILDFIRE_SOURCE_NAME = 'NASA Wildfires';
export const WILDFIRE_KEY_VARIABLE = 'FIRMS_MAP_KEY';

const AREA_URL = 'https://firms.modaps.eosdis.nasa.gov/api/area/csv';
/** The same sensor on two satellites. Each sees the whole world twice a day, so one is enough. */
const SATELLITES = [
  { dataset: 'VIIRS_NOAA21_NRT', name: 'NOAA-21' },
  { dataset: 'VIIRS_NOAA20_NRT', name: 'NOAA-20' },
] as const;
/** The API counts in UTC days, so the last 24 hours always need two of them. */
const DAYS = 2;

const HOUR_MS = 60 * 60 * 1000;
const WINDOW_MS = 24 * HOUR_MS;
/**
 * A satellite passes over the whole world in 12 hours. With nothing newer than that, whole regions
 * would be missing from the map without a sign that they are.
 */
const MAX_SILENCE_MS = 12 * HOUR_MS;
/** Allows for a machine whose clock is a little behind. */
const CLOCK_SLACK_MS = HOUR_MS;
const MAX_RESPONSE_BYTES = 64 * 1024 * 1024;

const COLUMNS = [
  'latitude',
  'longitude',
  'bright_ti4',
  'acq_date',
  'acq_time',
  'confidence',
  'frp',
] as const;
type Column = (typeof COLUMNS)[number];

/** `2026-12-27` and `37` or `0037`, both 00:37 UTC. */
function parseAcquisitionTime(date: string, time: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{1,4}$/.test(time)) return NaN;
  const hhmm = time.padStart(4, '0');
  return Date.parse(`${date}T${hhmm.slice(0, 2)}:${hhmm.slice(2)}:00Z`);
}

function numberWithin(text: string | undefined, min: number, max: number): number {
  const value = text ? Number(text) : NaN;
  return value >= min && value <= max ? value : NaN;
}

/** Detections of the last 24 hours. Leaves out unusable rows and low confidence (sun glint). */
function* parseDetections(csv: string, now: number): Generator<FireDetection> {
  const [header, ...rows] = csv.split(/\r?\n/);
  const names = header.split(',');
  const index = Object.fromEntries(COLUMNS.map((name) => [name, names.indexOf(name)])) as Record<
    Column,
    number
  >;
  for (const row of rows) {
    const cells = row.split(',');
    const cell = (name: Column): string | undefined => cells[index[name]];
    // Written as a word in some FIRMS files and as its first letter in others.
    const confidence = cell('confidence')?.[0]?.toLowerCase();
    if (confidence !== 'n' && confidence !== 'h') continue;

    const lat = numberWithin(cell('latitude'), -90, 90);
    const lon = numberWithin(cell('longitude'), -180, 180);
    const power = numberWithin(cell('frp'), 0, 100_000);
    const brightness = numberWithin(cell('bright_ti4'), 100, 1000);
    const time = parseAcquisitionTime(cell('acq_date') ?? '', cell('acq_time') ?? '');
    if ([lat, lon, power, brightness, time].some(Number.isNaN)) continue;
    if (time <= now - WINDOW_MS || time > now + CLOCK_SLACK_MS) continue;

    yield { lat, lon, time, power, brightness, highConfidence: confidence === 'h' };
  }
}

export class WildfireCollector extends BaseCollector {
  /** Three missed hourly polls, and about how long NASA takes to publish a satellite pass. */
  public readonly expectedLatencyMs = 3 * HOUR_MS;

  constructor(private readonly onFires: (fires: FiresPayload) => void) {
    super(WILDFIRE_SOURCE_NAME, 'wildfire', HOUR_MS);
  }

  async fetch(): Promise<Event[]> {
    const failures: string[] = [];
    for (const { dataset, name } of SATELLITES) {
      try {
        const now = Date.now();
        const clusters = clusterFires(parseDetections(await this.fetchCsv(dataset), now));
        // Something is always burning somewhere, so an empty day means that the data stopped.
        if (clusters.length === 0) throw new Error('no detections in the last 24 hours');
        const latest = Math.max(...clusters.map(({ time }) => time));
        if (now - latest > MAX_SILENCE_MS) throw new Error('no detections in the last 12 hours');
        this.onFires({ clusters, satellite: name, timestamp: now });
        return [];
      } catch (error) {
        failures.push(`${name}: ${error instanceof Error ? error.message : 'unknown error'}`);
      }
    }
    throw new Error(`No fire data. ${failures.join('; ')}`);
  }

  validate(data: unknown): data is string {
    if (typeof data !== 'string') return false;
    const header = data.slice(0, 1000).split(/\r?\n/, 1)[0].split(',');
    return COLUMNS.every((name) => header.includes(name));
  }

  /**
   * The key is part of the address and axios errors carry the address, so neither the original
   * error nor the response may leave this method: the caller writes errors to the log.
   */
  private async fetchCsv(dataset: string): Promise<string> {
    const key = encodeURIComponent(process.env[WILDFIRE_KEY_VARIABLE]?.trim() ?? '');
    let data: unknown;
    try {
      const response = await axios.get<unknown>(`${AREA_URL}/${key}/${dataset}/world/${DAYS}`, {
        timeout: 60_000, // NASA builds the file on request
        maxContentLength: MAX_RESPONSE_BYTES,
        responseType: 'text',
        transformResponse: (body: unknown) => body,
      });
      data = response.data;
    } catch (error) {
      const { response, code } = error as { response?: { status?: number }; code?: string };
      throw new Error(`request failed (${response?.status ?? code ?? 'no response'})`);
    }
    if (!this.validate(data)) {
      throw new Error(`the answer is not fire data; check ${WILDFIRE_KEY_VARIABLE}`);
    }
    return data;
  }
}
