/**
 * Pure layout maths for the wildfire squares, and the event made when one is selected. Kept free
 * of React and r3f so it can be unit tested without a WebGL context.
 */
import * as THREE from 'three';
import type { FireCluster, WildfireEvent } from '@shared/types';
import { latLonToVector3 } from './projection';

/** Squares on the globe at full quality, and once the quality ladder reaches L3 (SPEC-384). */
export const MAX_FIRES = 1000;
export const MAX_DEGRADED_FIRES = 250;

const MIN_SIZE = 0.007;
const MAX_SIZE = 0.024;
/** Power that gets the largest square, MW. A single small fire is about 1 MW. */
const MAX_POWER = 10_000;

/** Side of the square. Logarithmic, because power spans four orders of magnitude. */
export function fireSize(power: number): number {
  const t = Math.log10(Math.max(1, power)) / Math.log10(MAX_POWER);
  return MIN_SIZE + (MAX_SIZE - MIN_SIZE) * Math.min(1, t);
}

/** The clusters to draw. They arrive most powerful first, so a lower limit drops the weakest. */
export function visibleFires(clusters: FireCluster[], degraded: boolean): FireCluster[] {
  return clusters.slice(0, degraded ? MAX_DEGRADED_FIRES : MAX_FIRES);
}

const ORIGIN = new THREE.Vector3(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

/** Places a unit square flat on the globe, facing outward, just below the event markers. */
export function fireMatrix(
  out: THREE.Matrix4,
  { lat, lon, power }: FireCluster,
  radius: number
): THREE.Matrix4 {
  const position = latLonToVector3(lat, lon, radius * 1.005);
  const size = fireSize(power);
  return out
    .lookAt(position, ORIGIN, UP)
    .scale(new THREE.Vector3(size, size, 1))
    .setPosition(position);
}

const count = (n: number, one: string) =>
  `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;

/**
 * No severity on purpose: the satellites report heat, not danger, and a severity would colour the
 * panel and could start an alert.
 */
export function wildfireEvent(cluster: FireCluster, satellite: string): WildfireEvent {
  const { lat, lon, time, detections, highConfidence, power, brightness } = cluster;
  return {
    id: `wildfire:${lat},${lon}`,
    type: 'wildfire',
    timestamp: time,
    source: `NASA FIRMS, ${satellite}`,
    location: { lat, lon },
    title: `${count(detections, 'heat detection')} in this area`,
    description:
      `Seen by the ${satellite} satellite in the last 24 hours. ` +
      `High confidence: ${highConfidence.toLocaleString('en-US')} of ${detections.toLocaleString('en-US')}. ` +
      `Total power ${Math.round(power).toLocaleString('en-US')} MW, brightness up to ${brightness} K. ` +
      'Farm burning, gas flares and volcanoes also show up as heat.',
    data: cluster,
  };
}
