import type { Event, EventType } from '@shared/types';

/** Format a timestamp as a human-readable relative time string. */
export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diff = now - timestamp;
  if (diff < 60_000) return 'now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

/** Compact age of a data source's last update, e.g. `41s`, `14m`, `2h 5m`, `3d`. */
export function formatAge(timestamp: number | null, now = Date.now()): string {
  if (timestamp === null) return '--';
  const seconds = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours}h ${minutes % 60}m` : `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAY_MS = 86_400_000;

/** A partial ISO date such as `1912-04-15`, `1912-04`, `1912` or `-480`, as a reader would say it. */
export function formatHistoricalDate(date: string): string {
  const match = /^(-?)0*(\d+)(?:-(\d{2}))?(?:-(\d{2}))?/.exec(date);
  if (!match) return date;
  const [, sign, year, month, day] = match;
  return [day && Number(day), month && MONTHS[Number(month) - 1], sign ? `${year} BC` : year]
    .filter(Boolean)
    .join(' ');
}

/** The date a historical record happened, or null for a live event. */
function historicalDate(event: Event): string | null {
  if (event.type !== 'historical') return null;
  // The record's timestamp is when it was loaded, so it must never be shown as a time.
  const context = event.data?.context as { date?: unknown } | undefined;
  return typeof context?.date === 'string' ? formatHistoricalDate(context.date) : 'HISTORICAL';
}

/**
 * How long ago an event happened, for a list row: `5m ago`, or `in 6h` for an asteroid that has
 * yet to pass, or the date for a historical record.
 */
export function formatEventAge(event: Event, now = Date.now()): string {
  const date = historicalDate(event);
  if (date !== null) return date;
  // Only close approaches are known ahead. For other types a future time is clock error.
  if (event.type === 'asteroid' && event.timestamp - now >= 60_000) {
    return formatRelativeTime(2 * now - event.timestamp, now).replace(/^(.*) ago$/, 'in $1');
  }
  return formatRelativeTime(event.timestamp, now);
}

/** Types whose timestamp is the source's last update, not the moment something happened. */
const UPDATED_TYPES: ReadonlySet<EventType> = new Set<EventType>(['cyclone', 'flood']);

/**
 * When an event happened, in full: `14:05 UTC // 5m ago`, with the date once it is a day away.
 * UTC, to match the header clock. Cyclones and floods last for days, so theirs always has the date
 * and says what it is: `Updated 28 DEC 14:05 UTC // 5h ago`.
 */
export function formatEventTime(event: Event, now = Date.now()): string {
  const date = historicalDate(event);
  if (date !== null) return date;
  const at = new Date(event.timestamp);
  if (Number.isNaN(at.getTime())) return '--';
  const clock = `${at.toISOString().slice(11, 16)} UTC`;
  let day = '';
  const updated = UPDATED_TYPES.has(event.type);
  if (updated || Math.abs(now - event.timestamp) >= DAY_MS) {
    day = `${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]} `;
    if (at.getUTCFullYear() !== new Date(now).getUTCFullYear()) day += `${at.getUTCFullYear()} `;
  }
  return `${updated ? 'Updated ' : ''}${day}${clock} // ${formatEventAge(event, now)}`;
}
