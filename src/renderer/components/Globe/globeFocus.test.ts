import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { focusOrientation } from './globeFocus';
import { latLonToVector3 } from './projection';

describe('focusOrientation', () => {
  it.each([
    [0, 0, [0, 0.4, 2.6]],
    [38.2, 142.4, [0, 0.4, 2.6]],
    [-62, -170, [0, 0.4, 2.6]],
    [85, 20, [0, 0.4, 2.6]],
    // After the viewer dragged the camera round to the side, and to the back.
    [36.5, 70.8, [2.2, 1.1, 0.9]],
    [-33, 151, [-0.5, -1.4, -3]],
  ])('puts %s, %s in front of the camera, north up', (lat, lon, position) => {
    const camera = new THREE.Vector3(...(position as [number, number, number]));
    const q = focusOrientation(lat, lon, camera, new THREE.Quaternion());
    const place = latLonToVector3(lat, lon, 1).applyQuaternion(q);
    expect(place.distanceTo(camera.clone().normalize())).toBeLessThan(1e-6);
    // The pole leans towards or away from the camera, never sideways.
    const north = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const sideways = new THREE.Vector3(camera.z, 0, -camera.x).normalize();
    expect(Math.abs(north.dot(sideways))).toBeLessThan(1e-6);
  });
});
