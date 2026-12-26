import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Baseline } from '@shared/types';
import { BaselineGauge, sparklinePath } from './BaselineGauge';
import { describeBaseline } from './describeBaseline';

const ready: Baseline = {
  type: 'earthquake',
  status: 'ready',
  current: 70,
  median: 50,
  daysCollected: 30,
  daysRequired: 7,
  daily: [40, 100, 50],
};

describe('describeBaseline', () => {
  it.each([
    [70, 50, '+40% · NORMAL 50', 'cyan'],
    [75, 50, '+50% · NORMAL 50', 'amber'],
    [40, 50, '−20% · NORMAL 50', 'cyan'],
    [50, 50, 'NO CHANGE · NORMAL 50', 'cyan'],
    [3, 0, '+3 · NORMAL 0', 'amber'],
    [0, 0, 'NO CHANGE · NORMAL 0', 'cyan'],
    [0, 2.5, '−100% · NORMAL 2.5', 'cyan'],
    [null, 50, 'NO RECENT DATA · NORMAL 50', 'cyan'],
  ])('%s against %s reads "%s"', (current, median, comparison, tone) => {
    expect(describeBaseline({ ...ready, current, median })).toMatchObject({ comparison, tone });
  });

  it('says it is learning instead of showing a false normal', () => {
    const learning = { ...ready, status: 'learning' as const, median: null, daysCollected: 3 };
    expect(describeBaseline(learning).comparison).toBe('LEARNING · 3 OF 7 DAYS');
    expect(describeBaseline({ ...learning, current: null }).value).toBe('--');
  });
});

describe('sparklinePath', () => {
  it('breaks the line at unknown days', () => {
    expect(sparklinePath([10, 10, null, 0, null], 10)).toBe('M0.0 1.5h0L25.0 1.5M75.0 16.5h0');
  });
});

describe('BaselineGauge', () => {
  it('shows the value and places the tick on the same scale as the bar', () => {
    const { container } = render(<BaselineGauge baseline={ready} />);
    expect(screen.getByText('70')).toBeInTheDocument();
    expect(container.querySelector('.ob-gauge-fill')).toHaveStyle({ width: '70%' });
    expect(container.querySelector('.ob-gauge-tick')).toHaveStyle({ left: '50%' });
  });

  it('has no bar or tick without a baseline', () => {
    const none = { ...ready, status: 'learning' as const, median: null };
    const { container } = render(<BaselineGauge baseline={none} />);
    expect(container.querySelector('.ob-gauge-bar')).toBeEmptyDOMElement();
  });

  it('survives all zeros', () => {
    const { container } = render(
      <BaselineGauge baseline={{ ...ready, current: 0, median: 0, daily: [0] }} />
    );
    expect(container.innerHTML).not.toContain('NaN');
  });
});
