import { activityId, countsNow, isActivity } from '@shared/activity';
import type { ActivityEntry, Event, EventType } from '@shared/types';
import { validateEventPayload } from '@shared/types';

/**
 * Everything the sources reported lately, whether or not it won a place on the display, so that
 * the counting widgets show what happened (ADR-559). Kept in memory and without any text: after
 * a restart the first fetch of each source fills it again.
 */
export class ActivityLog {
  private entries = new Map<EventType, Map<string, ActivityEntry>>();

  /** Records one successful fetch. Returns false if it says nothing about activity. */
  record(type: EventType, events: Event[], now = Date.now()): boolean {
    if (!isActivity(type)) return false;
    // Empty can also mean a source fault, except for volcanoes, whose collector throws on one.
    if (events.length === 0 && type !== 'volcano') return false;

    // Headlines are a short list of the latest, so they add up. The other sources send their whole
    // list each time, so anything missing from it was withdrawn or is over.
    const known = type === 'news' ? (this.entries.get(type) ?? []) : [];
    const current = new Map(known);
    for (const event of events) {
      if (event.type !== type || !validateEventPayload(event).valid) continue;
      const id = activityId(event.id);
      current.set(id, { id, type, timestamp: event.timestamp, severity: event.severity });
    }
    for (const [id, entry] of current) if (!countsNow(entry, now)) current.delete(id);
    this.entries.set(type, current);
    return true;
  }

  list(): ActivityEntry[] {
    return [...this.entries.values()].flatMap((byId) => [...byId.values()]);
  }
}
