/**
 * Event history store (#534, ADR-534).
 *
 * Keeps slim observations so baselines (#400) have something to compute from. History is
 * optional: no public method throws, so a storage fault can never affect live events.
 */

import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Event, EventType } from '@shared/types';
import { validateEventPayload } from '@shared/types';
import { EARTHQUAKE_LOOKBACK_HOURS } from '../collectors/earthquakes';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
/** Three times the default 30-day baseline window, so the window can be widened later. */
export const RETENTION_DAYS = 90;
/** Short, because a synchronous wait blocks the server's event loop. */
const LOCK_TIMEOUT_MS = 250;
const ERROR_LOG_INTERVAL_MS = HOUR_MS;
const REOPEN_INTERVAL_MS = HOUR_MS;

const SQLITE_CORRUPT = 11;
const SQLITE_NOTADB = 26;

/** Applied in order; `PRAGMA user_version` holds the number applied. Append only, never edit. */
const MIGRATIONS = [
  `CREATE TABLE observations (
     type  TEXT NOT NULL,
     id    TEXT NOT NULL,
     time  INTEGER NOT NULL,
     value REAL NOT NULL,
     lat   REAL,
     lon   REAL,
     PRIMARY KEY (type, id)
   ) STRICT, WITHOUT ROWID;
   CREATE INDEX observations_type_time ON observations (type, time);
   CREATE TABLE coverage (
     type TEXT NOT NULL,
     hour INTEGER NOT NULL,
     PRIMARY KEY (type, hour)
   ) STRICT, WITHOUT ROWID;`,
];

export type HistoryStatus = 'ok' | 'unavailable';

export interface Observation {
  id: string;
  /** Unix ms. */
  time: number;
  /** Magnitude, Kp index or volcano severity, depending on the type. */
  value: number;
  lat: number | null;
  lon: number | null;
}

export interface HistoryRange {
  observations: Observation[];
  /** Start (Unix ms) of each hour with a successful fetch. A missing hour means "unknown". */
  coveredHours: number[];
}

type Extractor = (event: Event, now: number) => Observation | null;

function observation(event: Event, id: string, time: number, value: unknown): Observation | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return {
    id,
    time: Math.trunc(time),
    value,
    lat: event.location?.lat ?? null,
    lon: event.location?.lon ?? null,
  };
}

/** Only these types are stored; ADR-534 explains why the others are not. */
const EXTRACTORS: Partial<Record<EventType, Extractor>> = {
  earthquake: (e) => observation(e, e.id, e.timestamp, e.data.magnitude),
  aurora: (e) => observation(e, e.id, e.timestamp, e.data.kpIndex),
  // The live id is per volcano, so the day is added to keep one row per volcano per day. Green
  // entries come from the collector's fallback list, which says nothing about elevated activity.
  volcano: (e, now) =>
    e.data.colorCode === 'green'
      ? null
      : observation(e, `${e.id}@${new Date(now).toISOString().slice(0, 10)}`, now, e.severity),
};

function isCorruption(error: unknown): boolean {
  const code = (error as { errcode?: unknown } | null)?.errcode;
  return code === SQLITE_CORRUPT || code === SQLITE_NOTADB;
}

