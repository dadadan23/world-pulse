import { describe, expect, it } from 'vitest';
import type { Event } from '@shared/types';
import { EVENTS_PER_CONTINENT, EventCache } from './eventRetention';

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 27, 12);
const JAPAN = { lat: 36, lon: 139 };
const CHILE = { lat: -33, lon: -71 };

function makeEvent(overrides: Partial<Event> & { id: string }): Event {
  return {
    timestamp: NOW,
    type: 'earthquake',
    source: 'test',
    location: JAPAN,
    severity: 3,
    title: overrides.id,
    data: {},
    ...overrides,
  };
}

const many = (count: number, prefix: string, overrides: Partial<Event> = {}) =>
  Array.from({ length: count }, (_, i) => makeEvent({ id: `${prefix}-${i}`, ...overrides }));

const ids = (cache: EventCache) => cache.events.map((e) => e.id);

describe('EventCache', () => {
  it('keeps old events while nothing new needs the room', () => {
    const cache = new EventCache();
    cache.add([makeEvent({ id: 'old', timestamp: NOW - 100 * HOUR })], NOW);
    const update = cache.add([makeEvent({ id: 'new' })], NOW + 100 * HOUR);
    expect(update.expired).toEqual([]);
    expect(ids(cache)).toEqual(['new', 'old']);
  });

  it('replaces the least relevant event of a full continent', () => {
    const cache = new EventCache();
    cache.add(
      [
        ...many(EVENTS_PER_CONTINENT - 1, 'asia'),
        makeEvent({ id: 'faded', timestamp: NOW - 20 * HOUR }),
      ],
      NOW
    );
    const update = cache.add([makeEvent({ id: 'new' })], NOW);
    expect(update).toEqual({ added: [expect.objectContaining({ id: 'new' })], expired: ['faded'] });
    expect(ids(cache)).not.toContain('faded');
  });

  it('never replaces an event because of news on another continent', () => {
    const cache = new EventCache();
    cache.add([makeEvent({ id: 'chile', location: CHILE, timestamp: NOW - 90 * HOUR })], NOW);
    const update = cache.add(many(EVENTS_PER_CONTINENT * 2, 'asia', { severity: 9 }), NOW);
    expect(update.expired).toEqual([]);
    expect(ids(cache)).toContain('chile');
  });

  it('holds back a new event that matters less than everything on its full continent', () => {
    const cache = new EventCache();
    cache.add(many(EVENTS_PER_CONTINENT, 'strong', { severity: 8 }), NOW);
    expect(cache.add([makeEvent({ id: 'tremor', severity: 0 })], NOW)).toEqual({
      added: [],
      expired: [],
    });
    expect(ids(cache)).not.toContain('tremor');
  });

  it('keeps a strong event over a weak recent one until it has faded', () => {
    const cache = new EventCache();
    const strong = makeEvent({ id: 'strong', severity: 8 });
    cache.add([strong, ...many(EVENTS_PER_CONTINENT - 1, 'peer', { severity: 9 })], NOW);

    const soon = NOW + 6 * HOUR;
    cache.add([makeEvent({ id: 'weak-soon', severity: 3, timestamp: soon })], soon);
    expect(ids(cache)).toContain('strong');

    const later = NOW + 24 * HOUR;
    cache.add([makeEvent({ id: 'weak-later', severity: 3, timestamp: later })], later);
    expect(ids(cache)).not.toContain('strong');
  });

  it('does not bring a replaced event back when its source sends it again', () => {
    const cache = new EventCache();
    const faded = makeEvent({ id: 'faded', timestamp: NOW - 20 * HOUR });
    const asia = many(EVENTS_PER_CONTINENT, 'asia');
    cache.add([faded, ...asia], NOW);
    const later = NOW + HOUR;
    expect(cache.add([...asia, faded], later).added.map((e) => e.id)).not.toContain('faded');
  });

  it('treats a volcano as current for as long as it is listed', () => {
    const cache = new EventCache();
    const volcano = makeEvent({
      id: 'v',
      type: 'volcano',
      severity: 4,
      timestamp: NOW - 900 * HOUR,
    });
    cache.add([volcano, ...many(EVENTS_PER_CONTINENT, 'asia')], NOW);
    expect(ids(cache)).toContain('v');

    const later = NOW + 24 * HOUR;
    cache.add(many(EVENTS_PER_CONTINENT, 'later', { timestamp: later }), later);
    expect(ids(cache)).not.toContain('v');
  });

  it('keeps only the latest reading of a moving or measured source', () => {
    const cache = new EventCache();
    cache.add([makeEvent({ id: 'aurora-1', type: 'aurora', severity: 9 })], NOW);
    const update = cache.add([makeEvent({ id: 'aurora-2', type: 'aurora', severity: 1 })], NOW);
    expect(update.expired).toEqual(['aurora-1']);
    expect(ids(cache)).toEqual(['aurora-2']);
  });

  it('never expires historical sites, and they take no room from live events', () => {
    const cache = new EventCache();
    cache.add(many(30, 'site', { type: 'historical', severity: 1 }), NOW - 90 * HOUR);
    cache.add(many(EVENTS_PER_CONTINENT, 'asia'), NOW);
    expect(cache.events).toHaveLength(30 + EVENTS_PER_CONTINENT);
  });

  it('replaces the oldest headlines first', () => {
    const cache = new EventCache();
    const headline = (id: string, hoursAgo: number) =>
      makeEvent({
        id,
        type: 'news',
        location: null,
        severity: undefined,
        timestamp: NOW - hoursAgo * HOUR,
      });
    cache.add(
      Array.from({ length: 20 }, (_, i) => headline(`h${i}`, i + 1)),
      NOW
    );
    expect(cache.add([headline('new', 0)], NOW).expired).toEqual(['h19']);
  });

  it('keeps a serious flood of last week, and lets it go once its alert has ended', () => {
    const flood = { id: 'flood', type: 'flood', severity: 6, timestamp: NOW - 170 * HOUR } as const;
    const cache = new EventCache();
    cache.add([makeEvent({ ...flood, data: { ended: false } })], NOW);
    cache.add(many(EVENTS_PER_CONTINENT, 'first', { severity: 5 }), NOW);
    expect(ids(cache)).toContain('flood');
    const over = makeEvent({ ...flood, severity: 2, data: { ended: true } });
    expect(cache.add([over], NOW).expired).toEqual([]);
    expect(cache.add([makeEvent({ id: 'new', severity: 5 })], NOW).expired).toEqual(['flood']);
  });
});
