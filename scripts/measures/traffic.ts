/** Synthetic updates at the pace of the real sources, for the soak. Seeded, so runs are alike. */
import type { Event, SpaceWeather } from '../../src/shared/types';

/** The ISS updates most often, so everything else is a multiple of its 10 seconds. */
export const TICK_MS = 10_000;
export const TICKS_PER_DAY = (24 * 60 * 60_000) / TICK_MS;

const FIVE_MINUTES = 30;
const FIFTEEN_MINUTES = 90;
const DAY_MS = 24 * 60 * 60_000;
/** About what USGS lists worldwide at magnitude 2.5 and above. */
const QUAKES_PER_DAY = 70;

function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Returns the update batches due at each tick. `now` is the simulated time. */
export function createTraffic(seed = 1): (tick: number, now: number) => Event[][] {
  const random = seededRandom(seed);
  let quakes: Event[] = [];
  let made = 0;

  const quake = (time: number): Event => {
    // Each step up in magnitude is ten times rarer.
    const magnitude = Math.min(8, 2.5 - Math.log10(1 - random()));
    const region = `Synthetic region ${made}`;
    return {
      id: `quake-soak-${made++}`,
      timestamp: time,
      type: 'earthquake',
      source: 'soak',
      location: { lat: random() * 140 - 70, lon: random() * 360 - 180, name: region },
      severity: Math.max(0, Math.min(10, ((magnitude - 2.5) / 4.5) * 10)),
      title: `M${magnitude.toFixed(1)} - ${region}`,
      data: { magnitude, depth: 10, region },
    };
  };

  return (tick, now) => {
    const lon = ((tick * 0.65) % 360) - 180;
    const batches: Event[][] = [
      [
        {
          id: 'iss-position',
          timestamp: now,
          type: 'iss',
          source: 'soak',
          location: { lat: 51 * Math.sin(tick / 90), lon, name: 'International Space Station' },
          severity: 0,
          title: 'ISS - International Space Station',
          data: { altitude: 408, velocity: 27600, visibility: 'daylight' },
        },
      ],
    ];
    if (tick % FIVE_MINUTES === 0) {
      if (tick === 0) {
        for (let i = 0; i < QUAKES_PER_DAY; i++) quakes.push(quake(now - random() * DAY_MS));
      }
      if (random() < QUAKES_PER_DAY / (TICKS_PER_DAY / FIVE_MINUTES)) quakes.push(quake(now));
      // Like the real feed, every update repeats the whole last day.
      quakes = quakes.filter((event) => now - event.timestamp < DAY_MS);
      batches.push(quakes);

      const kpIndex = Math.round(random() ** 3 * 90) / 10;
      batches.push([
        {
          id: `aurora-${new Date(now).toISOString()}`,
          timestamp: now,
          type: 'aurora',
          source: 'soak',
          location: { lat: 60, lon: 0, name: 'Scandinavia/Alaska' },
          severity: (kpIndex / 9) * 10,
          title: `Aurora Activity: Kp ${kpIndex.toFixed(1)}`,
          data: { kpIndex, stormLevel: kpIndex >= 5 ? 'storm' : 'quiet', hemisphere: 'both' },
        },
      ]);
    }
    if (tick % FIFTEEN_MINUTES === 0) {
      batches.push(
        Array.from({ length: 4 }, (_, i): Event => {
          const name = `Synthetic volcano ${i}`;
          return {
            id: `volcano-soak-${i}`,
            timestamp: now,
            type: 'volcano',
            source: 'soak',
            location: { lat: 55 + i, lon: -160 + i * 4, name },
            severity: 4,
            title: `${name} - ADVISORY`,
            data: { volcanoName: name, alertLevel: 'advisory', colorCode: 'yellow' },
          };
        }),
        [
          {
            id: 'gdacs-TC-soak',
            timestamp: now,
            type: 'cyclone',
            source: 'soak',
            location: { lat: 15 + (tick % 1000) / 100, lon: 140 - (tick % 1000) / 50 },
            severity: 6,
            title: 'Cyclone SYNTHETIC',
            data: { name: 'Cyclone SYNTHETIC', alertLevel: 'orange', ended: false, peakWind: 180 },
          },
        ],
        Array.from({ length: 10 }, (_, i): Event => {
          const headline = `Synthetic headline ${tick}-${i}`;
          return {
            id: `news-soak-${tick}-${i}`,
            timestamp: now,
            type: 'news',
            source: 'soak',
            location: null,
            severity: 2,
            title: headline,
            data: {
              headline,
              publisher: 'Soak',
              url: 'https://example.com/',
              category: 'general',
              scope: 'global',
            },
          };
        })
      );
    }
    return batches;
  };
}

/** A space weather reading with a full day of history. */
export function createSpaceWeather(tick: number, now: number): SpaceWeather {
  const speed = 400 + Math.round(100 * Math.sin(tick / 500));
  return {
    solarWind: { speed, time: now, history: new Array<number>(48).fill(speed) },
    magneticField: { bz: Math.round(5 * Math.sin(tick / 200)), time: now },
    xray: { fluxClass: 'C1.0', time: now },
  };
}
