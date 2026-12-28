import { useEffect, useMemo, useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { findVisiblePasses, type IssPass } from './passes';

const REFRESH_MS = 10_000;

export type NextPassState = {
  now: number;
  /** When NASA made the trajectory, Unix ms. */
  publishedAt: number;
} & (
  | { kind: 'pass'; pass: IssPass }
  /** No visible pass between now and `until`. */
  | { kind: 'none'; until: number }
  | { kind: 'no-location' }
);

/**
 * The next visible ISS pass over the place in settings, or else the device's location. Null while
 * the trajectory or the location is not known yet, and once the trajectory has run out: then there
 * is nothing to say, and a guess would send people outside for nothing.
 */
export function useNextPass(): NextPassState | null {
  const trajectory = useAppStore((state) => state.issTrajectory);
  const override = useSettingsStore((state) => state.locationOverride);
  const locating = useAppStore((state) => state.geolocationStatus === 'pending');
  const userLat = useAppStore((state) => state.userLat);
  const userLon = useAppStore((state) => state.userLon);
  const lat = override?.lat ?? userLat;
  const lon = override?.lon ?? userLon;
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  const passes = useMemo(
    () =>
      trajectory && lat !== null && lon !== null ? findVisiblePasses(trajectory, { lat, lon }) : [],
    [trajectory, lat, lon]
  );

  const until = trajectory?.states[trajectory.states.length - 1]?.[0] ?? 0;
  if (!trajectory || until <= now) return null;
  const { publishedAt } = trajectory;
  if (lat === null || lon === null) {
    return locating ? null : { kind: 'no-location', now, publishedAt };
  }
  const pass = passes.find(({ end }) => end > now);
  return pass
    ? { kind: 'pass', pass, now, publishedAt }
    : { kind: 'none', until, now, publishedAt };
}
