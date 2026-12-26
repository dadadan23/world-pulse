import { describe, expect, it } from 'vitest';
import type { HistoryRange, Observation } from '../history/historyStore';
import { BASELINE_RULES, computeBaseline, median } from './computeBaseline';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const TODAY = Date.UTC(2026, 11, 26);
const NOW = TODAY + 12.5 * HOUR;

const obs = (time: number, value = 3, id = `o${time}`): Observation => ({
  id,
  time,
  value,
  lat: null,
  lon: null,
});

/** `perDay[0]` is yesterday; each day is fully covered unless `hours` says otherwise. */
function history(perDay: (Observation[] | null)[], hours = 24): HistoryRange {
  const range: HistoryRange = { observations: [], coveredHours: [] };
  perDay.forEach((observations, i) => {
    if (!observations) return;
    range.observations.push(...observations);
    for (let h = 0; h < hours; h++) range.coveredHours.push(TODAY - (i + 1) * DAY + h * HOUR);
  });
  return range;
}
/** `count` earthquakes on the day `daysAgo` before today. */
const quakes = (daysAgo: number, count: number) =>
  Array.from({ length: count }, (_, i) => obs(TODAY - daysAgo * DAY + i * 60_000));

describe('median', () => {
  it('handles odd, even and empty lists', () => {
    expect(median([9, 1, 5])).toBe(5);
    expect(median([1, 2, 10, 4])).toBe(3);
    expect(median([])).toBeNull();
  });
});

describe('computeBaseline', () => {
  const sevenDays = [40, 50, 60, 45, 300, 55, 52].map((n, i) => quakes(i + 1, n));

  it('compares the last 24 hours with the median day, so one swarm does not move it', () => {
    const range = history(sevenDays);
    for (let h = 0; h <= 12; h++) range.coveredHours.push(TODAY + h * HOUR);
    range.observations.push(...Array.from({ length: 70 }, (_, i) => obs(NOW - i * 60_000)));
    const result = computeBaseline('earthquake', range, NOW, 30);
    expect(result).toMatchObject({ status: 'ready', current: 70, median: 52, daysCollected: 7 });
    expect(result.daily).toHaveLength(30);
    expect(result.daily.at(-1)).toBe(40);
    expect(result.daily[0]).toBeNull();
  });

  it('is learning until there are enough days', () => {
    const result = computeBaseline('earthquake', history(sevenDays.slice(0, 6)), NOW, 30);
    expect(result).toMatchObject({
      status: 'learning',
      median: null,
      daysCollected: 6,
      daysRequired: 7,
    });
  });

  it('reports a new install as day zero', () => {
    const empty = { observations: [], coveredHours: [] };
    for (const type of ['earthquake', 'aurora', 'volcano'] as const) {
      expect(computeBaseline(type, empty, NOW, 30)).toMatchObject({
        status: 'learning',
        current: null,
        daysCollected: 0,
        daysRequired: BASELINE_RULES[type].minDays,
      });
    }
  });

  it('leaves out days with gaps instead of counting them as quiet', () => {
    const full = computeBaseline('earthquake', history(sevenDays, 22), NOW, 30);
    const gappy = computeBaseline('earthquake', history(sevenDays, 21), NOW, 30);
    expect([full.daysCollected, gappy.daysCollected]).toEqual([7, 0]);
  });

  it('drops days that leave the window and ignores times in the future', () => {
    const range = history([...sevenDays, ...Array(7).fill(null), quakes(15, 999)]);
    range.observations.push(obs(NOW + 40 * DAY));
    range.coveredHours.push(TODAY + 40 * DAY);
    expect(computeBaseline('earthquake', range, NOW, 14).daysCollected).toBe(7);
    expect(computeBaseline('earthquake', range, NOW, 15).daysCollected).toBe(8);
    expect(computeBaseline('earthquake', range, NOW + DAY, 14).daily.at(-1)).toBeNull();
  });

  it("uses the day's highest Kp for aurora", () => {
    const days = [2, 3, 7, 3, 4, 3, 2].map((peak, i) => [
      obs(TODAY - (i + 1) * DAY, 1),
      obs(TODAY - (i + 1) * DAY + HOUR, peak),
    ]);
    const range = history(days);
    expect(computeBaseline('aurora', range, NOW, 30)).toMatchObject({ median: 3, current: null });
    // Covered but without a single reading: unknown, not minus infinity.
    range.observations = [];
    expect(computeBaseline('aurora', range, NOW, 30).daysCollected).toBe(0);
  });

  it('counts each elevated volcano once, and a day with none as zero', () => {
    const volcanoDay = (daysAgo: number, ids: string[]) =>
      ids.map((id) => obs(TODAY - daysAgo * DAY + 23 * HOUR, 4, `${id}@day-${daysAgo}`));
    const days = Array.from({ length: 14 }, (_, i) => volcanoDay(i + 1, i < 8 ? [] : ['a', 'b']));
    days[0] = volcanoDay(1, ['a']);
    const range = history(days, 1);
    range.coveredHours.push(TODAY + 12 * HOUR);
    range.observations.push(obs(NOW, 4, 'a@today'), obs(NOW, 7, 'b@today'));
    expect(computeBaseline('volcano', range, NOW, 30)).toMatchObject({
      status: 'ready',
      current: 2,
      median: 0.5,
    });
    expect(computeBaseline('volcano', history(days.slice(1), 1), NOW, 30).status).toBe('learning');
  });
});
