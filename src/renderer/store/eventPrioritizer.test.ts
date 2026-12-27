import { describe, it, expect } from 'vitest';
import { selectFeaturedEvent, rotateFeaturedEvent } from './eventPrioritizer';
import type { Event } from '@shared/types';

function makeEvent(overrides: Partial<Event> & { id: string }): Event {
  return {
    timestamp: Date.now(),
    type: 'earthquake',
    source: 'test',
    location: null,
    title: `Event ${overrides.id}`,
    data: {},
    ...overrides,
  };
}

describe('selectFeaturedEvent', () => {
  it('returns null for empty array', () => {
    expect(selectFeaturedEvent([])).toBeNull();
  });

  it('selects highest severity event', () => {
    const events = [
      makeEvent({ id: '1', severity: 3 }),
      makeEvent({ id: '2', severity: 8 }),
      makeEvent({ id: '3', severity: 5 }),
    ];
    expect(selectFeaturedEvent(events)?.id).toBe('2');
  });

  it('uses timestamp tiebreaker for equal severity', () => {
    const now = Date.now();
    const events = [
      makeEvent({ id: 'old', severity: 7, timestamp: now - 1000 }),
      makeEvent({ id: 'new', severity: 7, timestamp: now }),
    ];
    expect(selectFeaturedEvent(events)?.id).toBe('new');
  });

  it('falls back to most recent when no events in 30-min window', () => {
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    const events = [
      makeEvent({ id: 'older', severity: 9, timestamp: twoHoursAgo - 1000 }),
      makeEvent({ id: 'newer', severity: 2, timestamp: twoHoursAgo }),
    ];
    // Severity 9 wins even though both are stale (fallback uses full list)
    expect(selectFeaturedEvent(events)?.id).toBe('older');
  });

  it('prefers recent high-severity over old high-severity', () => {
    const now = Date.now();
    const events = [
      makeEvent({ id: 'old-high', severity: 9, timestamp: now - 2 * 60 * 60 * 1000 }),
      makeEvent({ id: 'new-medium', severity: 6, timestamp: now }),
    ];
    // new-medium is in the 30-min window, old-high is not
    expect(selectFeaturedEvent(events)?.id).toBe('new-medium');
  });
});

describe('rotateFeaturedEvent', () => {
  it('returns null for empty array', () => {
    expect(rotateFeaturedEvent([], null)).toBeNull();
  });

  it('returns null for empty array even with a current event', () => {
    expect(rotateFeaturedEvent([], makeEvent({ id: 'x' }))).toBeNull();
  });

  it('returns unchanged event when it is the only one', () => {
    const event = makeEvent({ id: 'sole', severity: 5 });
    expect(rotateFeaturedEvent([event], event)?.id).toBe('sole');
  });

  it('rotates to next highest-severity event', () => {
    const current = makeEvent({ id: 'current', severity: 8 });
    const next = makeEvent({ id: 'next', severity: 6 });
    const low = makeEvent({ id: 'low', severity: 2 });
    expect(rotateFeaturedEvent([current, next, low], current)?.id).toBe('next');
  });

  it('uses timestamp tiebreaker when rotating', () => {
    const now = Date.now();
    const current = makeEvent({ id: 'current', severity: 8, timestamp: now });
    const a = makeEvent({ id: 'a', severity: 5, timestamp: now - 2000, type: 'weather' });
    const b = makeEvent({ id: 'b', severity: 5, timestamp: now - 1000, type: 'volcano' });
    expect(rotateFeaturedEvent([current, a, b], current)?.id).toBe('b');
  });

  it('selects best from all events when current is null', () => {
    const events = [makeEvent({ id: 'low', severity: 2 }), makeEvent({ id: 'high', severity: 9 })];
    expect(rotateFeaturedEvent(events, null)?.id).toBe('high');
  });

  it('wraps around: after last candidate returns most recent fallback', () => {
    // All events outside the 30-min window -> fallback path kicks in
    const staleTs = Date.now() - 2 * 60 * 60 * 1000;
    const current = makeEvent({ id: 'current', severity: 9, timestamp: staleTs });
    const other = makeEvent({ id: 'other', severity: 3, timestamp: staleTs + 1000 });
    // current excluded -> only 'other' remains -> returned
    expect(rotateFeaturedEvent([current, other], current)?.id).toBe('other');
  });

  it('prefers fresh events over stale when rotating', () => {
    const now = Date.now();
    const staleTs = now - 2 * 60 * 60 * 1000;
    const current = makeEvent({ id: 'current', severity: 9, timestamp: now });
    // 'stale-high' has higher numeric severity but is outside the 30-min window
    const staleHigh = makeEvent({ id: 'stale-high', severity: 8, timestamp: staleTs });
    // 'fresh-mid' is inside the 30-min window
    const freshMid = makeEvent({
      id: 'fresh-mid',
      severity: 6,
      timestamp: now - 1000,
      type: 'weather',
    });
    expect(rotateFeaturedEvent([current, staleHigh, freshMid], current)?.id).toBe('fresh-mid');
  });
});

