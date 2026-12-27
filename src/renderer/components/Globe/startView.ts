import { useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';

/** How long the globe shows the viewer's part of the world before it turns to an event. */
export const START_VIEW_MS = 15_000;

/**
 * Rough longitude of the viewer from the computer's time zone, which is 15 degrees wide. Needs no
 * permission and no network.
 */
export function timeZoneLongitude(now = new Date()): number {
  const year = now.getFullYear();
  // Minutes behind UTC. Summer time makes it smaller, in either hemisphere.
  const standardOffset = Math.max(
    new Date(year, 0, 1).getTimezoneOffset(),
    new Date(year, 6, 1).getTimezoneOffset()
  );
  // Zones run to 14 hours ahead, past the date line.
  const longitude = -standardOffset / 4;
  return longitude > 180 ? longitude - 360 : longitude;
}

/** Where the globe starts: the place from settings, else the device's location, else its region. */
export function viewerLongitude(): number {
  return (
    useSettingsStore.getState().locationOverride?.lon ??
    useAppStore.getState().userLon ??
    timeZoneLongitude()
  );
}
