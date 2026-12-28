import { getReducedMotion } from '../hooks/useReducedMotion';
import { useSettingsStore } from '../store/useSettingsStore';
import { playTone, type Tone } from '../utils/audio';

/** Rising when a mode turns on; falling, shorter and quieter when it turns off (#377). */
const ON: Tone = { from: 660, to: 990, peakGain: 0.08, attackSeconds: 0.01, seconds: 0.12 };
const OFF: Tone = { from: 520, to: 390, peakGain: 0.04, attackSeconds: 0.01, seconds: 0.09 };

let endPrevious: (() => void) | null = null;

/** Opt-in. Reduced motion silences it too, like the rest of the feedback for a mode change. */
export function playModeSound(on: boolean): void {
  if (!useSettingsStore.getState().modeSoundEnabled || getReducedMotion()) return;
  // Rapid toggling replaces the sound instead of piling sounds up.
  endPrevious?.();
  endPrevious = playTone(on ? ON : OFF);
}
