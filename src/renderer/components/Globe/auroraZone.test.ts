import { describe, it, expect } from 'vitest';
import type { AuroraEvent } from '@shared/types';
import { auroraBoundaryLat, auroraCap, auroraHemispheres, auroraZoneOpacity } from './auroraZone';

describe('auroraZoneOpacity', () => {
  it('maps severity 0 to the minimum opacity (0.05)', () => {
    expect(auroraZoneOpacity(0)).toBeCloseTo(0.05, 5);
  });

  it('maps severity 10 to the maximum opacity (0.3)', () => {
    expect(auroraZoneOpacity(10)).toBeCloseTo(0.3, 5);
  });

  it('maps mid severity proportionally', () => {
    expect(auroraZoneOpacity(5)).toBeCloseTo(0.175, 5);
  });

  it('clamps out-of-range severity', () => {
    expect(auroraZoneOpacity(-5)).toBeCloseTo(0.05, 5);
    expect(auroraZoneOpacity(99)).toBeCloseTo(0.3, 5);
  });
});

describe('auroraHemispheres', () => {
  it('returns both poles for "both"', () => {
    expect(auroraHemispheres('both')).toEqual(['north', 'south']);
  });

  it('returns only the north pole for "north"', () => {
    expect(auroraHemispheres('north')).toEqual(['north']);
  });

  it('returns only the south pole for "south"', () => {
    expect(auroraHemispheres('south')).toEqual(['south']);
  });
});

describe('auroraBoundaryLat', () => {
  it.each([
    [0, 66],
    [3, 60],
    [5, 56],
    [9, 48],
    [-1, 66],
    [12, 48],
  ])('puts the edge for Kp %s at %s degrees', (kp, lat) => {
    expect(auroraBoundaryLat(kp)).toBe(lat);
  });
});

describe('auroraCap', () => {
  const event = (kpIndex: number, location: AuroraEvent['location']): AuroraEvent => ({
    id: 'aurora',
    timestamp: 0,
    type: 'aurora',
    source: 'test',
    title: 'test',
    location,
    data: { kpIndex, stormLevel: 'quiet', hemisphere: 'both' },
  });

  it('follows Kp around the magnetic pole, even without a location', () => {
    expect(auroraCap(event(5, null))).toEqual({ boundaryLat: 56, magnetic: true });
  });

  it('falls back to the event location around the geographic pole without Kp', () => {
    expect(auroraCap(event(NaN, { lat: -60, lon: 0 }))).toEqual({
      boundaryLat: 60,
      magnetic: false,
    });
    expect(auroraCap(event(NaN, null))).toBeNull();
  });
});
