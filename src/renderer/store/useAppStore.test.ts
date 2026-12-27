import { describe, it, expect, beforeEach } from 'vitest';
import { EMPTY_ROTATION, HISTORICAL_SLOTS } from '../historical/rotation';
import { MAX_EVENTS, newOrWorse, useAppStore } from './useAppStore';
import { useSettingsStore } from './useSettingsStore';
import type { Event } from '@shared/types';

// Shared so that which mock is featured does not depend on a 1 ms race.
const MOCK_TIMESTAMP = Date.now();

function mockEvent(id: string, overrides?: Partial<Event>): Event {
  return {
    id,
    timestamp: MOCK_TIMESTAMP,
    type: 'earthquake',
    source: 'USGS Earthquake Hazards Program',
    location: { lat: 0, lon: 0, name: 'Test Location' },
    severity: 3,
    title: `Event ${id}`,
    data: {},
    ...overrides,
  };
}

describe('useAppStore', () => {
  beforeEach(() => {
    useAppStore.setState({
      connectionStatus: 'connecting',
      serverStatus: null,
      events: [],
      featuredEvent: null,
      selectedEvent: null,
      recentFeaturedIds: [],
      historicalRotation: EMPTY_ROTATION,
      isInitialized: false,
      hasEverConnected: false,
    });
  });

  describe('initial state', () => {
    it('should have correct default values', () => {
      const state = useAppStore.getState();
      expect(state.connectionStatus).toBe('connecting');
      expect(state.events).toEqual([]);
      expect(state.featuredEvent).toBeNull();
      expect(state.selectedEvent).toBeNull();
      expect(state.isInitialized).toBe(false);
      expect(state.hasEverConnected).toBe(false);
    });
  });

  describe('setConnectionStatus', () => {
    it('should update connection status', () => {
      useAppStore.getState().setConnectionStatus('connected');
      expect(useAppStore.getState().connectionStatus).toBe('connected');
    });

    it('should handle all status values', () => {
      const statuses = [
        'connecting',
        'connected',
        'disconnected',
        'error',
        'dormant-reconnecting',
      ] as const;
      for (const status of statuses) {
        useAppStore.getState().setConnectionStatus(status);
        expect(useAppStore.getState().connectionStatus).toBe(status);
      }
    });
  });

  describe('setEvents', () => {
    it('should set events array', () => {
      const events = [mockEvent('1'), mockEvent('2')];
      useAppStore.getState().setEvents(events);
      expect(useAppStore.getState().events).toEqual(events);
    });

    it('should auto-select first event as featured if none set', () => {
      const events = [mockEvent('1'), mockEvent('2')];
      useAppStore.getState().setEvents(events);
      expect(useAppStore.getState().featuredEvent).toEqual(events[0]);
    });

    it('should not override existing featured event', () => {
      const featured = mockEvent('featured');
      useAppStore.setState({ featuredEvent: featured });
      useAppStore.getState().setEvents([mockEvent('1', { severity: 4 }), featured]);
      expect(useAppStore.getState().featuredEvent?.id).toBe('featured');
    });

    it('should handle empty events array', () => {
      useAppStore.getState().setEvents([]);
      expect(useAppStore.getState().events).toEqual([]);
      expect(useAppStore.getState().featuredEvent).toBeNull();
    });
  });

  describe('addEvents', () => {
    it('should prepend new events to existing list', () => {
      useAppStore.getState().setEvents([mockEvent('old')]);
      useAppStore.getState().addEvents([mockEvent('new')]);
      const events = useAppStore.getState().events;
      expect(events[0].id).toBe('new');
      expect(events[1].id).toBe('old');
    });

    it('should cap events', () => {
      const initial = Array.from({ length: MAX_EVENTS - 10 }, (_, i) => mockEvent(`init-${i}`));
      useAppStore.getState().setEvents(initial);
      const added = Array.from({ length: 20 }, (_, i) => mockEvent(`add-${i}`));
      useAppStore.getState().addEvents(added);
      expect(useAppStore.getState().events.length).toBe(MAX_EVENTS);
    });

    it('should update featured event for high severity (>=5)', () => {
      useAppStore.getState().setEvents([mockEvent('low', { severity: 2 })]);
      const highSeverity = mockEvent('high', { severity: 7 });
      useAppStore.getState().addEvents([highSeverity]);
      expect(useAppStore.getState().featuredEvent?.id).toBe('high');
    });

    it('should not update featured for low severity events', () => {
      const initial = mockEvent('initial');
      useAppStore.getState().setEvents([initial]);
      useAppStore.getState().addEvents([mockEvent('low', { severity: 2 })]);
      expect(useAppStore.getState().featuredEvent?.id).toBe('initial');
    });

    it('should deduplicate events with same ID', () => {
      useAppStore.getState().setEvents([mockEvent('iss-position', { title: 'ISS Old' })]);
      useAppStore.getState().addEvents([mockEvent('iss-position', { title: 'ISS New' })]);

      const events = useAppStore.getState().events;
      expect(events.length).toBe(1);
      expect(events[0].title).toBe('ISS New'); // Latest version
    });

    it('should keep latest version of static-ID events', () => {
      useAppStore
        .getState()
        .setEvents([
          mockEvent('planet-mercury', { timestamp: 1000 }),
          mockEvent('planet-venus', { timestamp: 1000 }),
        ]);

      useAppStore.getState().addEvents([mockEvent('planet-mercury', { timestamp: 2000 })]);

      const events = useAppStore.getState().events;
      expect(events.length).toBe(2); // Mercury updated, Venus kept
      const mercury = events.find((e) => e.id === 'planet-mercury');
      expect(mercury?.timestamp).toBe(2000);
    });

    it('should handle multiple duplicates in single batch', () => {
      useAppStore.getState().setEvents([mockEvent('iss-position'), mockEvent('planet-moon')]);

      useAppStore
        .getState()
        .addEvents([
          mockEvent('iss-position'),
          mockEvent('planet-moon'),
          mockEvent('earthquake-new'),
        ]);

      const events = useAppStore.getState().events;
      expect(events.length).toBe(3); // All deduplicated correctly

      // Verify IDs are unique
      const ids = events.map((e) => e.id);
      const uniqueIds = new Set(ids);
      expect(uniqueIds.size).toBe(3);
    });

    it('should preserve event order after deduplication', () => {
      useAppStore
        .getState()
        .setEvents([mockEvent('event-1'), mockEvent('event-2'), mockEvent('event-3')]);

      useAppStore.getState().addEvents([
        mockEvent('event-2'), // Duplicate, should replace old one
        mockEvent('event-4'), // New event
      ]);

      const events = useAppStore.getState().events;
      expect(events.length).toBe(4);
      expect(events[0].id).toBe('event-2'); // New version first
      expect(events[1].id).toBe('event-4'); // New event second
      expect(events[2].id).toBe('event-1'); // Old events follow
      expect(events[3].id).toBe('event-3');
    });
  });

  describe('featured event on live updates', () => {
    beforeEach(() => useSettingsStore.setState({ mutedEventTypes: [] }));

    const planet = mockEvent('venus', { type: 'planet', severity: 8, location: null });
    const featuredId = () => useAppStore.getState().featuredEvent?.id;

    it('does not hand the slot to a planet batch while located events exist', () => {
      useAppStore.getState().setEvents([mockEvent('quake')]);
      useAppStore.getState().addEvents([planet]);
      expect(featuredId()).toBe('quake');
    });

    it('features a planet batch when nothing has a location', () => {
      useAppStore.getState().addEvents([planet]);
      expect(featuredId()).toBe('venus');
    });

    it('follows a new position of the featured event', () => {
      const iss = mockEvent('iss-position', { type: 'iss', severity: 0 });
      useAppStore.getState().setEvents([iss]);
      const moved = { ...iss, location: { lat: 5, lon: 9 } };
      useAppStore.getState().addEvents([moved]);
      expect(useAppStore.getState().featuredEvent).toEqual(moved);

      const reconnected = { ...iss, location: { lat: 6, lon: 11 } };
      useAppStore.getState().setEvents([reconnected]);
      expect(useAppStore.getState().featuredEvent).toEqual(reconnected);
    });

    it('never picks a muted type', () => {
      useSettingsStore.setState({ mutedEventTypes: ['volcano'] });
      const volcano = mockEvent('volcano', { type: 'volcano', severity: 10 });
      useAppStore.getState().setEvents([volcano, mockEvent('quake')]);
      expect(featuredId()).toBe('quake');
      useAppStore.getState().addEvents([volcano]);
      expect(featuredId()).toBe('quake');
      useAppStore.getState().rotateFeaturedEvent();
      expect(featuredId()).toBe('quake');
    });
  });

  describe('setFeaturedEvent', () => {
    it('should set featured event', () => {
      const event = mockEvent('featured');
      useAppStore.getState().setFeaturedEvent(event);
      expect(useAppStore.getState().featuredEvent).toEqual(event);
    });

    it('should allow clearing featured event', () => {
      useAppStore.getState().setFeaturedEvent(mockEvent('1'));
      useAppStore.getState().setFeaturedEvent(null);
      expect(useAppStore.getState().featuredEvent).toBeNull();
    });
  });

  describe('setInitialized', () => {
    it('should set initialized state', () => {
      useAppStore.getState().setInitialized(true);
      expect(useAppStore.getState().isInitialized).toBe(true);
    });
  });

  describe('setServerStatus', () => {
    it('should set server status', () => {
      const status = {
        ready: true,
        collectors: [
          {
            name: 'test',
            status: 'healthy' as const,
            lastFetchAt: null,
            errorCount: 0,
            isEnabled: true,
            qualityTier: 'supplementary' as const,
            intervalMs: 60_000,
            expectedLatencyMs: 15 * 60 * 1000,
            isStale: false,
          },
        ],
      };
      useAppStore.getState().setServerStatus(status);
      expect(useAppStore.getState().serverStatus).toEqual(status);
    });
  });

  describe('hasEverConnected', () => {
    it('should become true when status transitions to connected', () => {
      useAppStore.getState().setConnectionStatus('connected');
      expect(useAppStore.getState().hasEverConnected).toBe(true);
    });

    it('should stay true after subsequent disconnects', () => {
      useAppStore.getState().setConnectionStatus('connected');
      useAppStore.getState().setConnectionStatus('disconnected');
      expect(useAppStore.getState().hasEverConnected).toBe(true);
    });

    it('should remain false for non-connected statuses', () => {
      useAppStore.getState().setConnectionStatus('connecting');
      expect(useAppStore.getState().hasEverConnected).toBe(false);
      useAppStore.getState().setConnectionStatus('error');
      expect(useAppStore.getState().hasEverConnected).toBe(false);
    });
  });
});

