import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { ISSWidget } from './ISSWidget';
import { useAppStore } from '../../../store/useAppStore';
import { useSettingsStore } from '../../../store/useSettingsStore';
import { issTrajectory } from '../../../../test/issTrajectory';
import type { ISSEvent, Event } from '@shared/types';

function mockIss(overrides?: Partial<ISSEvent['data']>): ISSEvent {
  return {
    id: 'iss-1',
    timestamp: Date.now(),
    type: 'iss',
    source: 'Open Notify',
    location: { lat: 0, lon: 0 },
    title: 'ISS position',
    data: { altitude: 408, velocity: 27600, visibility: 'daylight', ...overrides },
  };
}

describe('ISSWidget', () => {
  beforeEach(() => {
    useAppStore.setState({ events: [] });
  });

  it('renders nothing when there is no ISS event', () => {
    const { container } = render(<ISSWidget />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when events exist but none are ISS', () => {
    useAppStore.setState({
      events: [
        {
          id: '1',
          timestamp: Date.now(),
          type: 'weather',
          source: 'Test',
          location: null,
          title: 'Weather event',
          data: {},
        } as Event,
      ],
    });
    const { container } = render(<ISSWidget />);
    expect(container.firstChild).toBeNull();
  });

  it('renders altitude, velocity, and visibility', () => {
    useAppStore.setState({ events: [mockIss()] });
    render(<ISSWidget />);
    expect(screen.getByText('ISS TELEMETRY', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('408km')).toBeInTheDocument();
    expect(screen.getByText('27600')).toBeInTheDocument();
    expect(screen.getByText('DAYLIGHT', { exact: false })).toBeInTheDocument();
  });

  it('shows eclipsed visibility', () => {
    useAppStore.setState({ events: [mockIss({ visibility: 'eclipsed' })] });
    render(<ISSWidget />);
    expect(screen.getByText('ECLIPSED', { exact: false })).toBeInTheDocument();
  });
});

describe('ISSWidget next pass', () => {
  const at = (clock: string) => Date.parse(`2026-12-24T${clock}Z`);
  const pass = () => screen.queryByTestId('iss-next-pass')?.textContent ?? null;

  beforeEach(() => {
    vi.useFakeTimers({ now: at('05:00') });
    useAppStore.setState({
      events: [],
      issTrajectory: issTrajectory(),
      geolocationStatus: 'denied',
      userLat: null,
      userLon: null,
    });
    // London
    useSettingsStore.setState({ locationOverride: { lat: 51.507, lon: -0.128 } });
  });
  afterEach(() => {
    vi.useRealTimers();
    useAppStore.setState({ issTrajectory: null, geolocationStatus: 'pending' });
    useSettingsStore.setState({ locationOverride: null });
  });

  it('counts down to the next pass over the configured location', () => {
    render(<ISSWidget />);
    expect(pass()).toContain('IN 41m');
    expect(pass()).toContain('05:41 UTC');
    expect(pass()).toContain('NASA DATA, 5d OLD');
  });

  it('says when the ISS is visible, and then moves on to the following pass', () => {
    render(<ISSWidget />);
    act(() => void vi.advanceTimersByTime(42.5 * 60_000));
    expect(pass()).toContain('VISIBLE NOW');
    act(() => void vi.advanceTimersByTime(10 * 60_000));
    expect(pass()).toContain('07:14 UTC');
  });

  it('prefers the configured location to that of the device', () => {
    useAppStore.setState({ geolocationStatus: 'granted', userLat: 39.739, userLon: -104.99 });
    const { unmount } = render(<ISSWidget />);
    expect(pass()).toContain('05:41 UTC');
    unmount();
    useSettingsStore.setState({ locationOverride: null });
    render(<ISSWidget />);
    expect(pass()).toContain('13:25 UTC');
  });

  it('says so when no pass is visible in the time that is known', () => {
    useSettingsStore.setState({ locationOverride: { lat: -75, lon: 0 } });
    render(<ISSWidget />);
    expect(pass()).toContain('NONE VISIBLE');
    expect(pass()).toContain('NEXT 10 HOURS');
  });

  it('asks for a location instead of guessing one', () => {
    useSettingsStore.setState({ locationOverride: null });
    render(<ISSWidget />);
    expect(pass()).toContain('LOCATION NEEDED');
    act(() => useAppStore.setState({ geolocationStatus: 'pending' }));
    expect(pass()).toBeNull();
  });

  it('hides the countdown when the trajectory is missing or has run out', () => {
    useAppStore.setState({ events: [mockIss()] });
    render(<ISSWidget />);
    expect(pass()).not.toBeNull();
    act(() => void vi.advanceTimersByTime(11 * 60 * 60_000));
    expect(pass()).toBeNull();
    expect(screen.getByText('408km')).toBeInTheDocument();
    act(() => useAppStore.setState({ issTrajectory: null }));
    expect(pass()).toBeNull();
  });
});
