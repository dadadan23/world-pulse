/**
 * Chime for high-severity events, opt-in only (see useSettingsStore.audioChimeEnabled).
 */

import type { EventType } from '@shared/types';
import { playTone } from './audio';

/** Whether a batch of newly-arrived events should trigger the chime. */
export function shouldPlayChime(
  events: Array<{ type: EventType; severity?: number }>,
  options: { mutedEventTypes: EventType[]; severityThreshold: number }
): boolean {
  return events.some(
    (event) =>
      !options.mutedEventTypes.includes(event.type) &&
      (event.severity ?? 0) >= options.severityThreshold
  );
}

/** Plays a single short chime tone. No-op if the user hasn't interacted with the page yet. */
export function playChime(): void {
  playTone({ from: 880, to: 880, peakGain: 0.2, attackSeconds: 0.02, seconds: 0.4 });
}
