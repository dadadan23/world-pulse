import type { Event, EventType } from './types';

/** Hours in which an event loses as much relevance as one point of severity is worth. */
const HOURS_PER_SEVERITY_POINT = 4;

/**
 * Types whose timestamp is not when the event was last true: a volcano alert carries the date it
 * was issued, a cyclone or flood the date of its last update, an asteroid the date it will pass,
 * and a historical site the time it was loaded.
 */
const UNDATED_TYPES: ReadonlySet<EventType> = new Set<EventType>([
  'volcano',
  'cyclone',
  'flood',
  'asteroid',
  'historical',
]);

/** True while the event still holds, whatever its timestamp says. */
export function isUndated({ type, data }: Pick<Event, 'type' | 'data'>): boolean {
  return UNDATED_TYPES.has(type) && data?.ended !== true;
}

/** A cyclone or flood that is still at Orange or Red (ADR-415). */
export function isOngoingDisaster(event: Pick<Event, 'type' | 'data'>): boolean {
  return (event.type === 'cyclone' || event.type === 'flood') && event.data?.ended !== true;
}

/**
 * How much an event matters now: its severity, less a point for every four hours since it was
 * last true. Server and display share it, so what the server keeps is also what the display puts
 * first.
 */
export function relevance(
  event: Event,
  now: number,
  lastTrue: number = isUndated(event) ? now : event.timestamp
): number {
  const ageHours = Math.max(0, now - lastTrue) / 3_600_000;
  return (event.severity ?? 0) - ageHours / HOURS_PER_SEVERITY_POINT;
}
