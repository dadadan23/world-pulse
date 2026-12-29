import type { Event, EventType } from './types';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How long an event counts as activity: for a day after its timestamp, or for as long as its
 * source lists it. Null marks readings and fixed lists, which do not happen at a time.
 */
const COUNTED: Record<EventType, 'day' | 'listed' | null> = {
  earthquake: 'day',
  news: 'day',
  volcano: 'listed',
  cyclone: 'listed',
  flood: 'listed',
  asteroid: 'listed',
  weather: null,
  iss: null,
  aurora: null,
  planet: null,
  historical: null,
  astronomy: null,
  music: null,
  ocean: null,
  wildfire: null,
  calendar: null,
};

/**
 * Types whose collector throws on a fault, so that an empty list means nothing is happening.
 * From other sources an empty list can also be a fault.
 */
export const EMPTY_MEANS_NONE: ReadonlySet<EventType> = new Set<EventType>([
  'volcano',
  'cyclone',
  'flood',
]);

export const isActivity = (type: EventType) => COUNTED[type] !== null;

export function countsNow({ type, timestamp }: Pick<Event, 'type' | 'timestamp'>, now: number) {
  return COUNTED[type] === 'listed' || (COUNTED[type] === 'day' && timestamp > now - DAY_MS);
}

/** The same article can be both a global and a local headline, with an id for each. */
export const activityId = (id: string) => id.replace(/^news-local-/, 'news-');
