import { useEffect } from 'react';
import { useAlertStore } from '../alert/useAlertStore';
import { selectModalOpen, useAppStore } from '../store/useAppStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { onActivity } from './activity';
import { nextShowtimeScene, startShowtime, stopShowtime } from './modeActions';

/** Lets go of the mouse after clicking the button, without that counting as an interruption. */
const SETTLE_MS = 1000;

/** Space runs Showtime, unless a focused control uses it. */
export function isShowtimeKey(event: KeyboardEvent): boolean {
  const { key, target } = event;
  const control = 'button, a, input, textarea, select, [contenteditable]';
  return key === ' ' && !(target instanceof Element && target.closest(control));
}

/** True for input on the Showtime control itself, which decides what to do with it. */
function isShowtimeControl(event: Event): boolean {
  if (event.type === 'keydown') {
    const { key } = event as KeyboardEvent;
    if (isShowtimeKey(event as KeyboardEvent)) return true;
    if (key !== ' ' && key !== 'Enter') return false;
  } else if (event.type !== 'pointerdown' && event.type !== 'touchstart') {
    return false;
  }
  return event.target instanceof Element && event.target.closest('[data-showtime]') !== null;
}

/**
 * Showtime (#383): cycles scenes while nobody is there. Starts by itself after a quiet spell and
 * stops on any input. Alerts pause it, and it never starts over a dialog or during a preview.
 */
export function useShowtime(): void {
  const showtime = useSettingsStore((state) => state.showtime);
  const autoStart = useSettingsStore((state) => state.showtimeAuto);
  const idleMs = useSettingsStore((state) => state.showtimeIdleSeconds) * 1000;
  const cycleMs = useSettingsStore((state) => state.showtimeCycleSeconds) * 1000;
  const peeking = useSettingsStore((state) => state.peekedModes.length > 0);
  const alerting = useAlertStore((state) => state.phase.name === 'alert');
  const modalOpen = useAppStore(selectModalOpen);

  const held = alerting || modalOpen || peeking;
  const running = showtime !== null;
  const startedByHand = showtime !== null && !showtime.auto;
  const scene = showtime?.scene;

  useEffect(() => {
    if (!autoStart || running || held) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => startShowtime({ auto: true }), idleMs);
    };
    arm();
    const stopListening = onActivity(arm);
    return () => {
      stopListening();
      clearTimeout(timer);
    };
  }, [autoStart, running, held, idleMs]);

  useEffect(() => {
    if (!running || held) return;
    const timer = setTimeout(nextShowtimeScene, cycleMs);
    return () => clearTimeout(timer);
  }, [running, held, scene, cycleMs]);

  useEffect(() => {
    if (!running) return;
    const startedAt = Date.now();
    return onActivity((event) => {
      if (isShowtimeControl(event)) return;
      const settling = startedByHand && Date.now() - startedAt < SETTLE_MS;
      if (settling && event.type === 'pointermove') return;
      stopShowtime();
    });
  }, [running, startedByHand]);
}
