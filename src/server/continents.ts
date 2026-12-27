import type { GeoLocation } from '@shared/types';

export type Continent =
  'africa' | 'antarctica' | 'asia' | 'europe' | 'north-america' | 'oceania' | 'south-america';

/**
 * Reference points [lat, lon] spread over each continent and its islands. A place belongs to the
 * continent of the nearest one, so offshore earthquakes count towards the closest land.
 */
// prettier-ignore
const REFERENCE_POINTS: Record<Exclude<Continent, 'antarctica'>, [number, number][]> = {
  africa: [
    [36, 3], [36, 9.5], [33, -6], [30, 0], [28, -14], [28, 20], [27, 31], [15, -12], [13, 5], [12, 20],
    [10, 40], [0, 15], [0, 36], [-12, 18], [-12, 34], [-25, 20], [-30, 27], [-19, 47],
  ],
  asia: [
    [39, 35], [25, 45], [15, 47], [33, 53], [42, 45], [45, 65], [33, 68], [22, 78], [10, 78],
    [28, 88], [50, 87], [62, 75], [65, 100], [62, 130], [66, 170], [55, 160], [50, 108],
    [35, 105], [40, 118], [25, 112], [37, 128], [36, 139], [43, 143], [47, 152], [24, 121],
    [15, 102], [20, 96], [12, 123], [3, 102], [0, 114], [-2, 121], [-7, 108], [-8, 118],
    [-8, 126], [-3, 129],
  ],
  europe: [
    [64, -19], [54, -3], [40, -4], [46, 2], [51, 10], [62, 12], [66, 25], [52, 22], [42, 13],
    [38, 15], [39, 22], [35, 25], [45, 25], [50, 32], [57, 40], [52, 48], [62, 55], [38, -28],
    [78, 16],
  ],
  'north-america': [
    [64, -152], [55, -162], [52, -175], [52, 178], [58, -135], [54, -125], [65, -120],
    [55, -105], [50, -80], [55, -65], [72, -40], [65, -50], [76, -95], [40, -122], [34, -118],
    [40, -105], [33, -97], [42, -85], [40, -75], [30, -83], [23, -102], [17, -94], [28, -112],
    [14, -88], [9, -81], [21, -78], [18.5, -70], [18, -65], [13, -61], [32, -64],
  ],
  oceania: [
    [-25, 122], [-15, 133], [-25, 145], [-37, 145], [-33, 149], [-42, 173], [-38, 177],
    [-5, 142], [-5, 151], [-9, 160], [-16, 168], [-18, 178], [-21, -175], [-14, -172],
    [-30, -178], [14, 145], [7, 150], [20, -157], [-17, -149], [-27, -109], [-50, 165],
  ],
  'south-america': [
    [8, -72], [5, -60], [0, -78], [-1, -91], [-8, -76], [-5, -60], [-8, -40], [-18, -68],
    [-18, -48], [-27, -70], [-30, -58], [-38, -65], [-38, -73], [-50, -71],
  ],
};

/** South of this everything counts as Antarctica. */
const ANTARCTIC_LAT = -60;

type Vector = [number, number, number];

function toUnitVector(lat: number, lon: number): Vector {
  const phi = (lat * Math.PI) / 180;
  const lambda = (lon * Math.PI) / 180;
  return [Math.cos(phi) * Math.cos(lambda), Math.cos(phi) * Math.sin(lambda), Math.sin(phi)];
}

const POINTS = Object.entries(REFERENCE_POINTS).flatMap(([continent, points]) =>
  points.map(([lat, lon]) => ({
    continent: continent as Continent,
    vector: toUnitVector(lat, lon),
  }))
);

export function continentOf({ lat, lon }: Pick<GeoLocation, 'lat' | 'lon'>): Continent {
  if (lat < ANTARCTIC_LAT) return 'antarctica';
  const [x, y, z] = toUnitVector(lat, lon);
  // The largest dot product is the smallest angle.
  let best = -Infinity;
  let nearest: Continent = POINTS[0].continent;
  for (const { continent, vector } of POINTS) {
    const closeness = x * vector[0] + y * vector[1] + z * vector[2];
    if (closeness > best) {
      best = closeness;
      nearest = continent;
    }
  }
  return nearest;
}
