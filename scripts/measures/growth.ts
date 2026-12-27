/** Decides whether a series of memory samples keeps growing. */

export interface Growth {
  firstMiB: number;
  lastMiB: number;
  /** Change over the settled part of the run, from its trend rather than from two single samples. */
  growthMiB: number;
  growing: boolean;
}

/** Caches fill and code gets compiled at the start, so this share of the samples is left out. */
const WARM_UP_SHARE = 0.25;
/** Growth below both of these is noise in a run this short. */
const NOISE_MIB = 2;
const NOISE_SHARE = 0.05;

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Samples must be evenly spaced and taken after a garbage collection. */
export function measureGrowth(samplesMiB: readonly number[]): Growth {
  const settled = samplesMiB.slice(Math.floor(samplesMiB.length * WARM_UP_SHARE));
  if (settled.length < 4) throw new Error('Too few memory samples to judge growth');
  // The median slope of all pairs (Theil-Sen) ignores a few outliers.
  const slopes: number[] = [];
  for (let i = 0; i < settled.length; i++) {
    for (let j = i + 1; j < settled.length; j++) {
      slopes.push((settled[j] - settled[i]) / (j - i));
    }
  }
  const growthMiB = median(slopes) * (settled.length - 1);
  return {
    firstMiB: settled[0],
    lastMiB: settled[settled.length - 1],
    growthMiB,
    growing: growthMiB > Math.max(NOISE_MIB, NOISE_SHARE * median(settled)),
  };
}
