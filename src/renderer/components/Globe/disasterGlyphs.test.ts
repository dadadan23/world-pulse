import { describe, expect, it } from 'vitest';
import type { Event, EventType } from '@shared/types';
import { glyphGeometry, glyphKind, isMirrored } from './disasterGlyphs';

const event = (type: EventType, lat: number) => ({ type, location: { lat, lon: 0 } }) as Event;

describe('disaster glyphs', () => {
  it('are only for cyclones and floods', () => {
    expect(glyphKind(event('cyclone', 0))).toBe('cyclone');
    expect(glyphKind(event('flood', 0))).toBe('flood');
    expect(glyphKind(event('earthquake', 0))).toBeNull();
  });

  it.each(['cyclone', 'flood'] as const)('%s is a small, flat, valid shape', (kind) => {
    const geometry = glyphGeometry(kind);
    const position = geometry.getAttribute('position');
    expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect(max.z - min.z).toBe(0);
    expect(Math.max(max.x, -min.x, max.y, -min.y)).toBeLessThan(0.07);
    expect(geometry.index!.count / 3).toBeLessThan(250);
  });

  it('mirrors cyclones south of the equator only', () => {
    expect(isMirrored(event('cyclone', -15))).toBe(true);
    expect(isMirrored(event('cyclone', 15))).toBe(false);
    expect(isMirrored(event('flood', -15))).toBe(false);
  });
});