describe('ongoing alerts', () => {
  const at = (id: string, severity: number): Event => ({
    id,
    timestamp: Date.now(),
    type: 'volcano',
    source: 'test',
    location: { lat: 0, lon: 0 },
    severity,
    title: id,
    data: {},
  });

  it('counts only unseen or worsening events as news', () => {
    const known = [at('same', 7), at('worse', 4), at('better', 7)];
    const incoming = [at('same', 7), at('worse', 7), at('better', 4), at('new', 0)];
    expect(newOrWorse(incoming, known).map((e) => e.id)).toEqual(['worse', 'new']);
  });

  it('does not take the featured slot again on every update', () => {
    useSettingsStore.setState({ mutedEventTypes: [] });
    useAppStore.setState({ events: [], featuredEvent: null });
    const { addEvents } = useAppStore.getState();
    const featured = () => useAppStore.getState().featuredEvent?.id;
    addEvents([at('volcano', 7)]);
    addEvents([at('quake', 8.9)]);
    addEvents([at('volcano', 7)]);
    expect(featured()).toBe('quake');
    addEvents([at('volcano', 10)]);
    expect(featured()).toBe('volcano');
  });
});

describe('events that made way', () => {
  beforeEach(() => {
    useAppStore.setState({
      events: [],
      expiredEvents: [],
      featuredEvent: null,
      recentFeaturedIds: [],
    });
  });

  it('swaps them for the new ones in one step', () => {
    useAppStore.getState().setEvents([mockEvent('stays'), mockEvent('goes')]);
    useAppStore.getState().addEvents([mockEvent('new')], ['goes']);
    expect(useAppStore.getState().events.map((e) => e.id)).toEqual(['new', 'stays']);
  });

  it('does not treat one that returns as news', () => {
    const strong = mockEvent('strong', { severity: 7 });
    useAppStore.getState().setEvents([strong, mockEvent('other')]);
    useAppStore.getState().addEvents([mockEvent('new')], ['strong']);
    const featured = useAppStore.getState().featuredEvent?.id;
    useAppStore.getState().addEvents([strong]);
    expect(useAppStore.getState().events[0].id).toBe('strong');
    expect(useAppStore.getState().featuredEvent?.id).toBe(featured);
  });

  it('drops a featured event that is gone after a reconnect', () => {
    useAppStore.getState().setEvents([mockEvent('goes')]);
    useAppStore.getState().setEvents([mockEvent('stays')]);
    expect(useAppStore.getState().featuredEvent?.id).toBe('stays');
  });

  it('gives the slot of an expired featured event to the best one left', () => {
    useAppStore.getState().setEvents([mockEvent('goes', { severity: 9 }), mockEvent('next')]);
    useAppStore.getState().addEvents([mockEvent('minor', { severity: 1 })], ['goes']);
    expect(useAppStore.getState().featuredEvent?.id).toBe('next');
  });
});

