// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { Event, EventType } from '@shared/types';
import { ActivityLog } from './activityLog';

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 27, 12);

const event = (type: EventType, id: string, timestamp = NOW, severity?: number): Event => ({
  id,
  type,
  timestamp,
  severity,
  source: 'Test',
  location: null,
  title: `Title of ${id}`,
  data: {},
});
const times = (log: ActivityLog) => log.list().map((entry) => entry.timestamp);

describe('ActivityLog', () => {
  it('keeps every event of a busy day, without any text', () => {
    const log = new ActivityLog();
    const quakes = Array.from({ length: 300 }, (_, i) => event('earthquake', `q${i}`, NOW, 2));
    expect(log.record('earthquake', quakes, NOW)).toBe(true);
    expect(log.list()).toHaveLength(300);
    expect(log.list()[0]).toEqual({ id: 'q0', type: 'earthquake', timestamp: NOW, severity: 2 });
  });

  it('drops an earthquake that the source has withdrawn', () => {
    const log = new ActivityLog();
    log.record('earthquake', [event('earthquake', 'a', NOW - 1), event('earthquake', 'b')], NOW);
    log.record('earthquake', [event('earthquake', 'b')], NOW);
    expect(times(log)).toEqual([NOW]);
  });

  it('adds headlines up, counts each once and forgets them after a day', () => {
    const log = new ActivityLog();
    log.record('news', [event('news', 'a', NOW - 23 * HOUR), event('news', 'b')], NOW);
    log.record('news', [event('news', 'b'), event('news', 'c', NOW + 1)], NOW + 1);
    expect(times(log)).toEqual([NOW - 23 * HOUR, NOW, NOW + 1]);
    log.record('news', [event('news', 'c', NOW + 1)], NOW + HOUR);
    expect(times(log)).toEqual([NOW, NOW + 1]);
  });

  it('counts an article once when it is both a global and a local headline', () => {
    const log = new ActivityLog();
    log.record('news', [event('news', 'news-1x'), event('news', 'news-local-1x')], NOW);
    expect(log.list()).toHaveLength(1);
  });

  it('counts a volcano alert and an asteroid whatever their date', () => {
    const log = new ActivityLog();
    log.record('volcano', [event('volcano', 'v', NOW - 900 * HOUR)], NOW);
    log.record('asteroid', [event('asteroid', 'x', NOW + 90 * HOUR)], NOW);
    expect(log.list()).toHaveLength(2);
  });

  it('takes an empty result as real only from sources that throw on a fault', () => {
    const log = new ActivityLog();
    log.record('volcano', [event('volcano', 'v')], NOW);
    log.record('earthquake', [event('earthquake', 'q')], NOW);
    expect(log.record('earthquake', [], NOW)).toBe(false);
    expect(log.record('volcano', [], NOW)).toBe(true);
    expect(log.list().map((entry) => entry.type)).toEqual(['earthquake']);
  });

  it('ignores readings, fixed lists and invalid events', () => {
    const log = new ActivityLog();
    expect(log.record('iss', [event('iss', 'iss')], NOW)).toBe(false);
    expect(log.record('historical', [event('historical', 'h')], NOW)).toBe(false);
    log.record('news', [event('news', 'bad', NaN), event('news', 'good')], NOW);
    expect(log.list()).toHaveLength(1);
  });

  it('counts a cyclone for as long as it is listed', () => {
    const log = new ActivityLog();
    log.record('cyclone', [event('cyclone', 'c', NOW - 72 * HOUR)], NOW);
    expect(log.list()).toHaveLength(1);
    expect(log.record('cyclone', [], NOW)).toBe(true);
    expect(log.list()).toHaveLength(0);
  });
});
