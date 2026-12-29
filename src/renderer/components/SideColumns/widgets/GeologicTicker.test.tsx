import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { GeologicTicker } from './GeologicTicker';
import { useAppStore } from '../../../store/useAppStore';
import { useSettingsStore } from '../../../store/useSettingsStore';
import type { Event } from '@shared/types';

function mockEvent(id: string, overrides?: Partial<Event>): Event {
  return {
    id,
    timestamp: Date.now(),
    type: 'earthquake',
    source: 'USGS Earthquake Hazards Program',
    location: { lat: 0, lon: 0, name: 'Test' },
    severity: 3,
    title: `Event ${id}`,
    data: {},
    ...overrides,
  };
}

describe('GeologicTicker', () => {
  beforeEach(() => {
    useAppStore.setState({ events: [], selectedEvent: null });
    useSettingsStore.setState({ mutedEventTypes: [] });
  });

  it('shows the NO ACTIVE EVENTS empty state and the EARTH PULSE header when there are no geologic events', () => {
    render(<GeologicTicker />);
    expect(screen.getByText('NO ACTIVE EVENTS')).toBeInTheDocument();
    expect(screen.getByText('◆ EARTH PULSE', { exact: false })).toBeInTheDocument();
  });

  it('only shows earthquake and volcano events, sorted by recency', () => {
    const now = Date.now();
    useAppStore.setState({
      events: [
        mockEvent('quake-old', { type: 'earthquake', timestamp: now - 10000, title: 'Old Quake' }),
        mockEvent('weather-1', { type: 'weather', timestamp: now, title: 'Sunny' }),
        mockEvent('volcano-1', { type: 'volcano', timestamp: now - 1000, title: 'Volcano Alert' }),
      ],
    });
    render(<GeologicTicker />);

    expect(screen.queryByText('Sunny')).not.toBeInTheDocument();
    const titles = screen.getAllByText(/Old Quake|Volcano Alert/).map((el) => el.textContent);
    expect(titles[0]).toBe('Volcano Alert');
  });

  it('lists cyclones and floods, and mutes each on its own', () => {
    useAppStore.setState({
      events: [
        mockEvent('storm', { type: 'cyclone', title: 'Cyclone CHAMPI' }),
        mockEvent('flood', { type: 'flood', title: 'Flood in Nepal' }),
      ],
    });
    useSettingsStore.setState({ mutedEventTypes: ['flood'] });
    render(<GeologicTicker />);
    expect(screen.getByText('Cyclone CHAMPI')).toBeInTheDocument();
    expect(screen.queryByText('Flood in Nepal')).not.toBeInTheDocument();
  });

  it('excludes earthquake events when earthquake is muted in settings', () => {
    useAppStore.setState({
      events: [
        mockEvent('quake-1', { type: 'earthquake', title: 'Muted Quake' }),
        mockEvent('volcano-1', { type: 'volcano', title: 'Visible Volcano' }),
      ],
    });
    useSettingsStore.setState({ mutedEventTypes: ['earthquake'] });

    render(<GeologicTicker />);
    expect(screen.queryByText('Muted Quake')).not.toBeInTheDocument();
    expect(screen.getByText('Visible Volcano')).toBeInTheDocument();
  });
});
