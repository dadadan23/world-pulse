/**
 * When the ISS can be seen from a place (#408, ADR-407): it is at least 10° up and in sunlight, and
 * the sky there is dark. NASA's own list of sightings starts and ends at the same 10°.
 */

import type { IssTrajectory } from '@shared/types';
import { getSolarPosition } from '../utils/solarPosition';
import {
  DEG,
  EARTH_RADIUS_KM,
  issPositionAt,
  surfacePosition,
  type GeoPoint,
  type Vector,
} from './orbit';

export interface IssPass {
  /** From when to when the ISS is visible, Unix ms. */
  start: number;
  end: number;
  /** Highest point while visible, degrees above the horizon. */
  maxElevation: number;
  /** Compass directions in which it appears and disappears, e.g. 'NW'. */
  from: string;
  to: string;
}

const MIN_ELEVATION = 10;
/** Degrees of the sun below the horizon, the end of civil twilight. NASA lists no brighter passes. */
const MIN_SUN_DEPTH = 6;
/** Shorter than any sighting worth going outside for. */
const STEP_MS = 20_000;
const PRECISION_MS = 1000;

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

const dot = (a: Vector, b: Vector) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Unit vectors of a place's own horizon. */
function horizon({ lat, lon }: GeoPoint) {
  const [sinLat, cosLat] = [Math.sin(lat * DEG), Math.cos(lat * DEG)];
  const [sinLon, cosLon] = [Math.sin(lon * DEG), Math.cos(lon * DEG)];
  return {
    up: { x: cosLat * cosLon, y: cosLat * sinLon, z: sinLat },
    north: { x: -sinLat * cosLon, y: -sinLat * sinLon, z: cosLat },
    east: { x: -sinLon, y: cosLon, z: 0 },
  };
}

function sunDirection(time: number): Vector {
  const { lat, lon } = getSolarPosition(new Date(time));
  return horizon({ lat, lon }).up;
}

/** False while the ISS is in the Earth's shadow, taken as a cylinder. */
function inSunlight(iss: Vector, sun: Vector): boolean {
  const along = dot(iss, sun);
  return along > 0 || Math.sqrt(dot(iss, iss) - along * along) > EARTH_RADIUS_KM;
}

/** Every visible pass over the place that the trajectory covers, earliest first. */
export function findVisiblePasses(trajectory: IssTrajectory, place: GeoPoint): IssPass[] {
  const { states } = trajectory;
  if (states.length < 2) return [];
  const site = surfacePosition(place);
  const { up, north, east } = horizon(place);

  const look = (time: number) => {
    const iss = issPositionAt(trajectory, time);
    if (!iss) return null;
    const line = { x: iss.x - site.x, y: iss.y - site.y, z: iss.z - site.z };
    const elevation = Math.asin(dot(line, up) / Math.sqrt(dot(line, line))) / DEG;
    const azimuth = Math.atan2(dot(line, east), dot(line, north)) / DEG;
    return { iss, elevation, azimuth };
  };
  const isVisible = (time: number): boolean => {
    const seen = look(time);
    if (!seen || seen.elevation < MIN_ELEVATION) return false;
    const sun = sunDirection(time);
    return dot(sun, up) <= -Math.sin(MIN_SUN_DEPTH * DEG) && inSunlight(seen.iss, sun);
  };
  /** The moment between two times at which visibility changes, on the visible side. */
  const edge = (hidden: number, visible: number): number => {
    while (Math.abs(visible - hidden) > PRECISION_MS) {
      const middle = (hidden + visible) / 2;
      if (isVisible(middle)) visible = middle;
      else hidden = middle;
    }
    return Math.round(visible);
  };
  const direction = (time: number) =>
    COMPASS[Math.round(((look(time)?.azimuth ?? 0) + 360) / 45) % 8];

  const passes: IssPass[] = [];
  let start: number | null = null;
  const last = states[states.length - 1][0];
  for (let time = states[0][0]; time < last + STEP_MS; time += STEP_MS) {
    const visible = time < last && isVisible(time);
    if (visible && start === null) {
      start = time === states[0][0] ? time : edge(time - STEP_MS, time);
    } else if (!visible && start !== null) {
      const end = edge(Math.min(time, last), time - STEP_MS);
      let maxElevation = 0;
      for (let t = start; t <= end; t += 5000) {
        maxElevation = Math.max(maxElevation, look(t)?.elevation ?? 0);
      }
      passes.push({ start, end, maxElevation, from: direction(start), to: direction(end) });
      start = null;
    }
  }
  return passes;
}
