/** Rolling-median baselines from stored history (#400, #402, ADR-400). Pure. */

import type { Baseline, BaselineType } from '@shared/types';
import type { HistoryRange, Observation } from '../history/historyStore';

const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

interface BaselineRule {
  /** One number for 24 hours of observations. */
  summarise: (observations: Observation[]) => number;
  /** Hours of 24 that must be covered before a day counts. */
  minHours: number;
  /** Complete days needed before the median is shown. */
  minDays: number;
}

/** A volcano has one row per day, `<id>@<date>`, and 24 hours can touch two dates. */
const countVolcanoes = (observations: Observation[]) =>
  new Set(observations.map((o) => o.id.split('@')[0])).size;

export const BASELINE_RULES: Record<BaselineType, BaselineRule> = {
  // Each fetch covers the last 24 hours, so short outages fill themselves in and a gap that
  // remains would make the count too low.
  earthquake: { summarise: (o) => o.length, minHours: 22, minDays: 7 },
  // Storms last hours, so half a day is enough to see the day's peak most of the time.
  aurora: { summarise: (o) => Math.max(...o.map((x) => x.value)), minHours: 12, minDays: 7 },
  // One fetch lists every elevated volcano. Alerts last for weeks, so a week says little.
  volcano: { summarise: countVolcanoes, minHours: 1, minDays: 14 },
};

export const BASELINE_TYPES = Object.keys(BASELINE_RULES) as BaselineType[];

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** Start of the oldest day in the window: `windowDays` complete UTC days before today. */
export function windowStart(now: number, windowDays: number): number {
  return Math.floor(now / DAY_MS) * DAY_MS - windowDays * DAY_MS;
}

export function computeBaseline(
  type: BaselineType,
  history: HistoryRange,
  now: number,
  windowDays: number
): Baseline {
  const rule = BASELINE_RULES[type];
  const start = windowStart(now, windowDays);

  const summary = (observations: Observation[], hours: number): number | null => {
    if (hours < rule.minHours) return null;
    const value = rule.summarise(observations);
    return Number.isFinite(value) ? value : null;
  };

  // Grouped in one pass. Today is not complete, so it falls outside `days`.
  const days = Array.from({ length: windowDays }, () => ({
    observations: [] as Observation[],
    hours: 0,
  }));
  const recent = { observations: [] as Observation[], hours: 0 };
  for (const o of history.observations) {
    days[Math.floor((o.time - start) / DAY_MS)]?.observations.push(o);
    if (o.time > now - DAY_MS && o.time <= now) recent.observations.push(o);
  }
  for (const hour of history.coveredHours) {
    const day = days[Math.floor((hour - start) / DAY_MS)];
    if (day) day.hours++;
    if (hour > now - DAY_MS && hour <= now) recent.hours++;
  }

  const daily = days.map((day) => summary(day.observations, day.hours));
  const known = daily.filter((value) => value !== null);
  const daysRequired = Math.min(rule.minDays, windowDays);
  const ready = known.length >= daysRequired;
  return {
    type,
    status: ready ? 'ready' : 'learning',
    current: summary(recent.observations, recent.hours),
    median: ready ? median(known) : null,
    daysCollected: known.length,
    daysRequired,
    daily,
  };
}
