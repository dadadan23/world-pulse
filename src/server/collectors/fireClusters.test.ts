// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MAX_FIRE_CLUSTERS, clusterFires, type FireDetection } from './fireClusters';

const detection = (overrides: Partial<FireDetection> = {}): FireDetection => ({
  lat: 10.5,
  lon: 20.5,
  time: 1000,
  power: 5,
  brightness: 320,
  highConfidence: false,
  ...overrides,
});

describe('clusterFires', () => {
  it('adds up nearby detections and stands at the strongest one', () => {
    const clusters = clusterFires([
      detection({ time: 3000, brightness: 340.6 }),
      detection({ lat: 10.61234, lon: 20.7, power: 40.26, highConfidence: true }),
      detection({ lat: 10.7, power: 1, time: 2000 }),
    ]);
    expect(clusters).toEqual([
      {
        lat: 10.612,
        lon: 20.7,
        time: 3000,
        detections: 3,
        highConfidence: 1,
        power: 46.3,
        brightness: 341,
      },
    ]);
  });

  it('keeps distant fires apart, most powerful first', () => {
    const clusters = clusterFires([detection(), detection({ lat: -30, power: 50 })]);
    expect(clusters.map(({ lat }) => lat)).toEqual([-30, 10.5]);
  });

  it('covers about the same area at every latitude', () => {
    const near = (lat: number) =>
      clusterFires([detection({ lat, lon: 0.1 }), detection({ lat, lon: 2.9 })]).length;
    // 2.8 degrees of longitude is 310 km at the equator and 80 km at 75 degrees north.
    expect(near(1)).toBe(2);
    expect(near(75)).toBe(1);
  });

  it('accepts the edges of the map', () => {
    const corners = [90, -90].flatMap((lat) => [180, -180].map((lon) => detection({ lat, lon })));
    expect(clusterFires(corners).reduce((sum, { detections }) => sum + detections, 0)).toBe(4);
  });

  it('never returns more than the limit, and drops the weakest', () => {
    const everywhere: FireDetection[] = [];
    for (let lat = -89; lat < 90; lat += 1) {
      for (let lon = -179; lon < 180; lon += 1) {
        everywhere.push(detection({ lat, lon, power: Math.abs(lat) < 30 ? 100 : 1 }));
      }
    }
    const clusters = clusterFires(everywhere);
    expect(clusters).toHaveLength(MAX_FIRE_CLUSTERS);
    expect(Math.max(...clusters.map(({ lat }) => Math.abs(lat)))).toBeLessThan(30);
  });
});
