import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { timeZoneLongitude, viewerLongitude } from './startView';

/** Offsets in minutes behind UTC, as `getTimezoneOffset` gives them. */
function mockZone(january: number, july: number) {
  vi.spyOn(Date.prototype, 'getTimezoneOffset').mockImplementation(function (this: Date) {
    return this.getMonth() === 0 ? january : july;
  });
}

beforeEach(() => {
  useSettingsStore.setState({ locationOverride: null });
  useAppStore.setState({ userLat: null, userLon: null });
});
afterEach(() => vi.restoreAllMocks());

describe('timeZoneLongitude', () => {
  it.each([
    ['Los Angeles', 480, 420, -120],
    ['Sydney, with summer time in January', -660, -600, 150],
    ['Kolkata', -330, -330, 82.5],
    ['Kiritimati, past the date line', -840, -840, -150],
  ])('%s', (_name, january, july, longitude) => {
    mockZone(january, july);
    expect(timeZoneLongitude()).toBe(longitude);
  });
});

describe('viewerLongitude', () => {
  it('prefers the place from settings, then the device, then the time zone', () => {
    mockZone(480, 420);
    expect(viewerLongitude()).toBe(-120);
    useAppStore.setState({ userLat: 47.6, userLon: -122.3 });
    expect(viewerLongitude()).toBe(-122.3);
    useSettingsStore.setState({ locationOverride: { lat: 51.5, lon: 0 } });
    expect(viewerLongitude()).toBe(0);
  });
});
