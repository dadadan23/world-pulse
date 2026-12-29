import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  MAX_MARKERS,
  buildMarkerInstances,
  getMarkerColor,
  MAX_ANIMATED_RINGS,
  MAX_DEGRADED_RINGS,
  planPulseRings,
  pulseRingParams,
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
});

describe('pulse rings', () => {
  const still = { reducedMotion: false, degraded: false };
  /** Markers far enough apart to all be kept. */
  const markers = (severities: number[], featuredId?: string) =>
    buildMarkerInstances(
      severities.map((severity, i) => event(`e${i}`, 0, i * 20, severity)),
      featuredId,
      1
    );

  it('grows in count and reach with severity', () => {
    expect(pulseRingParams(4.9, false).count).toBe(0);
    expect(pulseRingParams(5, false).count).toBe(1);
    expect(pulseRingParams(7, false).count).toBe(2);
    expect(pulseRingParams(9, false).count).toBe(3);
    expect(pulseRingParams(9, false).maxScale).toBeGreaterThan(pulseRingParams(5, false).maxScale);
    expect(pulseRingParams(undefined, true).count).toBe(1);
  });

  it('gives the budget to the most severe events and spaces their rings', () => {
    const rings = planPulseRings(markers([5, 9, 9, 7, 6]), still);
    expect(rings).toHaveLength(MAX_ANIMATED_RINGS);
    expect(rings.map((r) => r.marker.event.severity)).toEqual([9, 9, 9, 9, 9, 9, 7, 7]);
    expect(rings.slice(0, 3).map((r) => r.phase)).toEqual([0, 1 / 3, 2 / 3]);
  });

  it('puts the featured event first and colours its ring by severity', () => {
    const [ring] = planPulseRings(markers([9, 8], 'e1'), still);
    expect(ring.marker.isFeatured).toBe(true);
    expect(ring.marker.severityColor.getHexString()).toBe(
      new THREE.Color(OB_COLORS.danger).getHexString()
    );
  });

  it('keeps one static ring per severe event under reduced motion', () => {
    const rings = planPulseRings(markers([9, 8, 7, 6, 5]), {
      reducedMotion: true,
      degraded: false,
    });
    expect(rings).toHaveLength(5);
  });

  it('keeps only a few static rings once the quality ladder degrades them', () => {
    const rings = planPulseRings(markers([9, 8, 7, 6, 5]), {
      reducedMotion: false,
      degraded: true,
    });
    expect(rings.map((r) => r.marker.event.severity)).toEqual([9, 8, 7]);
    expect(rings).toHaveLength(MAX_DEGRADED_RINGS);
  });

  it('expands over the period and holds still when static', () => {
    const ring = { phase: 0, maxScale: 3 };
    expect(pulseRingFrame(out(), ring, 0, false)).toEqual({ scale: 1, opacity: 0.6 });
    expect(pulseRingFrame(out(), ring, 1.5, false).scale).toBe(2);
    expect(pulseRingFrame(out(), ring, 0.1, true)).toEqual(pulseRingFrame(out(), ring, 2.7, true));
    expect(pulseRingFrame(out(), ring, 0, true).opacity).toBeGreaterThan(0.2);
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
  });

  it('keeps featured markers bigger with reduced motion', () => {
    expect(markerFrame(out(), true, 0, 0, true).scale).toBeGreaterThan(1);
  });
});
