import { describe, expect, it } from 'vitest';
import { ISS_FILE_START, issTrajectory } from '../../test/issTrajectory';
import { issPositionAt, placeBelow, surfacePosition } from './orbit';
import { findVisiblePasses } from './passes';
import { buildPredictedTrack } from './predictedTrack';

const trajectory = issTrajectory();
const MINUTE = 60_000;
const at = (clock: string) => Date.parse(`2026-12-24T${clock}Z`);

describe('ISS position', () => {
  it('matches the equator crossing that NASA names in the header', () => {
    // First ascending node: 13:05:57.696 on 18 December at 176.01277° W. Two states around it.
    const header = {
      publishedAt: 0,
      states: [
        ['2026-12-18T13:04Z', -1473.443, 6602.22, -701.024, -4.778756, -0.441967, 5.965167],
        ['2026-12-18T13:08Z', -2552.875, 6257.535, 738.725, -4.161522, -2.413223, 5.959326],
      ].map(([time, ...rest]) => [Date.parse(time as string), ...rest]),
    } as unknown as typeof trajectory;
    const place = placeBelow(issPositionAt(header, Date.parse('2026-12-18T13:05:57.696Z'))!);
    expect(place.lat).toBeCloseTo(0, 1);
    expect(place.lon).toBeCloseTo(-176.01277, 2);
  });

  it('is unknown before, after and in a large gap of the trajectory', () => {
    const { states } = trajectory;
    expect(issPositionAt(trajectory, states[0][0] - 1)).toBeNull();
    expect(issPositionAt(trajectory, states[states.length - 1][0])).toBeNull();
    const gap = { ...trajectory, states: states.filter((_, i) => i < 10 || i > 13) };
    expect(issPositionAt(gap, states[11][0])).toBeNull();
    expect(issPositionAt(gap, states[5][0])).not.toBeNull();
  });

  it('puts a place on the ground back where it was', () => {
    const place = placeBelow(surfacePosition({ lat: 51.5, lon: -120 }));
    expect(place.lat).toBeCloseTo(51.5, 4);
    expect(place.lon).toBeCloseTo(-120, 6);
  });
});

/** From NASA's sighting lists of the same day. NASA gives whole minutes and degrees. */
describe('visible passes', () => {
  it.each([
    [
      'Truro',
      50.263,
      -5.051,
      [
        ['05:41', 34, 'E|NE', 'E'],
        ['07:14', 63, 'W|NW', 'E|SE'],
      ],
    ],
    [
      'Moscow',
      55.756,
      37.617,
      [
        ['02:35', 22, 'E|SE', 'E|SE'],
        ['04:08', 28, 'W|SW', 'SE'],
      ],
    ],
    [
      'Tillamook',
      45.456,
      -123.844,
      [
        ['13:25', 19, 'NE', 'E|NE'],
        ['14:58', 51, 'NW', 'E'],
      ],
    ],
    ['Denver', 39.739, -104.99, [['13:25', 16, 'N|NW', 'E|NE']]],
    [
      'Sydney',
      -33.87,
      151.21,
      [
        ['09:37', 19, 'S|SW', 'E'],
        ['11:13', 39, 'W|SW', 'W|NW'],
      ],
    ],
  ] as const)('finds the ones NASA lists for %s, and no others', (_city, lat, lon, listed) => {
    const passes = findVisiblePasses(trajectory, { lat, lon });
    expect(passes).toHaveLength(listed.length);
    listed.forEach(([time, elevation, from, to], i) => {
      const seconds = (passes[i].start - at(time)) / 1000;
      expect(seconds).toBeGreaterThan(-20);
      expect(seconds).toBeLessThan(70);
      expect(Math.abs(passes[i].maxElevation - elevation)).toBeLessThan(6);
      expect(from.split('|')).toContain(passes[i].from);
      expect(to.split('|')).toContain(passes[i].to);
    });
  });

  it('finds none where the sun does not set', () => {
    expect(findVisiblePasses(trajectory, { lat: -75, lon: 0 })).toEqual([]);
  });

  it('finds none without a trajectory', () => {
    expect(findVisiblePasses({ states: [], publishedAt: 0 }, { lat: 0, lon: 0 })).toEqual([]);
  });
});

describe('buildPredictedTrack', () => {
  const now = ISS_FILE_START + 60 * MINUTE;

  it('runs from behind the station to 90 minutes ahead without a break', () => {
    const { near, far, start, nearEnd } = buildPredictedTrack(trajectory, now)!;
    expect(start).toBeLessThan(now);
    expect(near[0]).toEqual(placeBelow(issPositionAt(trajectory, start)!));
    expect(far![0]).toEqual(near[near.length - 1]);
    expect(nearEnd + (far!.length - 1) * MINUTE).toBeGreaterThan(now + 89 * MINUTE);
  });

  it('is shorter near the end of the trajectory, and missing when it does not reach', () => {
    const end = trajectory.states[trajectory.states.length - 1][0];
    expect(buildPredictedTrack(trajectory, end - 30 * MINUTE)!.far!.length).toBeLessThan(25);
    expect(buildPredictedTrack(trajectory, end - 2 * MINUTE)).toBeNull();
    expect(buildPredictedTrack(trajectory, 0)).toBeNull();
  });
});
