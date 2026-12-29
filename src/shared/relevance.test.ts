import { describe, expect, it } from 'vitest';
import { isOngoingDisaster, relevance } from './relevance';
import type { Event } from './types';

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
const event = (overrides: Partial<Event>): Event => ({
  id: 'e',
  timestamp: NOW,
  type: 'earthquake',
  source: 'test',
  location: null,
  severity: 5,
  title: 'e',
  data: {},
  ...overrides,
});

describe('relevance', () => {
  it('is the severity when new and fades by a point every four hours', () => {
    expect(relevance(event({}), NOW)).toBe(5);
    expect(relevance(event({ timestamp: NOW - 8 * HOUR }), NOW)).toBe(3);
  });

  it('does not gain from a clock that runs ahead', () => {
    expect(relevance(event({ timestamp: NOW + 8 * HOUR }), NOW)).toBe(5);
  });

  it('does not fade a volcano alert by its issue date, but does from when it was last listed', () => {
    const volcano = event({ type: 'volcano', timestamp: NOW - 900 * HOUR });
    expect(relevance(volcano, NOW)).toBe(5);
    expect(relevance(volcano, NOW, NOW - 4 * HOUR)).toBe(4);
  });

  it('does not fade a cyclone or flood until its alert has ended', () => {
    const old = { type: 'cyclone', severity: 6, timestamp: NOW - 40 * HOUR } as const;
    expect(relevance(event(old), NOW)).toBe(6);
    expect(isOngoingDisaster(event(old))).toBe(true);
    const over = event({ ...old, severity: 2, data: { ended: true } });
    expect(relevance(over, NOW)).toBe(-8);
    expect(isOngoingDisaster(over)).toBe(false);
    expect(isOngoingDisaster(event({ type: 'volcano' }))).toBe(false);
  });
});
