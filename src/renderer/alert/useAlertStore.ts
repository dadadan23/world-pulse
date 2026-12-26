import { create } from 'zustand';
import type { Event } from '@shared/types';
import { isModalOpen } from '../components/ModeDeck/useModeHotkeys';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  advance,
  endAlert,
  INITIAL_ALERT_STATE,
  offer,
  remember,
  startDrill,
  type AlertSettings,
  type AlertState,
} from './alertMachine';
import { createDrillEvent } from './drillEvent';

interface AlertStore extends AlertState {
  /** True once the first event list has arrived. */
  primed: boolean;
  /** Id of the event the globe has finished turning to, so that the marker appears on target. */
  facingId: string | null;
  /** The list sent on connecting: background the first time, possible news after a dropout. */
  receiveInitial: (events: Event[]) => void;
  receiveNew: (events: Event[]) => void;
  /** Applies whatever is due by now, and any changed settings. */
  tick: () => void;
  dismiss: () => void;
  drill: () => void;
}

function currentSettings(): AlertSettings {
  const { alertsEnabled, alertThreshold, alertHoldSeconds, mutedEventTypes } =
    useSettingsStore.getState();
  return {
    enabled: alertsEnabled,
    threshold: alertThreshold,
    holdMs: alertHoldSeconds * 1000,
    mutedEventTypes,
    canStart: !isModalOpen(),
  };
}

/** Session state of alert mode (#395). Nothing here is persisted. */
export const useAlertStore = create<AlertStore>((set, get) => ({
  ...INITIAL_ALERT_STATE,
  primed: false,
  facingId: null,

  receiveInitial: (events) => {
    if (get().primed) get().receiveNew(events);
    else set({ ...remember(get(), events, Date.now()), primed: true });
  },
  receiveNew: (events) => set((state) => offer(state, events, currentSettings(), Date.now())),
  tick: () => set((state) => advance(state, currentSettings(), Date.now())),
  dismiss: () => set((state) => endAlert(state, Date.now())),
  drill: () => {
    const now = Date.now();
    set((state) => startDrill(state, createDrillEvent(now), currentSettings().holdMs, now));
  },
}));

/** The event being alerted on, or null. */
export function selectAlertEvent({ phase }: AlertState): Event | null {
  return phase.name === 'alert' ? phase.event : null;
}
