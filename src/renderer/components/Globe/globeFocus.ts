import * as THREE from 'three';
import { lonToGlobeRotationY } from './globeRotation';

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const step = new THREE.Quaternion();

/**
 * Orientation of the globe that puts a place at the centre of the screen, north up, for a camera
 * that looks at the globe's centre from `camera`. Written to `out`.
 */
export function focusOrientation(
  lat: number,
  lon: number,
  camera: THREE.Vector3,
  out: THREE.Quaternion
): THREE.Quaternion {
  const azimuth = Math.atan2(camera.x, camera.z);
  const elevation = Math.asin(THREE.MathUtils.clamp(camera.y / (camera.length() || 1), -1, 1));
  // Applied right to left: bring the longitude to the front, tilt the latitude to the camera's
  // height, then turn to the side the camera is on.
  return out
    .setFromAxisAngle(Y_AXIS, azimuth)
    .multiply(step.setFromAxisAngle(X_AXIS, THREE.MathUtils.degToRad(lat) - elevation))
    .multiply(step.setFromAxisAngle(Y_AXIS, lonToGlobeRotationY(lon)));
}
