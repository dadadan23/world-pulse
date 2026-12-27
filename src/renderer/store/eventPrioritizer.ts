import { relevance } from '@shared/relevance';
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
 * 30 min, timestamp tiebreaker. Fallback: the most relevant of any age, so that a strong event
 * from days ago does not hold the slot. Historical sites come after live events.
 * Being recent is not enough, because the ISS and local weather always are and would crowd out
 * everything else.
 * The globe turns to the featured event and labels it, so events with a location come first;
 * one without is picked only when none has a location.
 */
export function selectFeaturedEvent(events: Event[]): Event | null {
  if (events.length === 0) return null;

  const now = Date.now();
  const cutoff = now - FEATURED_WINDOW_MS;
  const located = events.filter((e) => e.location);
  const live = located.filter((e) => e.type !== 'historical');
  const pool = live.length > 0 ? live : located.length > 0 ? located : events;
  const notable = pool.filter(
    (e) => e.timestamp >= cutoff && (e.severity ?? 0) >= FEATURED_MIN_SEVERITY
  );

  const [candidates, rank] =
    notable.length > 0
      ? [notable, (e: Event) => e.severity ?? 0]
      : [pool, (e: Event) => relevance(e, now)];

  return candidates.reduce((best, event) => {
    const lead = rank(event) - rank(best);
    if (lead > 0) return event;
    if (lead === 0 && event.timestamp > best.timestamp) return event;
    return best;
  });
}

/** Rotation covers this many of the best events, the current one included. */
export const FEATURED_ROTATION_SIZE = 5;

/**
 * Rotate to the best event that has not had the slot lately (see FEATURED_ROTATION_MS), by the
 * rules of selectFeaturedEvent.
 *
 * `recentIds` lists the latest featured events, oldest first. When every event is in it, the one
 * featured longest ago comes round again. When the current event is the only one available it is
 * returned unchanged.
 */
export function rotateFeaturedEvent(
  events: Event[],
  currentFeatured: Event | null,
  recentIds: readonly string[] = []
): Event | null {
  const others = events.filter((e) => e.id !== currentFeatured?.id);
  if (others.length === 0) return events.length > 0 ? currentFeatured : null;

  const fresh = others.filter((e) => !recentIds.includes(e.id));
  if (fresh.length > 0) return selectFeaturedEvent(fresh);
  return others.reduce((oldest, e) =>
    recentIds.indexOf(e.id) < recentIds.indexOf(oldest.id) ? e : oldest
  );
}
