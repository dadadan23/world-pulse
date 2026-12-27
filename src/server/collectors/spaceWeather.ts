/**
 * Solar wind and X-ray collector (#412, ADR-412).
 * API: NOAA Space Weather Prediction Center, formats as of the 2026 change (SCN 26-21).
 *
 * It produces readings rather than events, so `fetch()` returns none and the readings go to the
 * callback. The Kp index comes from AuroraCollector.
 */

import axios from 'axios';
import type { Event, SpaceWeather } from '@shared/types';
import { BaseCollector } from './base';
import { parseNoaaTime } from './noaaTime';

const BASE_URL = 'https://services.swpc.noaa.gov';
/** Latest value only, about 100 bytes each. NOAA picks the spacecraft (SOLAR-1, DSCOVR or ACE). */
const SPEED_URL = `${BASE_URL}/products/summary/solar-wind-speed.json`;
const FIELD_URL = `${BASE_URL}/products/summary/solar-wind-mag-field.json`;
const XRAY_URL = `${BASE_URL}/json/goes/primary/xray-flares-latest.json`;
/** A day of minutes from every spacecraft. Large, so only read to fill a gap in the history. */
const SPEED_DAY_URL = `${BASE_URL}/json/rtsw/rtsw_wind_1m.json`;

const HOUR_MS = 60 * 60 * 1000;
const HISTORY_MS = 24 * HOUR_MS;
const BUCKET_MS = HOUR_MS / 2;
const BUCKETS = HISTORY_MS / BUCKET_MS;

type Row = Record<string, unknown>;

const FEEDS = ['solarWind', 'magneticField', 'xray'] as const;

/** NOAA marks missing values with null or -9999, both outside these ranges. */
function numberWithin(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && value >= min && value <= max ? value : null;
}

const parseSpeed = (row: Row) => numberWithin(row.proton_speed, 1, 5000);

export class SpaceWeatherCollector extends BaseCollector {
  public readonly expectedLatencyMs = 15 * 60 * 1000; // three missed 5 min polls

  private current: SpaceWeather = { solarWind: null, magneticField: null, xray: null };
  /** Solar wind speed by time, for the last 24 hours. */
  private readonly speeds = new Map<number, number>();
  private historyHasGap = true;
  private readonly failing = new Set<string>();

  constructor(private readonly onReading: (reading: SpaceWeather) => void) {
    super('Solar Wind/X-rays', 'aurora', 5 * 60 * 1000);
  }

  async fetch(): Promise<Event[]> {
    const results = await Promise.allSettled([
      this.fetchSpeed(),
      this.fetchField(),
      this.fetchXray(),
    ]);
    const failures = results.filter((result) => result.status === 'rejected');
    // One feed down leaves the others useful; its last reading keeps its time and turns stale.
    if (failures.length === results.length) throw failures[0].reason;
    results.forEach((result, i) => this.logFailure(FEEDS[i], result));

    this.onReading(this.current);
    return [];
  }

  validate(data: unknown): data is Row[] {
    return (
      Array.isArray(data) &&
      data.length > 0 &&
      data.every((row) => typeof row === 'object' && row !== null && 'time_tag' in row)
    );
  }

  private async fetchRows(url: string): Promise<Row[]> {
    const response = await axios.get<unknown>(url, { timeout: 10_000 });
    let { data } = response;
    // NOAA sometimes appends NUL bytes, and then axios hands the text over unparsed.
    if (typeof data === 'string') data = JSON.parse(data.replace(/\0+$/, ''));
    if (!this.validate(data)) throw new Error(`Invalid response from ${url}`);
    return data;
  }

  /** The only row of a "latest value" product, with its value, or an error if either is unusable. */
  private async fetchLatest<T>(url: string, parse: (row: Row) => T | null) {
    const [row] = await this.fetchRows(url);
    const time = parseNoaaTime(row.time_tag);
    const value = parse(row);
    if (value === null || Number.isNaN(time)) throw new Error(`No usable reading from ${url}`);
    return { value, time };
  }

  private async fetchSpeed(): Promise<void> {
    const { value: speed, time } = await this.fetchLatest(SPEED_URL, parseSpeed);
    const previous = this.current.solarWind?.time ?? 0;
    if (time - previous > HOUR_MS) this.historyHasGap = true;
    if (this.historyHasGap) await this.fillHistory();

    this.speeds.set(time, speed);
    const history = this.summariseHistory(Date.now());
    this.current = { ...this.current, solarWind: { speed, time, history } };
  }

  private async fetchField(): Promise<void> {
    const { value: bz, time } = await this.fetchLatest(FIELD_URL, (row) =>
      numberWithin(row.bz_gsm, -1000, 1000)
    );
    this.current = { ...this.current, magneticField: { bz, time } };
  }

  private async fetchXray(): Promise<void> {
    const { value: fluxClass, time } = await this.fetchLatest(XRAY_URL, (row) =>
      typeof row.current_class === 'string' && /^[ABCMX]\d+(\.\d+)?$/.test(row.current_class)
        ? row.current_class
        : null
    );
    this.current = { ...this.current, xray: { fluxClass, time } };
  }

  /** Optional: without it the history builds up from the polls, and the next poll tries again. */
  private async fillHistory(): Promise<void> {
    try {
      for (const row of await this.fetchRows(SPEED_DAY_URL)) {
        // `active` marks the spacecraft that forecasters trust at that moment.
        const time = parseNoaaTime(row.time_tag);
        const speed = parseSpeed(row);
        if (row.active === true && speed !== null && !Number.isNaN(time)) {
          this.speeds.set(time, speed);
        }
      }
      this.historyHasGap = false;
    } catch (error) {
      console.warn(`[${this.name}] Could not load the last day of solar wind:`, String(error));
    }
  }

  private summariseHistory(now: number): (number | null)[] {
    const buckets = Array.from({ length: BUCKETS }, () => ({ sum: 0, count: 0 }));
    for (const [time, speed] of this.speeds) {
      const age = now - time;
      if (age >= HISTORY_MS) {
        this.speeds.delete(time);
        continue;
      }
      // A reading slightly ahead of this machine's clock belongs to the newest half hour.
      const bucket = buckets[BUCKETS - 1 - Math.max(0, Math.floor(age / BUCKET_MS))];
      bucket.sum += speed;
      bucket.count += 1;
    }
    return buckets.map(({ sum, count }) => (count === 0 ? null : Math.round(sum / count)));
  }

  /** Once when a feed starts failing and once when it recovers, not on every poll. */
  private logFailure(feed: string, result: PromiseSettledResult<void>): void {
    if (result.status === 'rejected') {
      if (!this.failing.has(feed)) {
        console.warn(`[${this.name}] ${feed} feed failing:`, String(result.reason));
      }
      this.failing.add(feed);
    } else if (this.failing.delete(feed)) {
      console.warn(`[${this.name}] ${feed} feed recovered`);
    }
  }
}
