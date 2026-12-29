import { describe, expect, it } from 'vitest';
import { formatEventAge, formatEventTime, formatHistoricalDate } from './time';
import type { Event, EventType } from '@shared/types';

const NOW = Date.parse('2026-01-02T12:00:00Z');
const MIN = 60_000;
const HOUR = 60 * MIN;

function event(type: EventType, offset: number, data: Record<string, unknown> = {}): Event {
  return {
    id: 'a',
    timestamp: NOW + offset,
    type,
    source: 'test',
    location: null,
    title: 'A title',
    data,
  };
}

describe('formatEventTime', () => {
  it('labels a recent time with the zone of the header clock', () => {
    expect(formatEventTime(event('earthquake', -5 * MIN), NOW)).toBe('11:55 UTC // 5m ago');
  });

  it.each([
    [-23 * HOUR, '13:00 UTC // 23h ago'],
    [-24 * HOUR, '1 JAN 12:00 UTC // 1d ago'],
    [-3 * 24 * HOUR, '30 DEC 2025 12:00 UTC // 3d ago'],
  ])('adds the date once an event is a day old (%s ms)', (offset, expected) => {
    expect(formatEventTime(event('volcano', offset), NOW)).toBe(expected);
  });

  it('gives a historical site its own date and never an age', () => {
    const titanic = event('historical', -5 * MIN, { context: { date: '1912-04-15' } });
    expect(formatEventTime(titanic, NOW)).toBe('15 APR 1912');
    expect(formatEventAge(titanic, NOW)).toBe('15 APR 1912');
  });

  it('shows no time for a historical site without a date', () => {
    expect(formatEventTime(event('historical', 0), NOW)).toBe('HISTORICAL');
  });

  it('says when an asteroid has yet to pass', () => {
    expect(formatEventAge(event('asteroid', 6 * HOUR), NOW)).toBe('in 6h');
    expect(formatEventAge(event('asteroid', -6 * HOUR), NOW)).toBe('6h ago');
  });

  it('says that the time of a cyclone or flood is an update, always with the date', () => {
    expect(formatEventTime(event('cyclone', -5 * HOUR), NOW)).toBe(
      'Updated 2 JAN 07:00 UTC // 5h ago'
    );
  });

  it('treats a future time on any other event as clock error', () => {
    expect(formatEventAge(event('earthquake', 2 * MIN), NOW)).toBe('now');
  });

  it('survives an unreadable timestamp', () => {
    expect(formatEventTime({ ...event('news', 0), timestamp: NaN }, NOW)).toBe('--');
  });
});

describe('formatHistoricalDate', () => {
  it.each([
    ['1912-04-15', '15 APR 1912'],
    ['1912-04', 'APR 1912'],
    ['1912', '1912'],
    ['-0480', '480 BC'],
    ['unknown', 'unknown'],
  ])('reads %s', (date, expected) => {
    expect(formatHistoricalDate(date)).toBe(expected);
  });
});
