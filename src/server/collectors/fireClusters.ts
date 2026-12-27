import type { FireCluster } from '@shared/types';

/** One heat detection, as read from the satellite data. */
export interface FireDetection {
  lat: number;
  lon: number;
  time: number; // Unix ms
  power: number; // MW
  brightness: number; // K
  highConfidence: boolean;
}

/** Instance limit for the globe at full quality (SPEC-384). */
export const MAX_FIRE_CLUSTERS = 1000;

/** Height of a grid cell in degrees, about 220 km. The width in degrees grows toward the poles. */
const CELL_DEG = 2;
const ROWS = 180 / CELL_DEG;

function cellOf(lat: number, lon: number): string {
  const row = Math.min(ROWS - 1, Math.floor((lat + 90) / CELL_DEG));
  const rowCentre = ((row + 0.5) * CELL_DEG - 90) * (Math.PI / 180);
  const columns = Math.max(1, Math.round((360 / CELL_DEG) * Math.cos(rowCentre)));
  return `${row}:${Math.floor(((lon + 180) / 360) * columns) % columns}`;
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/**
 * Groups detections on a grid of roughly equal areas and keeps the most powerful groups,
 * strongest first, so that a display that can draw fewer takes the start of the list. A group
 * stands at its strongest detection, which is a real place on land rather than an average.
 */
export function clusterFires(
  detections: Iterable<FireDetection>,
  limit = MAX_FIRE_CLUSTERS
): FireCluster[] {
  const cells = new Map<string, { cluster: FireCluster; strongest: number }>();
  for (const { lat, lon, time, power, brightness, highConfidence } of detections) {
    const key = cellOf(lat, lon);
    let cell = cells.get(key);
    if (!cell) {
      cell = {
        cluster: { lat, lon, time, detections: 0, highConfidence: 0, power: 0, brightness },
        strongest: power,
      };
      cells.set(key, cell);
    }
    const { cluster } = cell;
    cluster.detections += 1;
    cluster.power += power;
    if (highConfidence) cluster.highConfidence += 1;
    cluster.time = Math.max(cluster.time, time);
    cluster.brightness = Math.max(cluster.brightness, brightness);
    if (power > cell.strongest) {
      cell.strongest = power;
      cluster.lat = lat;
      cluster.lon = lon;
    }
  }

  return [...cells.values()]
    .map(({ cluster }) => cluster)
    .sort((a, b) => b.power - a.power)
    .slice(0, limit)
    .map((cluster) => ({
      ...cluster,
      lat: round(cluster.lat, 3),
      lon: round(cluster.lon, 3),
      power: round(cluster.power, 1),
      brightness: round(cluster.brightness, 0),
    }));
}
