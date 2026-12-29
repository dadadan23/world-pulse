import { describe, expect, it } from 'vitest';
import type { Event, EventType } from '@shared/types';
import {
  advance,
  ALERT_COOLDOWN_MS,
  ALERT_QUEUE_LIMIT,
  endAlert,
  INITIAL_ALERT_STATE,
  offer,
  remember,
  startDrill,
  type AlertSettings,
  type AlertState,
} from './alertMachine';
import { createDrillEvent } from './drillEvent';

const T0 = 1_800_000_000_000;
const MIN = 60_000;
const HOLD = 45_000;
const settings: AlertSettings = {
  enabled: true,
  threshold: 7,
  holdMs: HOLD,
  mutedEventTypes: [],
  canStart: true,
};

function event(id: string, severity: number, over: Partial<Event> = {}): Event {
  return {
    id,
    timestamp: T0,
    type: 'earthquake' as EventType,
    source: 'test',
    location: { lat: 0, lon: 0 },
    severity,
    title: id,
    data: {},
    ...over,
  };
}

const give = (state: AlertState, events: Event[], now = T0, s = settings) =>
  offer(state, events, s, now);
const shown = ({ phase }: AlertState) => (phase.name === 'alert' ? phase.event.id : phase.name);
const queued = (state: AlertState) => state.queue.map((e) => e.id);

describe('alert transitions', () => {
  it('goes from ambient to alert, cooldown and back to ambient', () => {
    let state = give(INITIAL_ALERT_STATE, [event('a', 7)]);
    expect(shown(state)).toBe('a');
    state = advance(state, settings, T0 + HOLD - 1);
    expect(shown(state)).toBe('a');
    state = advance(state, settings, T0 + HOLD);
    expect(shown(state)).toBe('cooldown');
    state = advance(state, settings, T0 + HOLD + ALERT_COOLDOWN_MS - 1);
    expect(shown(state)).toBe('cooldown');
    state = advance(state, settings, T0 + HOLD + ALERT_COOLDOWN_MS);
    expect(shown(state)).toBe('ambient');
  });

  it('holds for the configured time', () => {
    const long = { ...settings, holdMs: 90_000 };
    const state = give(INITIAL_ALERT_STATE, [event('a', 7)], T0, long);
    expect(shown(advance(state, long, T0 + 89_999))).toBe('a');
  });

  it('cools down after an early dismissal too', () => {
    const state = endAlert(give(INITIAL_ALERT_STATE, [event('a', 7)]), T0 + 1000);
    expect(state.phase).toEqual({ name: 'cooldown', endsAt: T0 + 1000 + ALERT_COOLDOWN_MS });
  });
});

describe('what triggers an alert', () => {
  it.each([
    ['below the threshold', event('a', 6.9), {}],
    ['without a severity', event('a', 7, { severity: undefined }), {}],
    ['of a muted type', event('a', 9), { mutedEventTypes: ['earthquake'] as EventType[] }],
    ['when alerts are off', event('a', 9), { enabled: false }],
    ['that is hours old', event('a', 9, { timestamp: T0 - 61 * MIN }), {}],
  ])('ignores an event %s', (_, candidate, over) => {
    const state = give(INITIAL_ALERT_STATE, [candidate], T0, { ...settings, ...over });
    expect(shown(state)).toBe('ambient');
  });

  it('ignores what was already known on connecting', () => {
    const state = remember(INITIAL_ALERT_STATE, [event('a', 9)], T0);
    expect(shown(give(state, [event('a', 9)], T0 + MIN))).toBe('ambient');
  });

  it('alerts when a known minor event is revised above the threshold', () => {
    const state = remember(INITIAL_ALERT_STATE, [event('a', 6.8)], T0);
    expect(shown(give(state, [event('a', 7.1)], T0 + MIN))).toBe('a');
  });

  it('accepts a Kp reading, which is published after its three hours end', () => {
    const storm = event('kp', 8, { type: 'aurora', timestamp: T0 - 200 * MIN });
    expect(shown(give(INITIAL_ALERT_STATE, [storm]))).toBe('kp');
  });

  it.each(['cyclone', 'flood'] as const)('accepts a %s updated up to six hours ago', (type) => {
    const updated = (minutes: number) => event('d', 8, { type, timestamp: T0 - minutes * MIN });
    expect(shown(give(INITIAL_ALERT_STATE, [updated(350)]))).toBe('d');
    expect(shown(give(INITIAL_ALERT_STATE, [updated(370)]))).toBe('ambient');
  });

  it('waits for an open dialog to close', () => {
    const busy = { ...settings, canStart: false };
    const state = give(INITIAL_ALERT_STATE, [event('a', 9)], T0, busy);
    expect(shown(state)).toBe('ambient');
    expect(shown(advance(state, settings, T0 + MIN))).toBe('a');
  });
});

