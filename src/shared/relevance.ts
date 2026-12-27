import type { Event, EventType } from './types';

/** Hours in which an event loses as much relevance as one point of severity is worth. */
const HOURS_PER_SEVERITY_POINT = 4;

/**
 * Types whose timestamp is not when the event was last true: a volcano alert carries the date it
 * was issued, an asteroid the date it will pass, and a historical site the time it was loaded.
 */
export const UNDATED_TYPES: ReadonlySet<EventType> = new Set<EventType>([
  'volcano',
  'asteroid',
  'historical',
]);

/**
 * How much an event matters now: its severity, less a point for every four hours since it was
 * last true. Server and display share it, so what the server keeps is also what the display puts
 * first.
 */
export function relevance(
  event: Event,
  now: number,
  lastTrue: number = UNDATED_TYPES.has(event.type) ? now : event.timestamp
): number {
  const ageHours = Math.max(0, now - lastTrue) / 3_600_000;
  return (event.severity ?? 0) - ageHours / HOURS_PER_SEVERITY_POINT;
}
