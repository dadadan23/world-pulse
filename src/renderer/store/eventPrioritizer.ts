import { SEVERITY_LEVELS, type Event } from '@shared/types';

/** Window (ms) for featured-event candidacy (default: 30 minutes) */
export const FEATURED_WINDOW_MS = 30 * 60 * 1000;

/** How long (ms) a featured event is displayed before auto-rotation fires (default: 60 seconds) */
export const FEATURED_ROTATION_MS = 60 * 1000;

/** Severity from which a new event may take the featured slot straight away. */
export const FEATURED_MIN_SEVERITY = SEVERITY_LEVELS.medium;

/**
 * Select the best featured event from a list.
 * Priority: highest severity among notable events (FEATURED_MIN_SEVERITY and up) of the last
 * 30 min, timestamp tiebreaker. Fallback: highest severity of any age.
 * Being recent is not enough, because the ISS and local weather always are and would crowd out
 * everything else.
 * The globe turns to the featured event and labels it, so events with a location come first;
 * one without is picked only when none has a location.
 */
export function selectFeaturedEvent(events: Event[]): Event | null {
  if (events.length === 0) return null;

  const cutoff = Date.now() - FEATURED_WINDOW_MS;
  const located = events.filter((e) => e.location);
  const pool = located.length > 0 ? located : events;
  const notable = pool.filter(
    (e) => e.timestamp >= cutoff && (e.severity ?? 0) >= FEATURED_MIN_SEVERITY
  );

  const candidates = notable.length > 0 ? notable : pool;

  return candidates.reduce((best, event) => {
    const bestSev = best.severity ?? 0;
    const curSev = event.severity ?? 0;
    if (curSev > bestSev) return event;
    if (curSev === bestSev && event.timestamp > best.timestamp) return event;
    return best;
  });
}

/**
 * Rotate to the next highest-priority event, skipping the current featured event.
 * Intended for use by the auto-rotation timer (see FEATURED_ROTATION_MS).
 *
 * Selection follows the same rules as selectFeaturedEvent.
 *
 * When the current event is the only one available it is returned unchanged.
 */
export function rotateFeaturedEvent(events: Event[], currentFeatured: Event | null): Event | null {
  if (events.length === 0) return null;

  const candidates = currentFeatured ? events.filter((e) => e.id !== currentFeatured.id) : events;

  if (candidates.length === 0) return currentFeatured;

  return selectFeaturedEvent(candidates);
}
