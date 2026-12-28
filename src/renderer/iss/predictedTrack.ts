import type { IssTrajectory } from '@shared/types';
import { issPositionAt, placeBelow, type GeoPoint } from './orbit';

const MINUTE_MS = 60_000;
/** The bright stretch: a short trail, and as far ahead as the approximation goes. */
const BEHIND_MS = 1.5 * MINUTE_MS;
const NEAR_MS = 7.5 * MINUTE_MS;
/** One orbit, PRD R4.6. */
const AHEAD_MS = 90 * MINUTE_MS;

export interface PredictedTrack {
  near: GeoPoint[];
  /** From the end of `near` to 90 minutes ahead, or less if the trajectory ends before that. */
  far: GeoPoint[] | null;
  /** Times of the ends of `near`, Unix ms. */
  start: number;
  nearEnd: number;
}

/** Places the ISS is above from one time to another, up to the first one that is not known. */
function sample(trajectory: IssTrajectory, from: number, to: number, step: number): GeoPoint[] {
  const points: GeoPoint[] = [];
  for (let time = from; time <= to; time += step) {
    const position = issPositionAt(trajectory, time);
    if (!position) break;
    points.push(placeBelow(position));
  }
  return points;
}

/** The ISS's real ground track around `now`, or null when the trajectory does not cover it. */
export function buildPredictedTrack(trajectory: IssTrajectory, now: number): PredictedTrack | null {
  const start = now - BEHIND_MS;
  const nearEnd = now + NEAR_MS;
  const step = MINUTE_MS / 2;
  const near = sample(trajectory, start, nearEnd, step);
  if (near.length < (nearEnd - start) / step + 1) return null;
  const far = sample(trajectory, nearEnd, now + AHEAD_MS, MINUTE_MS);
  return { near, far: far.length > 1 ? far : null, start, nearEnd };
}
