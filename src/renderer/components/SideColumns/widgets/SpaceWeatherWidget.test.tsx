import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuroraEvent, SpaceWeather } from '@shared/types';
import { useAppStore } from '../../../store/useAppStore';
import {
  describeBz,
  describeKp,
  describeSolarWind,
  describeXray,
  STALE_AFTER_MS,
} from './describeSpaceWeather';
import { SpaceWeatherWidget } from './SpaceWeatherWidget';

const NOW = Date.UTC(2026, 11, 27, 20, 0);
const aurora = (kpIndex: number, timestamp = NOW): AuroraEvent => ({
  id: 'aurora-1',
  timestamp,
  type: 'aurora',
  source: 'NOAA SWPC',
  location: null,
  title: 'Aurora activity',
  data: { kpIndex, stormLevel: 'storm', hemisphere: 'both' },
});
const weather: SpaceWeather = {
  solarWind: { speed: 520, time: NOW, history: [400, null, 1200] },
  magneticField: { bz: -8, time: NOW },
  xray: { fluxClass: 'M2.1', time: NOW },
};

describe('describeSpaceWeather', () => {
  it.each([
    [0, 'QUIET', 'cyan'],
    [4, 'UNSETTLED', 'amber'],
    [5, 'G1 MINOR STORM', 'amber'],
    [7, 'G3 STRONG STORM', 'danger'],
    [9, 'G5 EXTREME STORM', 'danger'],
  ])('names the storm level of Kp %s', (kp, note, tone) => {
    expect(describeKp(aurora(kp), NOW)).toEqual({ value: `KP ${kp}`, note, tone });
  });

  it.each([
    [-8, '−8 NT', 'SOUTHWARD', 'amber'],
    [-2, '−2 NT', 'SOUTHWARD', 'cyan'],
    [-0.3, '0 NT', 'NEUTRAL', 'cyan'],
    [6, '6 NT', 'NORTHWARD', 'cyan'],
  ])('gives the direction of Bz %s', (bz, value, note, tone) => {
    expect(describeBz({ bz, time: NOW }, NOW)).toEqual({ value, note, tone });
  });

  it.each([
    ['A9.0', 'QUIET'],
    ['B5.2', 'QUIET'],
    ['C3.0', 'ELEVATED'],
    ['M2.1', 'MEDIUM FLARE'],
    ['X10.5', 'LARGE FLARE'],
  ])('explains X-ray class %s', (fluxClass, note) => {
    expect(describeXray({ fluxClass, time: NOW }, NOW)).toMatchObject({ value: fluxClass, note });
  });

  it('shows the age of an old reading instead of its meaning', () => {
    const at = NOW + STALE_AFTER_MS;
    expect(describeSolarWind(weather.solarWind, at).note).toBe('FAST');
    expect(describeSolarWind(weather.solarWind, at + 12 * 60_000)).toEqual({
      value: '520 KM/S',
      note: 'STALE · 42M OLD',
      tone: 'stale',
    });
  });

  it('says when there is no data', () => {
    const none = { value: '--', note: 'NO DATA', tone: 'stale' };
    expect(describeKp(undefined, NOW)).toEqual(none);
    expect(describeSolarWind(null, NOW)).toEqual(none);
    expect(describeBz(null, NOW)).toEqual(none);
    expect(describeXray(null, NOW)).toEqual(none);
  });
});

describe('SpaceWeatherWidget', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    useAppStore.setState({ events: [aurora(5)], spaceWeather: weather });
  });
  afterEach(() => vi.useRealTimers());

  it('shows every reading, in words as well as colour, and says that Kp is an estimate', () => {
    const { container } = render(<SpaceWeatherWidget />);
    expect(screen.getByTestId('space-kp')).toHaveTextContent('KP 5G1 MINOR STORM');
    expect(screen.getByText('ESTIMATE, NOT FINAL KP')).toBeInTheDocument();
    expect(screen.getByTestId('space-solar-wind')).toHaveTextContent('FAST520 KM/S');
    expect(screen.getByTestId('space-bz')).toHaveTextContent('SOUTHWARD−8 NT');
    expect(screen.getByTestId('space-x-ray')).toHaveTextContent('MEDIUM FLAREM2.1');
    expect(container.querySelectorAll('.ob-kp-bar[data-filled]')).toHaveLength(5);
  });

  it('turns stale by itself when nothing new arrives', () => {
    render(<SpaceWeatherWidget />);
    act(() => void vi.advanceTimersByTime(STALE_AFTER_MS + 60_000));
    for (const id of ['kp', 'solar-wind', 'bz', 'x-ray']) {
      const row = screen.getByTestId(`space-${id}`);
      expect(row).toHaveTextContent('STALE · 31M OLD');
      expect(row).toHaveAttribute('data-tone', 'stale');
    }
  });

  it('stays readable before any data arrives', () => {
    useAppStore.setState({ events: [], spaceWeather: null });
    const { container } = render(<SpaceWeatherWidget />);
    expect(screen.getAllByText('NO DATA')).toHaveLength(4);
    expect(container.querySelectorAll('.ob-kp-bar[data-filled]')).toHaveLength(0);
  });
});
