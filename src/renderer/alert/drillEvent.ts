import type { Event } from '@shared/types';

/** Made-up event for the alert drill (#397). It is never added to the event list. */
export function createDrillEvent(now: number): Event {
  return {
    id: 'alert-drill',
    timestamp: now,
    type: 'earthquake',
    source: 'Alert drill',
    location: { lat: 36.5, lon: 70.8 },
    severity: 8,
    title: 'Illustrative event',
    data: { magnitude: 7.4, depth: 24 },
  };
}
