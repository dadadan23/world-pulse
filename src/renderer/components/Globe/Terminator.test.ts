import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildTerminatorPositions } from './Terminator';

describe('buildTerminatorPositions', () => {
  it.each([
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(0, 1, 0),
    new THREE.Vector3(0.5, -0.4, 0.7).normalize(),
  ])('lies 90 degrees from the sun on the given radius', (sun) => {
    const positions = buildTerminatorPositions(sun, 1.004);
    expect(positions.length % 6).toBe(0);
    for (let i = 0; i < positions.length; i += 3) {
      const p = new THREE.Vector3().fromArray(positions, i);
      expect(p.dot(sun)).toBeCloseTo(0, 5);
      expect(p.length()).toBeCloseTo(1.004, 5);
    }
  });
});