describe('historical sites', () => {
  const sites = Array.from({ length: 10 }, (_, i) =>
    mockEvent(`site-${i}`, {
      type: 'historical',
      severity: 1,
      data: {
        context: {
          category: 'transport',
          location: { lat: 0, lon: 0 },
          confidence: 'confirmed',
          sourceQuality: 'high',
        },
      },
    })
  );
  beforeEach(() => {
    useAppStore.setState({ featuredEvent: null, historicalRotation: EMPTY_ROTATION });
    useAppStore.getState().setEvents(sites);
  });

  it('keeps every site but features only those on display', () => {
    const { events, historicalRotation } = useAppStore.getState();
    expect(events).toHaveLength(sites.length);
    expect(historicalRotation.onDisplay).toHaveLength(HISTORICAL_SLOTS);
    for (let i = 0; i < sites.length; i++) {
      useAppStore.getState().rotateFeaturedEvent();
      expect(historicalRotation.onDisplay).toContain(useAppStore.getState().featuredEvent?.id);
    }
  });

  it('lets an opened site leave at the next turn after it is closed', () => {
    const { setSelectedEvent, turnHistorical } = useAppStore.getState();
    const site = sites[4];
    const shown = () => useAppStore.getState().historicalRotation.onDisplay.includes(site.id);
    useAppStore.setState({ featuredEvent: null });
    setSelectedEvent(site);
    turnHistorical();
    expect(shown()).toBe(true);
    setSelectedEvent(null);
    // The first site was featured on arrival, so it may go before this one.
    turnHistorical();
    turnHistorical();
    expect(shown()).toBe(false);
  });
});
