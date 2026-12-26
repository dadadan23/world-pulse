import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Baseline } from '@shared/types';
import { useAppStore } from '../../../store/useAppStore';
import { useSettingsStore } from '../../../store/useSettingsStore';
import { BaselineWidget } from './BaselineWidget';

const quakes: Baseline = {
  type: 'earthquake',
  status: 'ready',
  current: 70,
  median: 50,
  daysCollected: 30,
  daysRequired: 7,
  daily: [50],
};
const receive = (baselines: Baseline[]) =>
  useAppStore.getState().setBaselines({ baselines, windowDays: 30, timestamp: 0 });

describe('BaselineWidget', () => {
  beforeEach(() => {
    useSettingsStore.setState({ modeOverrides: { baselines: true } });
    useAppStore.setState({ baselines: null });
  });

  it('shows a gauge per baseline and explains what normal means', () => {
    receive([quakes, { ...quakes, type: 'aurora' }]);
    render(<BaselineWidget />);
    expect(screen.getByTestId('baseline-earthquake')).toHaveTextContent('+40% · NORMAL 50');
    expect(screen.getByTestId('baseline-aurora')).toBeInTheDocument();
    expect(screen.getByText('LAST 24H VS MEDIAN DAY, PAST 30 DAYS')).toBeInTheDocument();
  });

  it('is hidden when the mode is off, before data arrives and without history', () => {
    const { container, rerender } = render(<BaselineWidget />);
    expect(container).toBeEmptyDOMElement();
    receive([]);
    rerender(<BaselineWidget />);
    expect(container).toBeEmptyDOMElement();
    receive([quakes]);
    useSettingsStore.setState({ modeOverrides: {} });
    rerender(<BaselineWidget />);
    expect(container).toBeEmptyDOMElement();
  });
});
