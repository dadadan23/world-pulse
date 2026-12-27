import { describe, expect, it } from 'vitest';
import type { Event, HistoricalEvent } from '@shared/types';
import {
  EMPTY_ROTATION,
  HISTORICAL_SLOTS,
  fillRotation,
  markSeen,
  turnRotation,
  withoutResting,
} from './rotation';

function site(id: string, lat = 0, lon = 0): HistoricalEvent {
  const location = { lat, lon };
  return {
    id,
    timestamp: 0,
    type: 'historical',
    source: 'test',
    location,
    severity: 1,
    title: id,
    data: {
      context: {
        id,
        title: id,
        category: 'transport',
        subcategory: 'shipwreck',
        location,
        date: '1900',
        summary: '',
        attribution: 'test',
        license: 'Public Domain',
        confidence: 'confirmed',
        sourceQuality: 'high',
      },
    },
  };
}

const quake = (lat: number, lon: number): Event => ({
  id: 'quake',
  timestamp: 0,
  type: 'earthquake',
  source: 'test',
  location: { lat, lon },
  severity: 5,
  title: 'quake',
  data: {},
});

const SITES = Array.from({ length: 18 }, (_, i) => site(`s${i}`, 0, i * 10));

describe('historical rotation', () => {
  it('shows a few sites and hides the rest, but no live events', () => {
    const events = [quake(50, 50), ...SITES];
    const rotation = fillRotation(EMPTY_ROTATION, events);
    expect(rotation.onDisplay).toHaveLength(HISTORICAL_SLOTS);
    const visible = withoutResting(events, rotation);
    expect(visible).toHaveLength(HISTORICAL_SLOTS + 1);
    expect(visible).toContain(events[0]);
  });

  it('leaves a full rotation alone', () => {
    const rotation = fillRotation(EMPTY_ROTATION, SITES);
    expect(fillRotation(rotation, SITES)).toBe(rotation);
  });

  it('puts sites near a live event first', () => {
    const rotation = fillRotation(EMPTY_ROTATION, [...SITES, quake(1, 171)]);
    expect(rotation.onDisplay[0]).toBe('s17');
  });

  it('spreads the sites out before it shows close neighbours', () => {
    const cluster = Array.from({ length: 10 }, (_, i) => site(`near-${i}`, 50, i / 10));
    const events = [...cluster, ...SITES.slice(0, 3), quake(50, 0)];
    const { onDisplay } = fillRotation(EMPTY_ROTATION, events);
    expect(onDisplay.slice(0, 4)).toEqual(['near-0', 's0', 's1', 's2']);
  });

  it('ignores the space station passing over', () => {
    const iss: Event = { ...quake(1, 171), type: 'iss' };
    expect(fillRotation(EMPTY_ROTATION, [...SITES, iss]).onDisplay[0]).toBe('s0');
  });

  it('swaps the longest shown site, and shows every site before any comes back', () => {
    const events = [...SITES, quake(1, 171)];
    let rotation = fillRotation(EMPTY_ROTATION, events);
    const first = rotation.onDisplay[0];
    const shown = [...rotation.onDisplay];
    for (let i = 0; i < SITES.length - HISTORICAL_SLOTS; i++) {
      rotation = turnRotation(rotation, events);
      shown.push(rotation.onDisplay.at(-1)!);
      expect(rotation.onDisplay).not.toContain(first);
    }
    expect(new Set(shown).size).toBe(SITES.length);
    expect(turnRotation(rotation, events).onDisplay.at(-1)).toBe(first);
  });

  it('lets a site that was opened leave first', () => {
    let rotation = fillRotation(EMPTY_ROTATION, SITES);
    rotation = markSeen(rotation, SITES[3]);
    rotation = turnRotation(rotation, SITES);
    expect(rotation.onDisplay).not.toContain('s3');
    expect(rotation.onDisplay).toContain('s0');
    expect(rotation.seen).toEqual([]);
  });

  it('keeps a site that is open now', () => {
    const rotation = markSeen(fillRotation(EMPTY_ROTATION, SITES), SITES[3]);
    const turned = turnRotation(rotation, SITES, ['s3', undefined]);
    expect(turned.onDisplay).toContain('s3');
    expect(turned.onDisplay).not.toContain('s0');
  });

  it('changes nothing when no other site is waiting', () => {
    const few = SITES.slice(0, 4);
    const rotation = fillRotation(EMPTY_ROTATION, few);
    expect(turnRotation(rotation, few)).toBe(rotation);
  });
});
