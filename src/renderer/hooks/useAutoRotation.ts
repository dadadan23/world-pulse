import { useEffect } from 'react';
import { selectAlertEvent, useAlertStore } from '../alert/useAlertStore';
import { HISTORICAL_TURN_MS } from '../historical/rotation';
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
 * Moves the featured slot to the next event after 60 seconds, and straight away when the viewer
 * mutes the featured event's type. An event that takes the slot in between, because it is news,
 * gets its own full 60 seconds. Historical sites take turns on the globe on a timer of their own.
 */
export function useAutoRotation(): void {
  const featuredId = useAppStore((state) => state.featuredEvent?.id);

  useEffect(() => {
    const timer = setInterval(rotate, FEATURED_ROTATION_MS);
    return () => clearInterval(timer);
  }, [featuredId]);

  useEffect(() => {
    const timer = setInterval(() => useAppStore.getState().turnHistorical(), HISTORICAL_TURN_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(
    () =>
      useSettingsStore.subscribe((state, previous) => {
        if (state.mutedEventTypes === previous.mutedEventTypes) return;
        const { featuredEvent } = useAppStore.getState();
        if (!featuredEvent || state.mutedEventTypes.includes(featuredEvent.type)) rotate();
      }),
    []
  );
}
