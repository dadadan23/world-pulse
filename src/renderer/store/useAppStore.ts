import { create } from 'zustand';
import type {
  BaselinesPayload,
  Event,
  ConnectionStatus,
  CollectorHealth,
  SpaceWeather,
} from '@shared/types';
import {
  FEATURED_MIN_SEVERITY,
  FEATURED_ROTATION_SIZE,
  selectFeaturedEvent,
  rotateFeaturedEvent as rotateFeaturedEventFn,
} from './eventPrioritizer';
import { useSettingsStore } from './useSettingsStore';

export type GeolocationStatus = 'pending' | 'granted' | 'denied';

interface AppState {
  // Connection state
  connectionStatus: ConnectionStatus;
  serverStatus: {
    ready: boolean;
    collectors: CollectorHealth[];
  } | null;

  // Event data
  events: Event[];
  featuredEvent: Event | null;
  /** Ids that rotation has moved on from lately, oldest first. */
  recentFeaturedIds: string[];
  selectedEvent: Event | null;
  baselines: BaselinesPayload | null;
  spaceWeather: SpaceWeather | null;

  // UI state
  isInitialized: boolean;
  hasEverConnected: boolean;
  skyMapOpen: boolean;
  sourceDirectoryOpen: boolean;
  settingsOpen: boolean;

  // Geolocation
  userLat: number | null;
  userLon: number | null;
  geolocationStatus: GeolocationStatus;

  // Actions
  setConnectionStatus: (status: ConnectionStatus) => void;
  setServerStatus: (status: AppState['serverStatus']) => void;
  setEvents: (events: Event[]) => void;
  addEvents: (events: Event[]) => void;
  setFeaturedEvent: (event: Event | null) => void;
  rotateFeaturedEvent: () => void;
  setSelectedEvent: (event: Event | null) => void;
  setBaselines: (baselines: BaselinesPayload) => void;
  setSpaceWeather: (spaceWeather: SpaceWeather) => void;
  setInitialized: (initialized: boolean) => void;
  setSkyMapOpen: (open: boolean) => void;
  setSourceDirectoryOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  setGeolocation: (lat: number, lon: number) => void;
  setGeolocationDenied: () => void;
}

/** True while a dialog or the Sky Map covers the display. */
export function selectModalOpen(
  state: Pick<AppState, 'settingsOpen' | 'skyMapOpen' | 'sourceDirectoryOpen'>
): boolean {
  return state.settingsOpen || state.skyMapOpen || state.sourceDirectoryOpen;
}

/** Events whose type the viewer has not muted; only these may be featured. */
function unmuted(events: Event[]): Event[] {
  const { mutedEventTypes } = useSettingsStore.getState();
  return events.filter((e) => !mutedEventTypes.includes(e.type));
}

/**
 * Events not seen before, or worse than when last seen. Sources resend their whole list on every
 * update, and an alert that has lasted for months is not news each time.
 */
export function newOrWorse(incoming: Event[], known: Event[]): Event[] {
  const severities = new Map(known.map((e) => [e.id, e.severity ?? 0]));
  return incoming.filter((e) => (e.severity ?? 0) > (severities.get(e.id) ?? -1));
}

/** The latest version of the featured event, so that a moving one (the ISS) stays current. */
function refreshed(featured: Event | null, events: Event[]): Event | null {
  return events.find((e) => e.id === featured?.id) ?? featured;
}

export const useAppStore = create<AppState>((set, get) => ({
  // Initial state
  connectionStatus: 'connecting',
  serverStatus: null,
  events: [],
  featuredEvent: null,
  recentFeaturedIds: [],
  selectedEvent: null,
  baselines: null,
  spaceWeather: null,
  isInitialized: false,
  hasEverConnected: false,
  skyMapOpen: false,
  sourceDirectoryOpen: false,
  settingsOpen: false,
  userLat: null,
  userLon: null,
  geolocationStatus: 'pending',

  // Actions
  setConnectionStatus: (status) =>
    set((state) => ({
      connectionStatus: status,
      hasEverConnected: state.hasEverConnected || status === 'connected',
    })),

  setServerStatus: (status) => set({ serverStatus: status }),

  setEvents: (events) => {
    // Auto-select featured event if none set
    const featuredEvent =
      refreshed(get().featuredEvent, events) ?? selectFeaturedEvent(unmuted(events));
    set({ events, featuredEvent });
  },

  addEvents: (newEvents) => {
    const { events } = get();

    // Deduplicate: Remove existing events with matching IDs
    const newIds = new Set(newEvents.map((e) => e.id));
    const filtered = events.filter((e) => !newIds.has(e.id));

    // Combine: new events first, then existing (without duplicates)
    const combined = [...newEvents, ...filtered].slice(0, 100);

    // Update featured to the highest-priority event that is news in this batch. Sources arrive in
    // separate batches, so one without a location must also give way to located events elsewhere.
    const best = selectFeaturedEvent(unmuted(newOrWorse(newEvents, events)));
    const takesOver =
      best !== null &&
      (best.severity ?? 0) >= FEATURED_MIN_SEVERITY &&
      (best.location !== null || !unmuted(combined).some((e) => e.location));

    set({
      events: combined,
      featuredEvent: takesOver ? best : refreshed(get().featuredEvent, newEvents),
    });
  },

  setFeaturedEvent: (event) => set({ featuredEvent: event }),

  rotateFeaturedEvent: () => {
    const { events, featuredEvent, recentFeaturedIds } = get();
    const recent = featuredEvent
      ? [...recentFeaturedIds.filter((id) => id !== featuredEvent.id), featuredEvent.id].slice(
          1 - FEATURED_ROTATION_SIZE
        )
      : [];
    set({
      featuredEvent: rotateFeaturedEventFn(unmuted(events), featuredEvent, recent),
      recentFeaturedIds: recent,
    });
  },

  setSelectedEvent: (event) => set({ selectedEvent: event }),

  setBaselines: (baselines) => set({ baselines }),

  setSpaceWeather: (spaceWeather) => set({ spaceWeather }),

  setInitialized: (initialized) => set({ isInitialized: initialized }),

  setSkyMapOpen: (open) => set({ skyMapOpen: open }),

  setSourceDirectoryOpen: (open) => set({ sourceDirectoryOpen: open }),

  setSettingsOpen: (open) => set({ settingsOpen: open }),

  setGeolocation: (lat, lon) => set({ userLat: lat, userLon: lon, geolocationStatus: 'granted' }),

  setGeolocationDenied: () => set({ userLat: null, userLon: null, geolocationStatus: 'denied' }),
}));
