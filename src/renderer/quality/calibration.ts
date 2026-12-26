/** Display refresh measurement from a calibration pause (SPEC-384 section 6.2). */

/** Intervals a pause collects before it ends. */
export const PAUSE_INTERVALS = 20;
/** Longer intervals are stalls, not refreshes, and are not collected. */
export const PAUSE_MAX_INTERVAL_MS = 100;
/** A pause ends after this long, whatever it has collected. */
export const PAUSE_TIMEOUT_MS = 2000;

const MIN_INTERVALS = 10;
const MAX_SPREAD = 1.15;
const MIN_REFRESH_MS = 4;
const MAX_REFRESH_MS = 42;

export type CalibrationResult =
  { refreshMs: number } | { rejected: 'too-few-intervals' | 'uneven' | 'out-of-range' };

/** Nearest-rank percentile; `fraction` is 0 to 1. */
export function percentile(values: readonly number[], fraction: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)];
}

/** The refresh interval seen while nothing was drawn, or why it can't be trusted. */
export function calibrateRefresh(intervals: readonly number[]): CalibrationResult {
  if (intervals.length < MIN_INTERVALS) return { rejected: 'too-few-intervals' };
  const refreshMs = percentile(intervals, 0.1);
  if (percentile(intervals, 0.5) > refreshMs * MAX_SPREAD) return { rejected: 'uneven' };
  if (refreshMs < MIN_REFRESH_MS || refreshMs > MAX_REFRESH_MS) return { rejected: 'out-of-range' };
  return { refreshMs };
}
