import type { Baseline } from '@shared/types';
import { BASELINE_LABELS, describeBaseline } from './describeBaseline';

const WIDTH = 100;
const HEIGHT = 18;
/** Keeps the line's thickness inside the drawing. */
const INSET = 1.5;

/** Path through the known days. A day without data leaves a gap, never a zero. */
export function sparklinePath(daily: readonly (number | null)[], max: number): string {
  const step = WIDTH / Math.max(1, daily.length - 1);
  return daily
    .map((value, i) => {
      if (value === null) return '';
      const x = (i * step).toFixed(1);
      const y = (HEIGHT - INSET - (value / max) * (HEIGHT - 2 * INSET)).toFixed(1);
      const joined = i > 0 && daily[i - 1] !== null;
      // The zero-length line makes a day without neighbours show up as a dot.
      return joined ? `L${x} ${y}` : `M${x} ${y}h0`;
    })
    .join('');
}

/** Small line chart from 0 to `max`, for reading a trend beside the number it belongs to. */
export function Sparkline({ values, max }: { values: readonly (number | null)[]; max: number }) {
  return (
    <svg
      className="ob-sparkline"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      style={{ height: HEIGHT }}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        className="ob-sparkline-path"
        d={sparklinePath(values, max)}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/**
 * Current value, a tick at normal, the change in words, and the daily values behind it. The bar
 * stays empty while there is no normal, because its length would mean nothing.
 */
export function BaselineGauge({ baseline }: { baseline: Baseline }) {
  const { type, current, median, daily } = baseline;
  const { value, comparison, tone } = describeBaseline(baseline);
  const max = Math.max(current ?? 0, median ?? 0, ...daily.map((day) => day ?? 0)) || 1;
  const percent = (amount: number) => `${(amount / max) * 100}%`;

  return (
    <div className="ob-gauge" data-tone={tone} data-testid={`baseline-${type}`}>
      <div className="flex items-baseline justify-between">
        <span className="ob-label">{BASELINE_LABELS[type]}</span>
        <span className="ob-value ob-gauge-value">{value}</span>
      </div>
      <div className="ob-gauge-bar" aria-hidden="true">
        {current !== null && median !== null && (
          <div className="ob-gauge-fill" style={{ width: percent(current) }} />
        )}
        {median !== null && <div className="ob-gauge-tick" style={{ left: percent(median) }} />}
      </div>
      <span className="ob-label ob-gauge-comparison">{comparison}</span>
      <Sparkline values={daily} max={max} />
    </div>
  );
}
