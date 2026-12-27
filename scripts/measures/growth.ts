/** Decides whether a series of samples (memory in MiB, or a count) keeps growing. */

export interface Growth {
  first: number;
  last: number;
  /** Change over the settled part of the run, from its trend rather than from two single samples. */
  growth: number;
  growing: boolean;
}

/** Caches fill and code gets compiled at the start, so this share of the samples is left out. */
const WARM_UP_SHARE = 0.25;
/** Growth below this share, or below the limit for its unit, is noise in a run this short. */
const NOISE_SHARE = 0.05;
export const MEMORY_NOISE_MIB = 2;
export const NODE_NOISE = 150;

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Samples must be evenly spaced and taken after a garbage collection. */
export function measureGrowth(samples: readonly number[], noise: number): Growth {
  const settled = samples.slice(Math.floor(samples.length * WARM_UP_SHARE));
  if (settled.length < 4) throw new Error('Too few samples to judge growth');
  // The median slope of all pairs (Theil-Sen) ignores a few outliers.
  const slopes: number[] = [];
  for (let i = 0; i < settled.length; i++) {
    for (let j = i + 1; j < settled.length; j++) {
      slopes.push((settled[j] - settled[i]) / (j - i));
    }
  }
  const growth = median(slopes) * (settled.length - 1);
  return {
    first: settled[0],
    last: settled[settled.length - 1],
    growth,
    growing: growth > Math.max(noise, NOISE_SHARE * median(settled)),
  };
}
