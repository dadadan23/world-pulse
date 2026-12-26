// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Event, EventType } from '@shared/types';
import { BaseCollector } from '../collectors/base';
import { HistoryStore } from './historyStore';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 26, 12, 30);

function event(type: EventType, id: string, data: Record<string, unknown>, rest = {}): Event {
  return {
    id,
    type,
    timestamp: NOW,
    source: 'Test',
    location: { lat: 1.5, lon: 2.5 },
    title: id,
    data,
    ...rest,
  };
}
const quake = (id: string, magnitude: number, timestamp = NOW) =>
  event('earthquake', id, { magnitude }, { timestamp });
const kp = (id: string, kpIndex: number, timestamp = NOW) =>
  event('aurora', id, { kpIndex }, { timestamp });
const volcano = (id: string, colorCode: string, severity: number) =>
  event('volcano', id, { colorCode }, { severity });

describe('HistoryStore', () => {
  let dir: string;
  let file: string;
  let store: HistoryStore;
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wp-history-'));
    file = path.join(dir, 'nested', 'world-pulse.db');
    store = new HistoryStore(file);
  });

  afterEach(() => {
    store.close();
    fs.rmSync(dir, { recursive: true, force: true });
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('creates the folder and keeps data across restarts', () => {
    expect(store.status).toBe('ok');
    store.record('earthquake', [quake('q1', 4.2)]);
    store.close();
    store = new HistoryStore(file);
    expect(store.read('earthquake', 0).observations).toEqual([
      { id: 'q1', time: NOW, value: 4.2, lat: 1.5, lon: 2.5 },
    ]);
  });

  it('stores a repeated event once, with its latest value', () => {
    store.record('aurora', [kp('a1', 3)]);
    store.record('aurora', [kp('a1', 4)]);
    expect(store.read('aurora', 0).observations.map((o) => o.value)).toEqual([4]);
  });

  it('drops recent earthquakes the source has withdrawn, but keeps older ones', () => {
    store.record('earthquake', [quake('old', 5, NOW - 23.75 * HOUR), quake('us1', 4)]);
    vi.setSystemTime(NOW + HOUR);
    store.record('earthquake', [quake('ci1', 4.1)]);
    expect(store.read('earthquake', 0).observations.map((o) => o.id)).toEqual(['old', 'ci1']);
  });

  it('keeps one row per elevated volcano per day and ignores the fallback list', () => {
    store.record('volcano', [volcano('v1', 'orange', 7), volcano('v2', 'green', 1)]);
    store.record('volcano', [volcano('v1', 'red', 10)]);
    vi.setSystemTime(NOW + DAY);
    store.record('volcano', [volcano('v1', 'yellow', 4)]);
    expect(store.read('volcano', 0).observations.map((o) => [o.id, o.value])).toEqual([
      ['v1@2026-12-26', 10],
      ['v1@2026-12-27', 4],
    ]);
  });

  it('ignores types that are not stored, invalid events and non-numeric values', () => {
    store.record('news', [event('news', 'n1', {})]);
    store.record('aurora', [kp('nan', NaN), kp('', 3), quake('wrong-type', 3)]);
    expect(store.read('news', 0).observations).toEqual([]);
    expect(store.read('aurora', 0)).toEqual({ observations: [], coveredHours: [] });
  });

  describe('coverage', () => {
    const thisHour = NOW - 30 * 60 * 1000;

    it('marks the whole lookback for earthquakes', () => {
      store.record('earthquake', [quake('q1', 4)]);
      const { coveredHours } = store.read('earthquake', 0);
      expect(coveredHours).toHaveLength(24);
      expect(coveredHours[0]).toBe(thisHour - 23 * HOUR);
      expect(coveredHours[23]).toBe(thisHour);
    });

    it('leaves offline hours unmarked', () => {
      store.record('aurora', [kp('a1', 3)]);
      vi.setSystemTime(NOW + 3 * HOUR);
      store.record('aurora', [kp('a2', 3, NOW + 3 * HOUR)]);
      expect(store.read('aurora', 0).coveredHours).toEqual([thisHour, thisHour + 3 * HOUR]);
    });

    it('does not count a stalled feed that repeats its last reading', () => {
      for (let h = 0; h < 5; h++) {
        vi.setSystemTime(NOW + h * HOUR);
        store.record('aurora', [kp('a1', 3)]);
      }
      expect(store.read('aurora', 0).coveredHours).toEqual([thisHour]);
    });

    it('treats an empty result as unknown and keeps what is stored', () => {
      store.record('earthquake', [quake('q1', 4)]);
      vi.setSystemTime(NOW + HOUR);
      store.record('earthquake', []);
      store.record('aurora', []);
      expect(store.read('earthquake', 0).observations).toHaveLength(1);
      expect(store.read('earthquake', 0).coveredHours.at(-1)).toBe(thisHour);
      expect(store.read('aurora', 0).coveredHours).toEqual([]);
    });

    it('counts a fetch with no elevated volcano as a real zero', () => {
      store.record('volcano', []);
      expect(store.read('volcano', 0)).toEqual({ observations: [], coveredHours: [thisHour] });
    });
  });

  it('prunes data older than 90 days on a successful fetch', () => {
    store.record('aurora', [kp('a1', 3)]);
    vi.setSystemTime(NOW + 91 * DAY);
    store.record('earthquake', [quake('q1', 4, NOW + 91 * DAY)]);
    expect(store.read('aurora', 0)).toEqual({ observations: [], coveredHours: [] });
  });

  it.each([30, 60, 100])('keeps history when the clock runs %i days ahead', (days) => {
    const daily = Array.from({ length: 88 }, (_, i) => quake(`q${i}`, 4, NOW - i * DAY));
    store.record('earthquake', daily);
    store.close();
    store = new HistoryStore(file);
    vi.setSystemTime(NOW + days * DAY);
    store.record('volcano', [volcano('v1', 'orange', 7)]);
    store.record('aurora', [kp('a1', 3)]);
    expect(store.read('earthquake', 0).observations).toHaveLength(88);
  });

  it('keeps history when the app starts with the clock far ahead', () => {
    store.record('aurora', [kp('a1', 3)]);
    store.close();
    vi.setSystemTime(NOW + 400 * DAY);
    store = new HistoryStore(file);
    vi.setSystemTime(NOW + HOUR);
    store.record('aurora', []);
    expect(store.read('aurora', 0).observations).toHaveLength(1);
  });

  it('leaves a file from a newer version untouched', () => {
    store.record('aurora', [kp('a1', 3)]);
    store.close();
    const raw = new DatabaseSync(file);
    raw.exec('PRAGMA user_version = 99');
    raw.close();
    const before = fs.readFileSync(file);

    store = new HistoryStore(file);
    store.record('aurora', [kp('a2', 3)]);
    expect(store.status).toBe('unavailable');
    expect(store.read('aurora', 0).observations).toEqual([]);
    expect(fs.readFileSync(file).equals(before)).toBe(true);
  });

  it.each([
    ['not a database', () => Buffer.from('this is not a database'.repeat(100))],
    [
      'a damaged database',
      () => {
        const bytes = fs.readFileSync(file);
        return bytes.fill(0xff, 4096);
      },
    ],
  ])('sets aside %s and starts again', (_name, damage) => {
    store.record('aurora', [kp('a1', 3)]);
    store.close();
    const bad = damage();
    fs.writeFileSync(file, bad);

    store = new HistoryStore(file);
    expect(store.status).toBe('ok');
    expect(fs.readFileSync(`${file}.corrupt`).equals(bad)).toBe(true);
    store.record('aurora', [kp('a2', 3)]);
    expect(store.read('aurora', 0).observations).toHaveLength(1);
  });

  it('starts again when corruption appears while running', () => {
    store.record('aurora', [kp('a1', 3)]);
    fs.writeFileSync(file, Buffer.alloc(16 * 1024, 0xff));
    store.record('aurora', [kp('a2', 3)]);
    expect(fs.existsSync(`${file}.corrupt`)).toBe(true);
    store.record('aurora', [kp('a3', 3)]);
    expect(store.status).toBe('ok');
    expect(store.read('aurora', 0).observations.map((o) => o.id)).toEqual(['a3']);
  });

  it('keeps the larger copy when corruption happens again', () => {
    fs.writeFileSync(`${file}.corrupt`, Buffer.alloc(256 * 1024, 1));
    fs.writeFileSync(file, Buffer.alloc(16 * 1024, 0xff));
    store.record('aurora', [kp('a1', 3)]);
    expect(fs.statSync(`${file}.corrupt`).size).toBe(256 * 1024);
    store.record('aurora', [kp('a2', 3)]);
    expect(store.read('aurora', 0).observations.map((o) => o.id)).toEqual(['a2']);
  });

  it('rebuilds a damaged index without losing history', () => {
    store.record('aurora', [kp('a1', 3), kp('a2', 4)]);
    store.close();
    // Take the index out of the schema, change the table behind its back, then put it back.
    const edit = (sql: string) => {
      const raw = new DatabaseSync(file, { defensive: false });
      raw.exec(`PRAGMA writable_schema = ON; ${sql}`);
      raw.close();
    };
    const raw = new DatabaseSync(file);
    const index = raw
      .prepare(`SELECT rootpage, sql FROM sqlite_schema WHERE name = 'observations_type_time'`)
      .get()!;
    raw.close();
    edit(`DELETE FROM sqlite_schema WHERE name = 'observations_type_time'`);
    edit(`UPDATE observations SET time = time - 1000`);
    edit(`INSERT INTO sqlite_schema VALUES
      ('index', 'observations_type_time', 'observations', ${index.rootpage}, '${index.sql}')`);

    store = new HistoryStore(file);
    warn.mockClear();
    store.record('aurora', [kp('a1', 5)]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Rebuilding a damaged index'));
    expect(store.status).toBe('ok');
    expect(fs.existsSync(`${file}.corrupt`)).toBe(false);
    expect(store.read('aurora', 0).observations.map((o) => [o.id, o.value])).toEqual([
      ['a2', 4],
      ['a1', 5],
    ]);
  });

  it('starts a new file when the old one is deleted while running', () => {
    store.record('aurora', [kp('a1', 3)]);
    fs.rmSync(file);
    store.record('aurora', [kp('a2', 3)]);
    expect(store.status).toBe('unavailable');
    vi.setSystemTime(NOW + HOUR);
    store.record('aurora', [kp('a3', 3)]);
    expect(store.status).toBe('ok');
    expect(fs.existsSync(file)).toBe(true);
    expect(store.read('aurora', 0).observations.map((o) => o.id)).toEqual(['a3']);
  });

  it('runs without history when the location cannot be used, and tries again later', () => {
    const blocker = path.join(dir, 'blocker');
    fs.writeFileSync(blocker, '');
    const broken = new HistoryStore(path.join(blocker, 'x.db'));
    broken.record('aurora', [kp('a1', 3)]);
    expect(broken.status).toBe('unavailable');

    fs.rmSync(blocker);
    broken.record('aurora', [kp('a1', 3)]);
    expect(broken.status).toBe('unavailable');
    vi.setSystemTime(NOW + HOUR);
    broken.record('aurora', [kp('a1', 3)]);
    expect(broken.status).toBe('ok');
    broken.close();
    broken.record('aurora', [kp('a2', 3)]);
    expect(broken.status).toBe('unavailable');
  });

  it('survives a failed write, warns once and recovers on the next one', () => {
    const other = new DatabaseSync(file);
    other.exec('BEGIN IMMEDIATE');
    warn.mockClear();
    store.record('aurora', [kp('a1', 3)]);
    store.record('aurora', [kp('a1', 3)]);
    expect(store.status).toBe('unavailable');
    expect(warn).toHaveBeenCalledTimes(1);
    store.read('aurora', 0);
    expect(store.status).toBe('unavailable');

    other.exec('ROLLBACK');
    other.close();
    store.record('aurora', [kp('a2', 3)]);
    expect(store.status).toBe('ok');
    expect(store.read('aurora', 0).observations.map((o) => o.id)).toEqual(['a2']);
  });

  it('never disables a collector, even if every write fails', async () => {
    class KpCollector extends BaseCollector {
      public readonly expectedLatencyMs = 1000;
      constructor() {
        super('kp', 'aurora', 1000, 2);
      }
      async fetch() {
        return [kp('a1', 3)];
      }
      validate() {
        return true;
      }
    }
    const other = new DatabaseSync(file);
    other.exec('BEGIN IMMEDIATE');
    const collector = new KpCollector();
    collector.onSuccess = (events) => store.record('aurora', events);
    const live = vi.fn();
    for (let i = 0; i < 3; i++) await collector.pollNow(live);
    other.close();

    expect(live).toHaveBeenCalledTimes(3);
    expect(collector.getStatus()).toMatchObject({ enabled: true, errorCount: 0 });
  });
});
