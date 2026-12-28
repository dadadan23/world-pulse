/**
 * The one AudioContext of the app. Browsers block sound until the viewer has interacted with the
 * page, so it is created on the first press, and every sound before that is a silent no-op.
 */

let audioContext: AudioContext | null = null;

function handleFirstInteraction(): void {
  audioContext ??= new AudioContext();
  window.removeEventListener('pointerdown', handleFirstInteraction);
  window.removeEventListener('keydown', handleFirstInteraction);
}

/** Call once on app mount. */
export function armAudioOnFirstInteraction(): void {
  if (audioContext) return;
  window.addEventListener('pointerdown', handleFirstInteraction);
  window.addEventListener('keydown', handleFirstInteraction);
}

export interface Tone {
  /** Hz. The pitch glides from the first to the second. */
  from: number;
  to: number;
  peakGain: number;
  attackSeconds: number;
  seconds: number;
}

/** Near enough to silence; an exponential ramp can't reach 0. */
const SILENT = 0.0001;

/** Plays one tone. Returns a function that ends it early, or null when sound isn't possible yet. */
export function playTone(tone: Tone): (() => void) | null {
  const context = audioContext;
  if (!context) return null;
  // A touch only counts as an interaction when the finger lifts, after the context was created.
  if (context.state === 'suspended') void context.resume().catch(() => {});

  const now = context.currentTime;
  const end = now + tone.seconds;
  const oscillator = context.createOscillator();
  const gain = context.createGain();

  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(tone.from, now);
  if (tone.to !== tone.from) oscillator.frequency.exponentialRampToValueAtTime(tone.to, end);
  gain.gain.setValueAtTime(SILENT, now);
  gain.gain.exponentialRampToValueAtTime(tone.peakGain, now + tone.attackSeconds);
  gain.gain.exponentialRampToValueAtTime(SILENT, end);

  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.onended = () => {
    oscillator.disconnect();
    gain.disconnect();
  };
  oscillator.start();
  oscillator.stop(end);

  return () => oscillator.stop();
}
