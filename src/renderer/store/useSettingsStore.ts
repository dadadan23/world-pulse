import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { EventType } from '@shared/types';
import { SEVERITY_LEVELS } from '@shared/types';
import { getMode, isModeId, type ModeId } from '../modes/registry';

/** Viewer's choices that differ from, or restate, each mode's default. */
export type ModeOverrides = Partial<Record<ModeId, boolean>>;

/** Drop unknown ids and non-boolean values from persisted data. */
export function sanitizeModeOverrides(value: unknown): ModeOverrides {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  const clean: ModeOverrides = {};
  for (const [id, on] of Object.entries(value)) {
    if (isModeId(id) && typeof on === 'boolean') clean[id] = on;
  }
  return clean;
}

export function selectModeActive(id: ModeId) {
  return (state: { modeOverrides: ModeOverrides }): boolean =>
    state.modeOverrides[id] ?? getMode(id)?.defaultOn ?? false;
}

export type TickerSpeed = 'slow' | 'normal' | 'fast';

/** Default severity threshold at/above which ticker rows are pinned + pulsed. */
export const DEFAULT_SEVERITY_THRESHOLD = SEVERITY_LEVELS.high;

/** "Near you" location override (#234), mirrors src/server/locationOverride.ts. */
export interface LocationOverride {
  lat: number;
  lon: number;
  name?: string;
  countryCode?: string;
}

interface SettingsState {
  mutedEventTypes: EventType[];
  tickerSpeed: TickerSpeed;
  severityThreshold: number;
  audioChimeEnabled: boolean;
  locationOverride: LocationOverride | null;
  modeOverrides: ModeOverrides;

  toggleMode: (id: ModeId) => void;
  muteEventType: (type: EventType) => void;
  unmuteEventType: (type: EventType) => void;
  toggleEventTypeMuted: (type: EventType) => void;
  setTickerSpeed: (speed: TickerSpeed) => void;
  setSeverityThreshold: (threshold: number) => void;
  setAudioChimeEnabled: (enabled: boolean) => void;
  setLocationOverride: (override: LocationOverride | null) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      mutedEventTypes: [],
      tickerSpeed: 'normal',
      severityThreshold: DEFAULT_SEVERITY_THRESHOLD,
      audioChimeEnabled: false,
      locationOverride: null,
      modeOverrides: {},

      toggleMode: (id) => {
        const active = selectModeActive(id)(get());
        set({ modeOverrides: { ...get().modeOverrides, [id]: !active } });
      },

      muteEventType: (type) => {
        const { mutedEventTypes } = get();
        if (mutedEventTypes.includes(type)) return;
        set({ mutedEventTypes: [...mutedEventTypes, type] });
      },

      unmuteEventType: (type) => {
        set({ mutedEventTypes: get().mutedEventTypes.filter((t) => t !== type) });
      },

      toggleEventTypeMuted: (type) => {
        const { mutedEventTypes } = get();
        if (mutedEventTypes.includes(type)) {
          set({ mutedEventTypes: mutedEventTypes.filter((t) => t !== type) });
        } else {
          set({ mutedEventTypes: [...mutedEventTypes, type] });
        }
      },

      setTickerSpeed: (speed) => set({ tickerSpeed: speed }),
      setSeverityThreshold: (threshold) => set({ severityThreshold: threshold }),
      setAudioChimeEnabled: (enabled) => set({ audioChimeEnabled: enabled }),
      setLocationOverride: (override) => set({ locationOverride: override }),
    }),
    {
      name: 'world-pulse-settings',
      merge: (persisted, current) => {
        const stored = (persisted ?? {}) as Partial<SettingsState>;
        return {
          ...current,
          ...stored,
          modeOverrides: sanitizeModeOverrides(stored.modeOverrides),
        };
      },
    }
  )
);
