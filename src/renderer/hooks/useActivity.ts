/* eslint-disable react-hooks/purity -- Date.now() decides which events are still within a day */

import { useMemo } from 'react';
import { activityId, countsNow } from '@shared/activity';
import type { ActivityEntry } from '@shared/types';
import { useAppStore } from '../store/useAppStore';

/**
 * What the counting widgets count: everything on display, plus the recent events that did not win
 * a place there.
 */
export function useActivity(): ActivityEntry[] {
  const events = useAppStore((state) => state.events);
  const activity = useAppStore((state) => state.activity);

  return useMemo(() => {
    const now = Date.now();
    const counted = new Map<string, ActivityEntry>();
    for (const entry of activity ?? []) if (countsNow(entry, now)) counted.set(entry.id, entry);
    for (const event of events) counted.set(activityId(event.id), event);
    return [...counted.values()];
  }, [events, activity]);
}
