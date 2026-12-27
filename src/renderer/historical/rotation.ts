import type { Event, EventType, HistoricalEvent } from '@shared/types';
import { haversineDistanceKm, scoreRelevance } from './relevanceScoring';
import { applySensitivityRules } from './sensitivityRules';

/** Historical sites on the globe at one time. */
export const HISTORICAL_SLOTS = 6;

/** How often one site makes way for another. */
export const HISTORICAL_TURN_MS = 2 * 60 * 1000;

/** Sites nearer than this share one marker on the globe. */
const CROWDED_KM = 600;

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

/**
 * The site to show next. One away from those in `staying` comes first, because the globe draws only
 * one marker for places close together. Then the fewest turns, so that every site comes round, and
 * among those the best related.
 */
function nextSite(
  events: Event[],
  { onDisplay, turns }: HistoricalRotation,
  staying: string[]
): string | undefined {
  const live = events.filter(
    (e) => e.location && !isHistorical(e) && !NOT_ABOUT_A_PLACE.has(e.type)
  );
  const sites = events.filter(isHistorical).filter((site) => site.location);
  const neighbours = sites.filter((site) => staying.includes(site.id));
  const isCrowded = (site: HistoricalEvent) =>
    neighbours.some((n) => haversineDistanceKm(n.location!, site.location!) < CROWDED_KM);

  const [next] = sites
    .filter((site) => !onDisplay.includes(site.id))
    .map((site) => ({
      id: site.id,
      crowded: Number(isCrowded(site)),
      turns: turns[site.id] ?? 0,
      ...relatedness(site, live),
    }))
    .sort(
      (a, b) =>
        a.crowded - b.crowded ||
        a.turns - b.turns ||
        b.score - a.score ||
        // Two infinities subtract to NaN.
        (a.distanceKm === b.distanceKm ? 0 : a.distanceKm - b.distanceKm)
    );
  return next?.id;
}

function show(rotation: HistoricalRotation, id: string): HistoricalRotation {
  return {
    ...rotation,
    onDisplay: [...rotation.onDisplay, id],
    turns: { ...rotation.turns, [id]: (rotation.turns[id] ?? 0) + 1 },
  };
}

/** Fills free places, such as when the sites first arrive. Unchanged when there are none. */
export function fillRotation(rotation: HistoricalRotation, events: Event[]): HistoricalRotation {
  let filled = rotation;
  while (filled.onDisplay.length < HISTORICAL_SLOTS) {
    const next = nextSite(events, filled, filled.onDisplay);
    if (!next) break;
    filled = show(filled, next);
  }
  return filled;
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
  const mayLeave = rotation.onDisplay.filter((id) => !inUse.includes(id));
  const leaving = mayLeave.find((id) => rotation.seen.includes(id)) ?? mayLeave[0];
  if (!leaving) return rotation;
  const without = (ids: string[]) => ids.filter((id) => id !== leaving);
  const staying = without(rotation.onDisplay);
  const next = nextSite(events, rotation, staying);
  if (!next) return rotation;
  return show({ ...rotation, onDisplay: staying, seen: without(rotation.seen) }, next);
}

/** Notes that a site was featured or opened. Unchanged for other events and resting sites. */
export function markSeen(rotation: HistoricalRotation, event: Event | null): HistoricalRotation {
  if (!event || !rotation.onDisplay.includes(event.id) || rotation.seen.includes(event.id)) {
    return rotation;
  }
  return { ...rotation, seen: [...rotation.seen, event.id] };
}
