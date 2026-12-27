import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { EventType } from '@shared/types';
import { SEVERITY_LEVELS } from '@shared/types';
import { getMode, isModeId, type ModeId } from '../modes/registry';
import type { LadderLevel } from '../modes/effectCost';
import { getDisplayTier } from '../quality/displayTier';
import {
  effectiveLevel,
  profileCeiling,
  sanitizeQualityProfile,
  type QualityProfile,
} from '../quality/qualityProfile';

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

/** The one selector effects read to decide how much to draw (SPEC-384 section 6.2). */
export function selectLadderLevel(state: {
  qualityProfile: QualityProfile;
  governorLevel: LadderLevel;
}): LadderLevel {
  return effectiveLevel(
    profileCeiling(state.qualityProfile, getDisplayTier()),
    state.governorLevel
  );
}

/** Persisted alert settings, with anything unusable replaced by its default. */
export function sanitizeAlertSettings(
  stored: Partial<Record<'alertsEnabled' | 'alertThreshold' | 'alertHoldSeconds', unknown>>
): Pick<SettingsState, 'alertsEnabled' | 'alertThreshold' | 'alertHoldSeconds'> {
  const { alertsEnabled, alertThreshold: threshold } = stored;
  const usable =
    typeof threshold === 'number' &&
    threshold >= MIN_ALERT_THRESHOLD &&
    threshold <= MAX_ALERT_THRESHOLD;
  return {
    alertsEnabled: typeof alertsEnabled === 'boolean' ? alertsEnabled : true,
    alertThreshold: usable ? threshold : DEFAULT_ALERT_THRESHOLD,
    alertHoldSeconds:
      ALERT_HOLD_OPTIONS.find((option) => option === stored.alertHoldSeconds) ??
      DEFAULT_ALERT_HOLD_SECONDS,
  };
}

export type TickerSpeed = 'slow' | 'normal' | 'fast';

/** Default severity threshold at/above which ticker rows are pinned + pulsed. */
export const DEFAULT_SEVERITY_THRESHOLD = SEVERITY_LEVELS.high;

/** Alert mode (#395): severity that interrupts the display, and how long each alert holds. */
export const DEFAULT_ALERT_THRESHOLD = SEVERITY_LEVELS.high;
export const MIN_ALERT_THRESHOLD = SEVERITY_LEVELS.medium;
export const MAX_ALERT_THRESHOLD = 10;
export const ALERT_HOLD_OPTIONS = [15, 30, 45, 90] as const;
export type AlertHoldSeconds = (typeof ALERT_HOLD_OPTIONS)[number];
export const DEFAULT_ALERT_HOLD_SECONDS: AlertHoldSeconds = 45;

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
  alertsEnabled: boolean;
  alertThreshold: number;
  alertHoldSeconds: AlertHoldSeconds;
  locationOverride: LocationOverride | null;
  modeOverrides: ModeOverrides;
  qualityProfile: QualityProfile;
  /** Set by the runtime governor (#435); session only, never persisted. */
  governorLevel: LadderLevel;

  setQualityProfile: (profile: QualityProfile) => void;
  toggleMode: (id: ModeId) => void;
  muteEventType: (type: EventType) => void;
  unmuteEventType: (type: EventType) => void;
  toggleEventTypeMuted: (type: EventType) => void;
  setTickerSpeed: (speed: TickerSpeed) => void;
  setSeverityThreshold: (threshold: number) => void;
  setAudioChimeEnabled: (enabled: boolean) => void;
  setAlertsEnabled: (enabled: boolean) => void;
  setAlertThreshold: (threshold: number) => void;
  setAlertHoldSeconds: (seconds: AlertHoldSeconds) => void;
  setLocationOverride: (override: LocationOverride | null) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set, get) => ({
      mutedEventTypes: [],
      tickerSpeed: 'normal',
      severityThreshold: DEFAULT_SEVERITY_THRESHOLD,
      audioChimeEnabled: false,
      alertsEnabled: true,
      alertThreshold: DEFAULT_ALERT_THRESHOLD,
      alertHoldSeconds: DEFAULT_ALERT_HOLD_SECONDS,
      locationOverride: null,
      modeOverrides: {},
      qualityProfile: 'auto',
      governorLevel: 'L0',

      setQualityProfile: (profile) => set({ qualityProfile: profile }),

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
      setAlertsEnabled: (enabled) => set({ alertsEnabled: enabled }),
      setAlertThreshold: (threshold) => set({ alertThreshold: threshold }),
      setAlertHoldSeconds: (seconds) => set({ alertHoldSeconds: seconds }),
      setLocationOverride: (override) => set({ locationOverride: override }),
    }),
    {
      name: 'world-pulse-settings',
      partialize: ({ governorLevel: _session, ...persisted }) => persisted,
      merge: (persisted, current) => {
        const stored = (persisted ?? {}) as Partial<SettingsState>;
        return {
          ...current,
          ...stored,
          ...sanitizeAlertSettings(stored),
          modeOverrides: sanitizeModeOverrides(stored.modeOverrides),
          qualityProfile: sanitizeQualityProfile(stored.qualityProfile),
          governorLevel: current.governorLevel,
        };
      },
    }
  )
);