describe('rotateFeaturedEvent and recent events', () => {
  const events = [9, 8, 7].map((severity) => makeEvent({ id: `s${severity}`, severity }));

  it('skips events that had the slot lately', () => {
    expect(rotateFeaturedEvent(events, events[1], ['s9', 's8'])?.id).toBe('s7');
  });

  it('brings back the one featured longest ago when all have had a turn', () => {
    expect(rotateFeaturedEvent(events, events[2], ['s9', 's8', 's7'])?.id).toBe('s9');
    expect(rotateFeaturedEvent(events, events[0], ['s8', 's7', 's9'])?.id).toBe('s8');
  });
});

describe('selectFeaturedEvent and location', () => {
  const event = (id: string, severity: number, located: boolean, ageMs = 0): Event => ({
    id,
    timestamp: Date.now() - ageMs,
    type: located ? 'earthquake' : 'planet',
    source: 'test',
    location: located ? { lat: 0, lon: 0 } : null,
    severity,
    title: id,
    data: {},
  });

  it('prefers an older located event over a severe one with nowhere to point', () => {
    const picked = selectFeaturedEvent([
      event('planet', 8, false),
      event('quake', 5, true, 2 * 60 * 60 * 1000),
    ]);
    expect(picked?.id).toBe('quake');
  });

  it('still features an event without a location when none has one', () => {
    expect(selectFeaturedEvent([event('planet', 8, false)])?.id).toBe('planet');
  });
});

describe('selectFeaturedEvent and always-recent sources', () => {
  const at = { lat: 0, lon: 0 };
  const hoursAgo = (h: number) => Date.now() - h * 60 * 60 * 1000;

  it('prefers an older strong quake over recent weather and the ISS', () => {
    const picked = selectFeaturedEvent([
      makeEvent({ id: 'iss', type: 'iss', severity: 0, location: at }),
      makeEvent({ id: 'weather', type: 'weather', severity: 3, location: at }),
      makeEvent({ id: 'quake', severity: 8.9, location: at, timestamp: hoursAgo(5) }),
    ]);
    expect(picked?.id).toBe('quake');
  });

  it('still features severe local weather over an older quake', () => {
    const picked = selectFeaturedEvent([
      makeEvent({ id: 'storm', type: 'weather', severity: 7, location: at }),
      makeEvent({ id: 'quake', severity: 8.9, location: at, timestamp: hoursAgo(5) }),
    ]);
    expect(picked?.id).toBe('storm');
  });
});

describe('old strong events', () => {
  const HOUR = 60 * 60 * 1000;
  const place = { lat: 0, lon: 0 };

  it('gives way to a fresher event, however few newer ones their continent has had', () => {
    const now = Date.now();
    const old = Array.from({ length: 5 }, (_, i) =>
      makeEvent({
        id: `old-${i}`,
        severity: 7,
        location: place,
        timestamp: now - (20 + i) * 24 * HOUR,
      })
    );
    const fresh = makeEvent({
      id: 'fresh',
      severity: 5.5,
      location: place,
      timestamp: now - HOUR,
    });
    expect(selectFeaturedEvent([...old, fresh])?.id).toBe('fresh');
  });

  it('puts live events before historical sites', () => {
    const live = makeEvent({
      id: 'live',
      severity: 1,
      location: place,
      timestamp: Date.now() - 48 * HOUR,
    });
    const site = makeEvent({ id: 'site', type: 'historical', severity: 1, location: place });
    expect(selectFeaturedEvent([site, live])?.id).toBe('live');
  });
});
