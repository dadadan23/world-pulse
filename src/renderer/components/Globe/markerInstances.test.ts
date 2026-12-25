import { describe, expect, it } from 'vitest';
import {
  MAX_MARKERS,
  buildMarkerInstances,
  getMarkerColor,
  hasPulseRing,
  markerFrame,
  pulseRingFrame,
  ringFrame,
  selectMarkerEvents,
} from './markerInstances';
import { OB_COLORS } from './palette';
import type { Event } from '@shared/types';

function event(id: string, lat: number, lon: number, severity?: number, timestamp = 0): Event {
  return {
    id,
    timestamp,
    type: 'earthquake',
    source: 'test',
    location: { lat, lon },
    severity,
    title: id,
    data: {},
  } as Event;
}

const out = () => ({ scale: 0, opacity: 0 });

describe('selectMarkerEvents', () => {
  it('orders featured first, then by severity and recency', () => {
    const picked = selectMarkerEvents(
      [
        event('low', 0, 0, 2),
        event('old', 0, 40, 6, 1),
        event('new', 0, 80, 6, 2),
        event('f', 0, 120, 1),
      ],
      'f'
    );
    expect(picked.map((e) => e.id)).toEqual(['f', 'new', 'old', 'low']);
  });

  it('drops near neighbours and events without a location', () => {
    const unlocated = { ...event('none', 0, 0, 9), location: undefined } as unknown as Event;
    const picked = selectMarkerEvents(
      [event('a', 10, 10, 8), event('b', 11, 11, 3), unlocated],
      undefined
    );
    expect(picked.map((e) => e.id)).toEqual(['a']);
  });

  it('never exceeds the instance buffer capacity', () => {
    const many = Array.from({ length: 200 }, (_, i) =>
      event(`e${i}`, -70 + Math.floor(i / 20) * 15, -180 + (i % 20) * 18, 3)
    );
    expect(selectMarkerEvents(many, 'e199')).toHaveLength(MAX_MARKERS);
  });
});

describe('buildMarkerInstances', () => {
  it('keeps instance order, so an instanceId resolves to its event', () => {
    const instances = buildMarkerInstances([event('a', 0, 0, 3), event('b', 0, 90, 8)], 'a', 1);
    expect(instances.map((i) => i.event.id)).toEqual(['a', 'b']);
    expect(instances[0].isFeatured).toBe(true);
    expect(instances[0].markerPosition.length()).toBeCloseTo(1.01);
  });
});

describe('severity cues', () => {
  it('keeps the canonical colours', () => {
    expect(getMarkerColor(8)).toBe(OB_COLORS.danger);
    expect(getMarkerColor(4)).toBe(OB_COLORS.amber);
    expect(getMarkerColor(3)).toBe(OB_COLORS.cyan);
    expect(getMarkerColor(9, true)).toBe(OB_COLORS.amber);
  });

  it('adds a pulse ring for severity 5 and above, or featured', () => {
    expect(hasPulseRing(event('a', 0, 0, 5), false)).toBe(true);
    expect(hasPulseRing(event('a', 0, 0, 4.9), false)).toBe(false);
    expect(hasPulseRing(event('a', 0, 0), true)).toBe(true);
  });
});

describe('animation frames', () => {
  it('spawns small and transparent, then settles', () => {
    expect(markerFrame(out(), false, 0, 0, false)).toEqual({ scale: 0.3, opacity: 0 });
    expect(markerFrame(out(), false, 5, 1, false)).toEqual({ scale: 1, opacity: 1 });
  });

  it('holds still with reduced motion', () => {
    for (const isFeatured of [true, false]) {
      expect(markerFrame(out(), isFeatured, 1.2, 0, true)).toEqual(
        markerFrame(out(), isFeatured, 7.9, 5, true)
      );
      expect(ringFrame(out(), isFeatured, 1.2, true)).toEqual(
        ringFrame(out(), isFeatured, 7.9, true)
      );
    }
    expect(pulseRingFrame(out(), 0.1, true)).toEqual(pulseRingFrame(out(), 1.7, true));
  });

  it('keeps featured markers bigger and pulse rings visible with reduced motion', () => {
    expect(markerFrame(out(), true, 0, 0, true).scale).toBeGreaterThan(1);
    const pulse = pulseRingFrame(out(), 0, true);
    expect(pulse.scale).toBeGreaterThan(1);
    expect(pulse.opacity).toBeGreaterThan(0.2);
  });
});