function transaction(db: DatabaseSync, work: () => void): void {
  db.exec('BEGIN IMMEDIATE');
  try {
    work();
    db.exec('COMMIT');
  } catch (error) {
    // SQLite may already have rolled back (e.g. disk full), and that must not mask the cause.
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

function openDatabase(file: string): DatabaseSync {
  const db = new DatabaseSync(file, { timeout: LOCK_TIMEOUT_MS });
  try {
    const version = Number(db.prepare('PRAGMA user_version').get()?.user_version);
    if (version > MIGRATIONS.length) {
      throw new Error(`file has schema ${version}, newer than this app (${MIGRATIONS.length})`);
    }
    const check = db.prepare('PRAGMA quick_check(1)').get()?.quick_check;
    if (check !== 'ok') {
      throw Object.assign(new Error(`integrity check failed: ${String(check)}`), {
        errcode: SQLITE_CORRUPT,
      });
    }
    for (let next = version; next < MIGRATIONS.length; next++) {
      transaction(db, () => {
        db.exec(MIGRATIONS[next]);
        db.exec(`PRAGMA user_version = ${next + 1}`);
      });
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** Moves a corrupt file aside, replacing any earlier one so copies cannot pile up. */
function setAside(file: string): void {
  fs.renameSync(file, `${file}.corrupt`);
  // A leftover journal belongs to the old file and must not be replayed into the new one.
  fs.rmSync(`${file}-journal`, { force: true });
}

export class HistoryStore {
  private db: DatabaseSync | null = null;
  private closed = false;
  private healthy = false;
  private lastOpenAttemptAt = 0;
  private lastPrunedAt = 0;
  private lastErrorLoggedAt = 0;

  constructor(private readonly file: string) {
    this.open();
  }

  get status(): HistoryStatus {
    return this.healthy ? 'ok' : 'unavailable';
  }

  /** Records one successful fetch. An empty result is ignored: it can also mean a source fault. */
  record(type: EventType, events: Event[]): void {
    const extract = EXTRACTORS[type];
    if (!extract) return;
    // A lock or an unmounted disk at startup can clear up later on a display that runs for months.
    if (!this.db && Math.abs(Date.now() - this.lastOpenAttemptAt) >= REOPEN_INTERVAL_MS) {
      this.open();
    }

    this.attempt('write', (db) => {
      const now = Date.now();
      const rows = events
        .filter((e) => validateEventPayload(e).valid && e.type === type)
        .map((e) => extract(e, now))
        .filter((row): row is Observation => row !== null);
      if (rows.length === 0) return;

      const hour = Math.floor(now / HOUR_MS) * HOUR_MS;
      const firstHour =
        type === 'earthquake' ? hour - (EARTHQUAKE_LOOKBACK_HOURS - 1) * HOUR_MS : hour;

      transaction(db, () => {
        if (type === 'earthquake') {
          // Each response is the full recent list. Replacing that window drops events USGS has
          // withdrawn or re-issued under another id, which would otherwise be counted twice.
          db.prepare('DELETE FROM observations WHERE type = ? AND time >= ?').run(type, firstHour);
        }
        const upsert = db.prepare(
          `INSERT INTO observations (type, id, time, value, lat, lon) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (type, id) DO UPDATE SET
             time = excluded.time, value = excluded.value, lat = excluded.lat, lon = excluded.lon`
        );
        for (const r of rows) upsert.run(type, r.id, r.time, r.value, r.lat, r.lon);

        const cover = db.prepare('INSERT OR IGNORE INTO coverage (type, hour) VALUES (?, ?)');
        for (let h = firstHour; h <= hour; h += HOUR_MS) cover.run(type, h);

        // Pruned here and not at startup, where a wrong clock could erase good history: a fetch
        // has just succeeded, and HTTPS certificate checks fail when the clock is far off.
        if (Math.abs(now - this.lastPrunedAt) >= DAY_MS) this.prune(db, now);
      });
      // Only a committed write proves the file is usable, so reads never restore the status.
      this.healthy = true;
    });
  }

  /** Returns history at or after `since` (Unix ms), oldest first; empty if unavailable. */
  read(type: EventType, since: number): HistoryRange {
    const range: HistoryRange = { observations: [], coveredHours: [] };
    this.attempt('read', (db) => {
      const observations = db
        .prepare(
          `SELECT id, time, value, lat, lon FROM observations
           WHERE type = ? AND time >= ? ORDER BY time`
        )
        .all(type, since) as unknown as Observation[];
      const hours = db
        .prepare('SELECT hour FROM coverage WHERE type = ? AND hour >= ? ORDER BY hour')
        .all(type, since);
      range.observations = observations;
      range.coveredHours = hours.map((row) => Number(row.hour));
    });
    return range;
  }

  close(): void {
    this.closed = true;
    this.release();
  }

  private open(knownCorrupt = false): void {
    if (this.closed) return;
    this.lastOpenAttemptAt = Date.now();
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      try {
        this.db = knownCorrupt ? this.startAgain() : openDatabase(this.file);
      } catch (error) {
        if (knownCorrupt || !isCorruption(error)) throw error;
        this.db = this.startAgain();
      }
      this.healthy = true;
    } catch (error) {
      this.release();
      console.warn(`[History] Running without history, could not open ${this.file}:`, error);
    }
  }

  private startAgain(): DatabaseSync {
    console.warn(`[History] ${this.file} is corrupt; keeping it as .corrupt and starting again`);
    setAside(this.file);
    return openDatabase(this.file);
  }

  private release(): void {
    try {
      this.db?.close();
    } catch (error) {
      console.warn('[History] Close failed:', error);
    }
    this.db = null;
    this.healthy = false;
  }

  private prune(db: DatabaseSync, now: number): void {
    const cutoff = now - RETENTION_DAYS * DAY_MS;
    db.prepare('DELETE FROM observations WHERE time < ?').run(cutoff);
    db.prepare('DELETE FROM coverage WHERE hour < ?').run(cutoff);
    this.lastPrunedAt = now;
  }

  /** Runs one operation, turning any failure into a status and a rate-limited warning. */
  private attempt(action: string, work: (db: DatabaseSync) => void): void {
    if (!this.db) return;
    try {
      work(this.db);
    } catch (error) {
      if (isCorruption(error)) {
        // Some damage passes the check at open and only shows up when the page is used.
        this.release();
        this.open(true);
        return;
      }
      this.healthy = false;
      const now = Date.now();
      if (now - this.lastErrorLoggedAt >= ERROR_LOG_INTERVAL_MS) {
        this.lastErrorLoggedAt = now;
        console.warn(`[History] ${action} failed; will try again on the next update:`, error);
      }
    }
  }
}
