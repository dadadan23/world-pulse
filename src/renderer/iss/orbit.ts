/**
 * Where the ISS is over the Earth at a given time, from NASA's trajectory (ADR-407).
 *
 * The trajectory is in the J2000 frame, fixed to the stars. Here it is turned into the Earth-fixed
 * frame: x through 0°N 0°E, y through 0°N 90°E, z through the north pole, in km.
 */

import type { IssState, IssTrajectory } from '@shared/types';

export interface Vector {
  x: number;
  y: number;
  z: number;
}

export interface GeoPoint {
  lat: number;
  lon: number;
}

export const DEG = Math.PI / 180;
const ARCSEC = DEG / 3600;
const J2000_MS = Date.UTC(2000, 0, 1, 12);
const DAY_MS = 86_400_000;

/** WGS84 ellipsoid. */
export const EARTH_RADIUS_KM = 6378.137;
const FLATTENING = 1 / 298.257223563;
const E2 = FLATTENING * (2 - FLATTENING);

/** States are 4 minutes apart. Across a much larger gap the position would be a guess. */
const MAX_GAP_MS = 10 * 60_000;

/** Position between two states that matches the position and velocity of both (cubic Hermite). */
function interpolate(a: IssState, b: IssState, time: number): Vector {
  const seconds = (b[0] - a[0]) / 1000;
  const t = (time - a[0]) / (b[0] - a[0]);
  const t2 = t * t;
  const t3 = t2 * t;
  const axis = (position: 1 | 2 | 3, velocity: 4 | 5 | 6) =>
    (2 * t3 - 3 * t2 + 1) * a[position] +
    (t3 - 2 * t2 + t) * seconds * a[velocity] +
    (3 * t2 - 2 * t3) * b[position] +
    (t3 - t2) * seconds * b[velocity];
  return { x: axis(1, 4), y: axis(2, 5), z: axis(3, 6) };
}

function rotateZ({ x, y, z }: Vector, angle: number): Vector {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: cos * x + sin * y, y: cos * y - sin * x, z };
}

function rotateY({ x, y, z }: Vector, angle: number): Vector {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return { x: cos * x - sin * z, y, z: sin * x + cos * z };
}

/**
 * J2000 to Earth-fixed: precession (IAU 1976), then the Earth's rotation (GMST, IAU 1982). Leaves
 * out nutation, polar motion and UT1-UTC, which together are under 0.01 degrees.
 */
function toEarthFixed(position: Vector, time: number): Vector {
  const days = (time - J2000_MS) / DAY_MS;
  const c = days / 36525;
  const zeta = (2306.2181 * c + 0.30188 * c * c) * ARCSEC;
  const theta = (2004.3109 * c - 0.42665 * c * c) * ARCSEC;
  const z = (2306.2181 * c + 1.09468 * c * c) * ARCSEC;
  const ofDate = rotateZ(rotateY(rotateZ(position, -zeta), theta), -z);
  const gmst = (280.46061837 + 360.98564736629 * days + 0.000387933 * c * c) % 360;
  return rotateZ(ofDate, gmst * DEG);
}

/** Earth-fixed position of the ISS, or null when the trajectory does not cover the time. */
export function issPositionAt({ states }: IssTrajectory, time: number): Vector | null {
  // First state after `time`.
  let low = 0;
  let high = states.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (states[middle][0] <= time) low = middle + 1;
    else high = middle;
  }
  const before = states[low - 1];
  const after = states[low];
  if (!before || !after || after[0] - before[0] > MAX_GAP_MS) return null;
  return toEarthFixed(interpolate(before, after, time), time);
}

/** Earth-fixed position of a place at sea level. */
export function surfacePosition({ lat, lon }: GeoPoint): Vector {
  const sin = Math.sin(lat * DEG);
  const cos = Math.cos(lat * DEG);
  const n = EARTH_RADIUS_KM / Math.sqrt(1 - E2 * sin * sin);
  return {
    x: n * cos * Math.cos(lon * DEG),
    y: n * cos * Math.sin(lon * DEG),
    z: n * (1 - E2) * sin,
  };
}

/** The place on a map that a position is above. */
export function placeBelow({ x, y, z }: Vector): GeoPoint {
  // Bowring's formula in one step: far better than a metre at the height of the ISS.
  const p = Math.hypot(x, y);
  const b = EARTH_RADIUS_KM * (1 - FLATTENING);
  const u = Math.atan2(z * EARTH_RADIUS_KM, p * b);
  const lat = Math.atan2(
    z + (E2 / (1 - E2)) * b * Math.sin(u) ** 3,
    p - E2 * EARTH_RADIUS_KM * Math.cos(u) ** 3
  );
  return { lat: lat / DEG, lon: Math.atan2(y, x) / DEG };
}