describe('repeats', () => {
  const afterwards = T0 + HOLD + ALERT_COOLDOWN_MS;
  const finished = () => {
    let state = give(INITIAL_ALERT_STATE, [event('a', 7)]);
    state = advance(state, settings, T0 + HOLD);
    return advance(state, settings, afterwards);
  };

  it('never repeats the same event, however often its source resends it', () => {
    let state = finished();
    for (let i = 1; i <= 10; i++) {
      state = give(state, [event('a', 7)], afterwards + i * MIN);
      expect(shown(state)).toBe('ambient');
    }
  });

  it('alerts again only when it is a full point worse than announced', () => {
    let state = finished();
    state = give(state, [event('a', 7.5)], afterwards + 1);
    expect(shown(state)).toBe('ambient');
    // A full point above what was announced is news.
    state = give(state, [event('a', 8)], afterwards + 2);
    expect(shown(state)).toBe('a');
  });

  it('treats the readings of one geomagnetic storm as one event', () => {
    const kp = (id: string, severity: number, at: number) =>
      event(id, severity, { type: 'aurora', timestamp: at });
    let state = give(INITIAL_ALERT_STATE, [kp('kp-1', 7.4, T0)]);
    state = advance(advance(state, settings, T0 + HOLD), settings, afterwards);
    state = give(state, [kp('kp-2', 7.8, T0 + 180 * MIN)], T0 + 190 * MIN);
    expect(shown(state)).toBe('ambient');
    state = give(state, [kp('kp-3', 8.9, T0 + 360 * MIN)], T0 + 370 * MIN);
    expect(shown(state)).toBe('kp-3');
  });

  it('updates the event on screen without extending its hold', () => {
    const state = give(give(INITIAL_ALERT_STATE, [event('a', 7)]), [event('a', 9)], T0 + 10_000);
    expect(state.phase).toMatchObject({ event: { severity: 9 }, endsAt: T0 + HOLD });
    expect(state.queue).toHaveLength(0);
  });
});

describe('several critical events', () => {
  it('shows the most severe first and gives the rest their own turn', () => {
    let state = give(INITIAL_ALERT_STATE, [event('low', 7), event('high', 9), event('mid', 8)]);
    expect(shown(state)).toBe('high');
    expect(queued(state)).toEqual(['mid', 'low']);

    state = advance(state, settings, T0 + HOLD);
    expect(shown(state)).toBe('cooldown');
    state = advance(state, settings, T0 + HOLD + ALERT_COOLDOWN_MS);
    expect(shown(state)).toBe('mid');
    expect(queued(state)).toEqual(['low']);
  });

  it('does not interrupt a hold, even for something worse', () => {
    const state = give(give(INITIAL_ALERT_STATE, [event('a', 7)]), [event('b', 10)], T0 + 1000);
    expect(shown(state)).toBe('a');
    expect(queued(state)).toEqual(['b']);
  });

  it('keeps only the most severe when too many wait', () => {
    const many = Array.from({ length: 8 }, (_, i) => event(`e${i}`, 7 + i * 0.3));
    const state = give(INITIAL_ALERT_STATE, many);
    expect(shown(state)).toBe('e7');
    expect(queued(state)).toEqual(['e6', 'e5', 'e4'].slice(0, ALERT_QUEUE_LIMIT));
  });

  it('drops a waiting event that is no longer news, or that the viewer muted', () => {
    const state = give(INITIAL_ALERT_STATE, [event('a', 9), event('b', 8)]);
    expect(queued(advance(state, settings, T0 + 61 * MIN))).toEqual([]);
    const muted = { ...settings, mutedEventTypes: ['earthquake'] as EventType[] };
    const after = advance(state, muted, T0 + 1);
    expect(shown(after)).toBe('cooldown');
    expect(queued(after)).toEqual([]);
  });
});

describe('drill', () => {
  it('shows and ends without a cooldown', () => {
    let state = startDrill(INITIAL_ALERT_STATE, createDrillEvent(T0), HOLD, T0);
    expect(state.phase).toMatchObject({ name: 'alert', drill: true });
    state = advance(state, settings, T0 + HOLD);
    expect(shown(state)).toBe('ambient');
  });

  it('works while alerts are off and earthquakes are muted', () => {
    const off = { ...settings, enabled: false, mutedEventTypes: ['earthquake'] as EventType[] };
    const state = startDrill(INITIAL_ALERT_STATE, createDrillEvent(T0), HOLD, T0);
    expect(shown(advance(state, off, T0 + 1))).toBe('alert-drill');
  });

  it('gives way to a real event at once, and never replaces one', () => {
    const drill = startDrill(INITIAL_ALERT_STATE, createDrillEvent(T0), HOLD, T0);
    const state = give(drill, [event('real', 8)], T0 + 1000);
    expect(state.phase).toMatchObject({ drill: false, event: { id: 'real' } });
    expect(startDrill(state, createDrillEvent(T0), HOLD, T0)).toBe(state);
  });
});
