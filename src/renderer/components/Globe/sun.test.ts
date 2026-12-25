import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { currentSunDirection, stepSunDirection } from './sun';

describe('sun direction updates', () => {
  it('updates a shader uniform that shares the vector', () => {
    const sun = currentSunDirection(new Date('2026-06-21T00:00:00Z'));
    const uniform = { value: sun };
    const next = currentSunDirection(new Date('2026-06-21T00:01:00Z'));
    stepSunDirection(sun, next, 1 / 60);
    expect(uniform.value.angleTo(next)).toBeCloseTo(0, 6);
  });

  it('eases a large change instead of jumping', () => {
    const sun = new THREE.Vector3(1, 0, 0);
    const target = new THREE.Vector3(0, 0, 1);
    stepSunDirection(sun, target, 1 / 60);
    expect(sun.angleTo(target)).toBeGreaterThan(1);
    expect(sun.angleTo(target)).toBeLessThan(Math.PI / 2);
    for (let i = 0; i < 600; i++) stepSunDirection(sun, target, 1 / 60);
    expect(sun.angleTo(target)).toBeCloseTo(0, 6);
  });

  it('snaps under reduced motion', () => {
    const sun = new THREE.Vector3(1, 0, 0);
    stepSunDirection(sun, new THREE.Vector3(0, 0, 1), 1 / 60, true);
    expect(sun.z).toBe(1);
  });
});
