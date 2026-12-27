import type { Event, EventType, HistoricalEvent } from '@shared/types';
import { haversineDistanceKm, scoreRelevance } from './relevanceScoring';
import { applySensitivityRules } from './sensitivityRules';

/** Historical sites on the globe at one time. */
export const HISTORICAL_SLOTS = 6;

/** How often one site makes way for another. */
export const HISTORICAL_TURN_MS = 2 * 60 * 1000;

/** The station flies over, and aurora readings are for a whole latitude: neither is about a place. */
const NOT_ABOUT_A_PLACE: ReadonlySet<EventType> = new Set<EventType>(['iss', 'aurora']);

export interface HistoricalRotation {
  /** Ids on the globe, longest there first. */
  onDisplay: string[];
  /** Those among them that were featured or opened, and so leave first. */
  seen: string[];
  /** How often each site has been on the globe. */
  turns: Record<string, number>;
}

export const EMPTY_ROTATION: HistoricalRotation = { onDisplay: [], seen: [], turns: {} };

const isHistorical = (event: Event): event is HistoricalEvent => event.type === 'historical';

/** Drops the historical sites that are waiting for their turn. */
export function withoutResting(events: Event[], { onDisplay }: HistoricalRotation): Event[] {
  return events.filter((e) => !isHistorical(e) || onDisplay.includes(e.id));
}

/** How well a site goes with the live events: its best match, then how near the closest one is. */
function relatedness(site: HistoricalEvent, live: Event[]): { score: number; distanceKm: number } {
  const { context } = site.data;
  const matches = live.map((event) => ({ context, score: scoreRelevance(event, context) }));
  const [best] = applySensitivityRules(matches);
  return {
    score: best?.score.score ?? 0,
    distanceKm: Math.min(
      ...live.map((e) => (e.location ? haversineDistanceKm(e.location, site.location!) : Infinity))
    ),
  };
}

/** Sites with the fewest turns first, so every one comes round; related ones first among those. */
function nextSites(
  events: Event[],
  { turns }: HistoricalRotation,
  exclude: string[],
  count: number
): string[] {
  const live = events.filter(
    (e) => e.location && !isHistorical(e) && !NOT_ABOUT_A_PLACE.has(e.type)
  );
  return events
    .filter(isHistorical)
    .filter((site) => site.location && !exclude.includes(site.id))
    .map((site) => ({ id: site.id, turns: turns[site.id] ?? 0, ...relatedness(site, live) }))
    .sort(
      (a, b) =>
        a.turns - b.turns ||
        b.score - a.score ||
        // Two infinities subtract to NaN.
        (a.distanceKm === b.distanceKm ? 0 : a.distanceKm - b.distanceKm)
    )
    .slice(0, count)
    .map(({ id }) => id);
}

function show(rotation: HistoricalRotation, ids: string[]): HistoricalRotation {
  const turns = { ...rotation.turns };
  for (const id of ids) turns[id] = (turns[id] ?? 0) + 1;
  return { ...rotation, onDisplay: [...rotation.onDisplay, ...ids], turns };
}

/** Fills free places, such as when the sites first arrive. Unchanged when there are none. */
export function fillRotation(rotation: HistoricalRotation, events: Event[]): HistoricalRotation {
  const free = HISTORICAL_SLOTS - rotation.onDisplay.length;
  if (free <= 0) return rotation;
  const ids = nextSites(events, rotation, rotation.onDisplay, free);
  return ids.length > 0 ? show(rotation, ids) : rotation;
}

/**
 * One site leaves and another takes its place. The one that leaves has been featured or opened,
 * or else has been there longest. Sites in `inUse` stay.
 */
export function turnRotation(
  rotation: HistoricalRotation,
  events: Event[],
  inUse: (string | undefined)[] = []
): HistoricalRotation {
  const [next] = nextSites(events, rotation, rotation.onDisplay, 1);
  const mayLeave = rotation.onDisplay.filter((id) => !inUse.includes(id));
  const leaving = mayLeave.find((id) => rotation.seen.includes(id)) ?? mayLeave[0];
  if (!next || !leaving) return rotation;
  const without = (ids: string[]) => ids.filter((id) => id !== leaving);
  return show(
    { ...rotation, onDisplay: without(rotation.onDisplay), seen: without(rotation.seen) },
    [next]
  );
}

/** Notes that a site was featured or opened. Unchanged for other events and resting sites. */
export function markSeen(rotation: HistoricalRotation, event: Event | null): HistoricalRotation {
  if (!event || !rotation.onDisplay.includes(event.id) || rotation.seen.includes(event.id)) {
    return rotation;
  }
  return { ...rotation, seen: [...rotation.seen, event.id] };
}
