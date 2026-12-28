import { create } from 'zustand';
import type {
  ActivityEntry,
  BaselinesPayload,
  Event,
  ConnectionStatus,
  CollectorHealth,
  FiresPayload,
  IssTrajectory,
  SpaceWeather,
} from '@shared/types';
import {
  FEATURED_MIN_SEVERITY,
  FEATURED_ROTATION_SIZE,
  selectFeaturedEvent,
  rotateFeaturedEvent as rotateFeaturedEventFn,
} from './eventPrioritizer';
import {
  EMPTY_ROTATION,
  fillRotation,
  markSeen,
  turnRotation,
  withoutResting,
  type HistoricalRotation,
} from '../historical/rotation';
import { useSettingsStore } from './useSettingsStore';

/** Backstop only: the server limits the events it sends, to about 140 in all. */
export const MAX_EVENTS = 200;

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
  /** Events that made way lately, latest first, so that one that returns is not news again. */
  expiredEvents: Event[];
  featuredEvent: Event | null;
  /** Ids that rotation has moved on from lately, oldest first. */
  recentFeaturedIds: string[];
  selectedEvent: Event | null;
  /** Which historical sites are on the globe; the others wait for their turn. */
  historicalRotation: HistoricalRotation;
  baselines: BaselinesPayload | null;
  spaceWeather: SpaceWeather | null;
  fires: FiresPayload | null;
  issTrajectory: IssTrajectory | null;
  /** Everything the sources reported lately; null until the server sends it. */
  activity: ActivityEntry[] | null;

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
  /** `expired` lists events that made way for the new ones. */
  addEvents: (events: Event[], expired?: string[]) => void;
  setFeaturedEvent: (event: Event | null) => void;
  rotateFeaturedEvent: () => void;
  turnHistorical: () => void;
  setSelectedEvent: (event: Event | null) => void;
  setBaselines: (baselines: BaselinesPayload) => void;
  setSpaceWeather: (spaceWeather: SpaceWeather) => void;
  setFires: (fires: FiresPayload) => void;
  setIssTrajectory: (issTrajectory: IssTrajectory) => void;
  setActivity: (activity: ActivityEntry[]) => void;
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

/** Events on display, that is neither muted nor resting; only these may be featured. */
function onDisplay(events: Event[], rotation: HistoricalRotation): Event[] {
  const { mutedEventTypes } = useSettingsStore.getState();
  return withoutResting(events, rotation).filter((e) => !mutedEventTypes.includes(e.type));
}

/**
 * Events not seen before, or worse than when last seen. Sources resend their whole list on every
 * update, and an alert that has lasted for months is not news each time.
 */
export function newOrWorse(incoming: Event[], known: Event[]): Event[] {
  const severities = new Map(known.map((e) => [e.id, e.severity ?? 0]));
  return incoming.filter((e) => (e.severity ?? 0) > (severities.get(e.id) ?? -1));
}

const MAX_EXPIRED_EVENTS = 100;

/** Everything seen lately, for `newOrWorse`; the current version of an event comes last and wins. */
export function knownEvents({
  events,
  expiredEvents,
}: Pick<AppState, 'events' | 'expiredEvents'>): Event[] {
  return [...expiredEvents, ...events];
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
  expiredEvents: [],
  featuredEvent: null,
  recentFeaturedIds: [],
  selectedEvent: null,
  historicalRotation: EMPTY_ROTATION,
  baselines: null,
  spaceWeather: null,
  fires: null,
  issTrajectory: null,
  activity: null,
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
    const rotation = fillRotation(get().historicalRotation, events);
    const featuredEvent =
      events.find((e) => e.id === get().featuredEvent?.id) ??
      selectFeaturedEvent(onDisplay(events, rotation));
    set({
      events,
      featuredEvent,
      historicalRotation: markSeen(rotation, featuredEvent),
      // The server sends its log right after this. An older server has none, so drop the last one.
      activity: null,
    });
  },

  addEvents: (newEvents, expired = []) => {
    const { events, featuredEvent, recentFeaturedIds } = get();

    // Deduplicate: Remove existing events with matching IDs
    const replaced = new Set([...newEvents.map((e) => e.id), ...expired]);
    const filtered = events.filter((e) => !replaced.has(e.id));

    // Combine: new events first, then existing (without duplicates)
    const combined = [...newEvents, ...filtered].slice(0, MAX_EVENTS);
    const historicalRotation = fillRotation(get().historicalRotation, combined);

    // Update featured to the highest-priority event that is news in this batch. Sources arrive in
    // separate batches, so one without a location must also give way to located events elsewhere.
    const best = selectFeaturedEvent(
      onDisplay(newOrWorse(newEvents, knownEvents(get())), historicalRotation)
    );
    const takesOver =
      best !== null &&
      (best.severity ?? 0) >= FEATURED_MIN_SEVERITY &&
      (best.location !== null || !onDisplay(combined, historicalRotation).some((e) => e.location));

    let featured = takesOver ? best : refreshed(featuredEvent, newEvents);
    if (featured && expired.includes(featured.id)) {
      // The featured event made way, so its slot goes to the next in line.
      featured = rotateFeaturedEventFn(
        onDisplay(combined, historicalRotation),
        null,
        recentFeaturedIds
      );
    }

    const goneIds = new Set(expired);
    const gone = events.filter((e) => goneIds.has(e.id));

    set({
      events: combined,
      expiredEvents: [...gone, ...get().expiredEvents].slice(0, MAX_EXPIRED_EVENTS),
      featuredEvent: featured,
      historicalRotation: markSeen(historicalRotation, featured),
    });
  },

  setFeaturedEvent: (event) =>
    set((state) => ({
      featuredEvent: event,
      historicalRotation: markSeen(state.historicalRotation, event),
    })),

  rotateFeaturedEvent: () => {
    const { events, featuredEvent, recentFeaturedIds, historicalRotation } = get();
    const recent = featuredEvent
      ? [...recentFeaturedIds.filter((id) => id !== featuredEvent.id), featuredEvent.id].slice(
          1 - FEATURED_ROTATION_SIZE
        )
      : [];
    const next = rotateFeaturedEventFn(
      onDisplay(events, historicalRotation),
      featuredEvent,
      recent
    );
    set({
      featuredEvent: next,
      recentFeaturedIds: recent,
      historicalRotation: markSeen(historicalRotation, next),
    });
  },

  turnHistorical: () =>
    set(({ historicalRotation, events, featuredEvent, selectedEvent }) => ({
      historicalRotation: turnRotation(historicalRotation, events, [
        featuredEvent?.id,
        selectedEvent?.id,
      ]),
    })),

  setSelectedEvent: (event) =>
    set((state) => ({
      selectedEvent: event,
      historicalRotation: markSeen(state.historicalRotation, event),
    })),

  setBaselines: (baselines) => set({ baselines }),

  setSpaceWeather: (spaceWeather) => set({ spaceWeather }),

  setFires: (fires) => set({ fires }),
  setIssTrajectory: (issTrajectory) => set({ issTrajectory }),
  setActivity: (activity) => set({ activity }),

  setInitialized: (initialized) => set({ isInitialized: initialized }),

  setSkyMapOpen: (open) => set({ skyMapOpen: open }),

  setSourceDirectoryOpen: (open) => set({ sourceDirectoryOpen: open }),

  setSettingsOpen: (open) => set({ settingsOpen: open }),

  setGeolocation: (lat, lon) => set({ userLat: lat, userLon: lon, geolocationStatus: 'granted' }),

  setGeolocationDenied: () => set({ userLat: null, userLon: null, geolocationStatus: 'denied' }),
}));
