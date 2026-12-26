import { useEffect } from 'react';
import { selectAlertEvent, useAlertStore } from '../alert/useAlertStore';
import { FEATURED_ROTATION_MS } from '../store/eventPrioritizer';
import { useAppStore } from '../store/useAppStore';
import { useSettingsStore } from '../store/useSettingsStore';

function rotate(): void {
  // The display is held on an alert; the featured event waits for it to end.
  if (selectAlertEvent(useAlertStore.getState())) return;
  const { events, rotateFeaturedEvent } = useAppStore.getState();
  if (events.length > 0) rotateFeaturedEvent();
}

/**
 * Moves the featured slot to the next-best event every 60 seconds, and straight away when the
 * viewer mutes the featured event's type.
 */
export function useAutoRotation(): void {
  useEffect(() => {
    const timer = setInterval(rotate, FEATURED_ROTATION_MS);
    const unsubscribe = useSettingsStore.subscribe((state, previous) => {
      if (state.mutedEventTypes === previous.mutedEventTypes) return;
      const { featuredEvent } = useAppStore.getState();
      if (!featuredEvent || state.mutedEventTypes.includes(featuredEvent.type)) rotate();
    });

    return () => {
      clearInterval(timer);
      unsubscribe();
    };
  }, []);
}
