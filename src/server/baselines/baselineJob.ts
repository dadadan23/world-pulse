/** Recomputes baselines on a timer and hands them to the clients (#400, ADR-400). */

import type { BaselinesPayload } from '@shared/types';
import { RETENTION_DAYS, type HistoryStore } from '../history/historyStore';
import { BASELINE_TYPES, computeBaseline, windowStart } from './computeBaseline';

const DEFAULT_WINDOW_DAYS = 30;
/** A week more than the slowest rule in BASELINE_RULES, so a few missed days are no setback. */
const MIN_WINDOW_DAYS = 21;
/** One day less than is kept, because the window starts at midnight. */
const MAX_WINDOW_DAYS = RETENTION_DAYS - 1;

const INTERVAL_MS = 5 * 60 * 1000;
/** The first run waits for the first round of fetches. */
const FIRST_RUN_MS = 15 * 1000;

/** Reads `BASELINE_WINDOW_DAYS`; anything but a number of days falls back to the default. */
export function parseWindowDays(value: string | undefined): number {
  const days = Number(value?.trim() || NaN);
  if (!Number.isFinite(days)) return DEFAULT_WINDOW_DAYS;
  return Math.min(MAX_WINDOW_DAYS, Math.max(MIN_WINDOW_DAYS, Math.round(days)));
}

export function computeBaselines(
  store: Pick<HistoryStore, 'read' | 'status'>,
  now: number,
  windowDays: number
): BaselinesPayload {
  const since = windowStart(now, windowDays);
  const baselines = BASELINE_TYPES.map((type) =>
    computeBaseline(type, store.read(type, since), now, windowDays)
  );
  // Without a usable file "learning" would be untrue: nothing is being collected.
  return { baselines: store.status === 'ok' ? baselines : [], windowDays, timestamp: now };
}

/** Starts the job and returns a function that stops it. */
export function startBaselineJob(
  store: Pick<HistoryStore, 'read' | 'status'>,
  windowDays: number,
  publish: (payload: BaselinesPayload) => void
): () => void {
  const run = () => {
    try {
      publish(computeBaselines(store, Date.now(), windowDays));
    } catch (error) {
      console.warn('[Baselines] Update failed:', error);
    }
  };
  const first = setTimeout(run, FIRST_RUN_MS);
  const timer = setInterval(run, INTERVAL_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}
