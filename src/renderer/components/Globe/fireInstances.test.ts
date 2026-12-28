import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { validateEventPayload, type FireCluster } from '@shared/types';
import {
  MAX_DEGRADED_FIRES,
  MAX_FIRES,
  fireMatrix,
  fireSize,
  visibleFires,
  wildfireEvent,
} from './fireInstances';
import { latLonToVector3 } from './projection';

const cluster = (overrides: Partial<FireCluster> = {}): FireCluster => ({
  lat: 10,
  lon: 20,
  time: 1000,
  detections: 1234,
  highConfidence: 56,
  power: 7890.4,
  brightness: 367,
  ...overrides,
});

describe('fire squares', () => {
  it('caps the number drawn, and keeps the strongest when degraded', () => {
    const many = Array.from({ length: 3000 }, (_, i) => cluster({ power: 3000 - i }));
    expect(visibleFires(many, false)).toHaveLength(MAX_FIRES);
    expect(visibleFires(many, true)).toEqual(many.slice(0, MAX_DEGRADED_FIRES));
  });

  it('grows with power, within limits', () => {
    expect(fireSize(100)).toBeGreaterThan(fireSize(10));
    expect(fireSize(0)).toBe(fireSize(1));
    expect(fireSize(1e9)).toBe(fireSize(10_000));
  });

  it('lies flat on the globe and faces outward', () => {
    const matrix = fireMatrix(new THREE.Matrix4(), cluster(), 1);
    const position = new THREE.Vector3();
    const rotation = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    matrix.decompose(position, rotation, scale);
    const outward = latLonToVector3(10, 20, 1);
    expect(position.length()).toBeCloseTo(1.005);
    expect(position.angleTo(outward)).toBeCloseTo(0);
    expect(new THREE.Vector3(0, 0, 1).applyQuaternion(rotation).angleTo(outward)).toBeCloseTo(0);
    expect(scale.x).toBeCloseTo(fireSize(7890.4));
  });
});

describe('wildfireEvent', () => {
  it('describes the detections without claiming a severity', () => {
    const event = wildfireEvent(cluster(), 'NOAA-21');
    expect(validateEventPayload(event).valid).toBe(true);
    expect(event).toMatchObject({ type: 'wildfire', timestamp: 1000, location: { lat: 10 } });
    expect(event.severity).toBeUndefined();
    expect(event.title).toBe('1,234 heat detections in this area');
    expect(event.description).toContain('High confidence: 56 of 1,234');
    expect(event.description).toContain('7,890 MW, brightness up to 367 K');
  });

  it('counts one detection in the singular', () => {
    expect(wildfireEvent(cluster({ detections: 1 }), 'NOAA-21').title).toMatch(
      /^1 heat detection /
    );
  });
});
