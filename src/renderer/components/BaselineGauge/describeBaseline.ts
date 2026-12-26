import type { Baseline, BaselineType } from '@shared/types';

export const BASELINE_LABELS: Record<BaselineType, string> = {
  earthquake: 'QUAKES M2.5+',
  aurora: 'PEAK KP',
  volcano: 'VOLCANO ALERTS',
};

/** At or above this change the reading is shown in amber. */
const WELL_ABOVE = 0.5;

const number = (value: number) => String(Math.round(value * 10) / 10);

export interface BaselineText {
  value: string;
  comparison: string;
  tone: 'cyan' | 'amber';
}

/** The gauge's words: always enough to understand it without the bar or its colour. */
export function describeBaseline(baseline: Baseline): BaselineText {
  const { status, current, median, daysCollected, daysRequired } = baseline;
  const value = current === null ? '--' : number(current);
  if (status === 'learning' || median === null) {
    return {
      value,
      comparison: `LEARNING · ${daysCollected} OF ${daysRequired} DAYS`,
      tone: 'cyan',
    };
  }

  const normal = `NORMAL ${number(median)}`;
  if (current === null) return { value, comparison: `NO RECENT DATA · ${normal}`, tone: 'cyan' };
  const difference = current - median;
  const sign = difference < 0 ? '−' : '+';
  // A percentage of zero means nothing, so the difference itself is shown.
  const size =
    median === 0 ? number(difference) : `${Math.round(Math.abs(difference / median) * 100)}%`;
  return {
    value,
    comparison: `${difference === 0 ? 'NO CHANGE' : sign + size} · ${normal}`,
    tone: difference > 0 && difference >= median * WELL_ABOVE ? 'amber' : 'cyan',
  };
}
