import type { Event, EventType } from '@shared/types';
import { continentOf } from './continents';

/** Live events kept on each continent. */
export const EVENTS_PER_CONTINENT = 12;

/** Room for live events that have no place on the map, by type. */
const CAPACITY_WITHOUT_PLACE: Partial<Record<EventType, number>> = { news: 20 };
const DEFAULT_CAPACITY_WITHOUT_PLACE = 10;

/** Hours in which an event loses as much relevance as one point of severity is worth. */
const HOURS_PER_SEVERITY_POINT = 4;

/** Measurements rather than events: each new reading replaces the one before it. */
const READINGS: ReadonlySet<EventType> = new Set<EventType>(['iss', 'aurora', 'weather']);

/**
 * Sources whose timestamp is not when the event was last true: a volcano alert carries the date
 * it was issued, an asteroid the date it will pass. They are current for as long as the source
 * lists them.
 */
const ONGOING: ReadonlySet<EventType> = new Set<EventType>(['volcano', 'asteroid']);

/** Kept as they are: planets have fixed ids, and the display rotates historical sites itself. */
const PERMANENT: ReadonlySet<EventType> = new Set<EventType>(['planet', 'historical']);

interface CachedEvent {
  event: Event;
  /** When a source last sent it. */
  seenAt: number;
}

export interface EventUpdate {
  /** The part of the batch that is on display. */
  added: Event[];
  /** Ids of events that made way for more relevant ones. */
  expired: string[];
}

function relevance({ event, seenAt }: CachedEvent, now: number): number {
  const lastTrue = ONGOING.has(event.type) ? seenAt : event.timestamp;
  const ageHours = Math.max(0, now - lastTrue) / 3_600_000;
  return (event.severity ?? 0) - ageHours / HOURS_PER_SEVERITY_POINT;
}

/** The events that `event` competes with for room, and how much room they share. */
function groupOf(event: Event): { key: string; capacity: number } | null {
  if (PERMANENT.has(event.type)) return null;
  if (READINGS.has(event.type)) return { key: event.type, capacity: 1 };
  if (event.location) {
    return { key: `on:${continentOf(event.location)}`, capacity: EVENTS_PER_CONTINENT };
  }
  return {
    key: event.type,
    capacity: CAPACITY_WITHOUT_PLACE[event.type] ?? DEFAULT_CAPACITY_WITHOUT_PLACE,
  };
}

/**
 * The live events on display. Nothing leaves because of its age alone: an event goes only when
 * something new arrives on a continent that is full, and then the least relevant one there makes
 * way. Relevance is severity, less the time since the event.
 */
export class EventCache {
  private entries: CachedEvent[] = [];

  get events(): Event[] {
    return this.entries.map(({ event }) => event);
  }

  add(batch: Event[], now = Date.now()): EventUpdate {
    const incoming = new Map(batch.map((event) => [event.id, { event, seenAt: now }]));
    const known = this.entries;
    const merged = [...incoming.values(), ...known.filter(({ event }) => !incoming.has(event.id))];

    const groups = new Map<string, { capacity: number; members: CachedEvent[] }>();
    for (const entry of merged) {
      const place = groupOf(entry.event);
      if (!place) continue;
      const group = groups.get(place.key) ?? { capacity: place.capacity, members: [] };
      group.members.push(entry);
      groups.set(place.key, group);
    }

    const dropped = new Set<string>();
    for (const [key, { capacity, members }] of groups) {
      if (members.length <= capacity) continue;
      // Stable, so on a tie the newest arrival stays. A new reading always wins.
      const ranked = READINGS.has(key as EventType)
        ? members
        : [...members].sort((a, b) => relevance(b, now) - relevance(a, now));
      for (const { event } of ranked.slice(capacity)) dropped.add(event.id);
    }

    this.entries = merged.filter(({ event }) => !dropped.has(event.id));
    return {
      added: [...incoming.values()].map(({ event }) => event).filter((e) => !dropped.has(e.id)),
      expired: known.map(({ event }) => event.id).filter((id) => dropped.has(id)),
    };
  }
}
