import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { EventType } from '@shared/types';
import { SEVERITY_LEVELS } from '@shared/types';
import { getMode, isModeId, MODES, type ModeId } from '../modes/registry';
import type { SceneId } from '../modes/scenes';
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

/** Showtime (#383) in progress: the scene on screen and the modes it shows. */
export interface ShowtimeState {
  auto: boolean;
  scene: SceneId;
  modes: readonly ModeId[];
}

/** What the viewer has chosen, whatever is being previewed or cycled right now. */
export function selectModeChosen(id: ModeId) {
  return (state: Pick<SettingsState, 'modeOverrides'>): boolean =>
    state.modeOverrides[id] ?? getMode(id)?.defaultOn ?? false;
}

/** What the display shows: a preview first, then Showtime, then the viewer's choice. */
export function selectModeActive(id: ModeId) {
  return (state: Pick<SettingsState, 'modeOverrides' | 'peekedModes' | 'showtime'>): boolean =>
    state.peekedModes.includes(id) ||
    (state.showtime?.modes.includes(id) ?? selectModeChosen(id)(state));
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

/** Persisted deck and Showtime settings, with anything unusable replaced by its default. */
export function sanitizeDeckSettings(
  stored: Partial<Record<keyof DeckSettings, unknown>>
): DeckSettings {
  const { showtimeAuto, modeSoundEnabled } = stored;
  return {
    modeSoundEnabled: modeSoundEnabled === true,
    deckIdleSeconds: pick(DECK_IDLE_OPTIONS, stored.deckIdleSeconds, 6),
    showtimeAuto: typeof showtimeAuto === 'boolean' ? showtimeAuto : true,
    showtimeIdleSeconds: pick(SHOWTIME_IDLE_OPTIONS, stored.showtimeIdleSeconds, 30),
    showtimeCycleSeconds: pick(SHOWTIME_CYCLE_OPTIONS, stored.showtimeCycleSeconds, 8),
  };
}

function pick<T>(options: readonly T[], value: unknown, fallback: T): T {
  return options.find((option) => option === value) ?? fallback;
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

/** Seconds without input before the Mode Deck collapses (#375); 0 keeps it open. */
export const DECK_IDLE_OPTIONS = [6, 15, 60, 0] as const;
/** Seconds without input before Showtime starts, and how long it stays on each scene (#383). */
export const SHOWTIME_IDLE_OPTIONS = [30, 60, 300, 900] as const;
export const SHOWTIME_CYCLE_OPTIONS = [8, 15, 30, 60] as const;

interface DeckSettings {
  /** Short sound when the viewer turns a mode on or off (#377). */
  modeSoundEnabled: boolean;
  deckIdleSeconds: (typeof DECK_IDLE_OPTIONS)[number];
  showtimeAuto: boolean;
  showtimeIdleSeconds: (typeof SHOWTIME_IDLE_OPTIONS)[number];
  showtimeCycleSeconds: (typeof SHOWTIME_CYCLE_OPTIONS)[number];
}

/** "Near you" location override (#234), mirrors src/server/locationOverride.ts. */
export interface LocationOverride {
  lat: number;
  lon: number;
  name?: string;
  countryCode?: string;
}

interface SettingsState extends DeckSettings {
  mutedEventTypes: EventType[];
  tickerSpeed: TickerSpeed;
  severityThreshold: number;
  audioChimeEnabled: boolean;
  alertsEnabled: boolean;
  alertThreshold: number;
  alertHoldSeconds: AlertHoldSeconds;
  locationOverride: LocationOverride | null;
  modeOverrides: ModeOverrides;
  /** Modes held down for a preview (#380); session only, never persisted. */
  peekedModes: readonly ModeId[];
  /** Session only, never persisted, so that it can't replace the viewer's own modes. */
  showtime: ShowtimeState | null;
  qualityProfile: QualityProfile;
  /** Set by the runtime governor (#435); session only, never persisted. */
  governorLevel: LadderLevel;

  setQualityProfile: (profile: QualityProfile) => void;
  toggleMode: (id: ModeId) => void;
  /** Turns exactly these modes on. */
  setModes: (ids: readonly ModeId[]) => void;
  setDeckSettings: (settings: Partial<DeckSettings>) => void;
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
      peekedModes: [],
      showtime: null,
      ...sanitizeDeckSettings({}),
      qualityProfile: 'auto',
      governorLevel: 'L0',

      setQualityProfile: (profile) => set({ qualityProfile: profile }),

      toggleMode: (id) => {
        const chosen = selectModeChosen(id)(get());
        set({ modeOverrides: { ...get().modeOverrides, [id]: !chosen } });
      },

      setModes: (ids) =>
        set({ modeOverrides: Object.fromEntries(MODES.map(({ id }) => [id, ids.includes(id)])) }),

      setDeckSettings: (settings) => set(settings),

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
      partialize: ({
        governorLevel: _level,
        peekedModes: _peeked,
        showtime: _showtime,
        ...persisted
      }) => persisted,
      merge: (persisted, current) => {
        const stored = (persisted ?? {}) as Partial<SettingsState>;
        return {
          ...current,
          ...stored,
          ...sanitizeAlertSettings(stored),
          ...sanitizeDeckSettings(stored),
          modeOverrides: sanitizeModeOverrides(stored.modeOverrides),
          qualityProfile: sanitizeQualityProfile(stored.qualityProfile),
          governorLevel: current.governorLevel,
          peekedModes: current.peekedModes,
          showtime: current.showtime,
        };
      },
    }
  )
);
