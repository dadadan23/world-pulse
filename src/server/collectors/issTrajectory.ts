/**
 * ISS trajectory collector (#408, ADR-407).
 * Source: NASA's public ISS ephemeris, a CCSDS OEM text file with a state every 4 minutes for 15 days.
 *
 * It produces a trajectory rather than events, so `fetch()` returns none and the coming 48 hours go
 * to the callback. The display works out passes itself, so that its location stays on the device.
 */

import axios from 'axios';
import type { Event, IssState, IssTrajectory } from '@shared/types';
import { BaseCollector } from './base';

const URL =
  'https://nasa-public-data.s3.amazonaws.com/iss-coords/current/ISS_OEM/ISS.OEM_J2K_EPH.txt';
/** The file is 0.7 MB. */
const MAX_BYTES = 5 * 1024 * 1024;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const POLL_MS = 6 * HOUR_MS;
const AHEAD_MS = 48 * HOUR_MS;
/** The track starts a little behind the station, and the states are 4 minutes apart. */
const BEHIND_MS = 10 * MINUTE_MS;

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/;

/** Times in the file are UTC without saying so, which `Date.parse` would read as local time. */
function parseTime(text: string | undefined): number {
  return text && TIME.test(text) ? Date.parse(`${text}Z`) : NaN;
}

function parseState(line: string): IssState | null {
  const [time, ...fields] = line.trim().split(/\s+/);
  const at = parseTime(time);
  const values = fields.map(Number);
  if (Number.isNaN(at) || values.length !== 6 || !values.every(Number.isFinite)) return null;
  // Metres and millimetres per second are plenty, and keep the message small.
  const [x, y, z] = values.slice(0, 3).map((value) => Number(value.toFixed(3)));
  const [vx, vy, vz] = values.slice(3).map((value) => Number(value.toFixed(6)));
  const radius = Math.hypot(x, y, z);
  // 130 to 1,100 km up. Anything else is another unit or another object.
  if (radius < 6500 || radius > 7500) return null;
  return [at, x, y, z, vx, vy, vz];
}

/** Throws when the file is not what the display's calculation expects. */
export function parseTrajectory(text: string): IssTrajectory {
  const header = (key: string) => new RegExp(`^${key}\\s*=\\s*(\\S+)\\s*$`, 'm').exec(text)?.[1];
  const expected = { OBJECT_ID: '1998-067-A', REF_FRAME: 'EME2000', TIME_SYSTEM: 'UTC' };
  for (const [key, value] of Object.entries(expected)) {
    if (header(key) !== value) throw new Error(`Unexpected ${key} in ISS file: ${header(key)}`);
  }
  const publishedAt = parseTime(header('CREATION_DATE'));
  if (Number.isNaN(publishedAt)) throw new Error('No creation date in ISS file');

  const states: IssState[] = [];
  for (const line of text.split('\n')) {
    if (!/^\d{4}-/.test(line)) continue;
    const state = parseState(line);
    if (!state) throw new Error(`Unusable line in ISS file: ${line.slice(0, 80)}`);
    const previous = states[states.length - 1];
    // A state at a manoeuvre can be listed twice; the later one is the one that counts.
    if (previous && state[0] === previous[0]) states.pop();
    else if (previous && state[0] < previous[0]) throw new Error('ISS file is out of order');
    states.push(state);
  }
  if (states.length < 2) throw new Error('No trajectory in ISS file');
  return { states, publishedAt };
}

export class IssTrajectoryCollector extends BaseCollector {
  public readonly expectedLatencyMs = 13 * HOUR_MS; // one missed 6 h poll

  private file: IssTrajectory | null = null;
  private lastModified: string | null = null;
  private lastSent = -Infinity;

  constructor(private readonly onTrajectory: (trajectory: IssTrajectory) => void) {
    super('ISS Trajectory', 'iss', POLL_MS);
  }

  async fetch(): Promise<Event[]> {
    try {
      await this.refresh();
    } catch (error) {
      // The last file still covers days. Failed polls repeat within minutes, so not every time.
      if (Date.now() - this.lastSent >= POLL_MS) this.send();
      throw error;
    }
    if (!this.send())
      throw new Error('ISS trajectory has run out: NASA has not published a new one');
    return [];
  }

  validate(data: unknown): data is string {
    return typeof data === 'string' && data.startsWith('CCSDS_OEM_VERS');
  }

  /** Downloads the file only if it changed since the last time. */
  private async refresh(): Promise<void> {
    const response = await axios.get<unknown>(URL, {
      timeout: 30_000,
      responseType: 'text',
      maxContentLength: MAX_BYTES,
      headers: this.lastModified ? { 'If-Modified-Since': this.lastModified } : {},
      validateStatus: (status) => status === 200 || status === 304,
    });
    if (response.status === 304) return;
    if (!this.validate(response.data)) throw new Error('Invalid ISS trajectory file');
    this.file = parseTrajectory(response.data);
    // Only now, so that an unusable file is not taken for one that was read.
    this.lastModified = response.headers?.['last-modified'] ?? null;
  }

  /** Sends the coming 48 hours. False if the file does not reach that far. */
  private send(now = Date.now()): boolean {
    if (!this.file) return false;
    const { states, publishedAt } = this.file;
    const window = states.filter(([time]) => time >= now - BEHIND_MS && time <= now + AHEAD_MS);
    if (window.length < 2 || window[window.length - 1][0] <= now) return false;
    this.lastSent = now;
    this.onTrajectory({ states: window, publishedAt });
    return true;
  }
}
