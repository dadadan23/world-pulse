/**
 * When the display interrupts itself for a critical event (#395). Pure: every function takes the
 * current time and returns the next state, so the rules can be tested without timers.
 *
 *   ambient --critical event--> alert --hold ends or dismissed--> cooldown --> ambient
 *
 * One alert shows at a time. Others wait, most severe first, and each gets its own hold after a
 * cooldown. A drill gives way to a real event at once.
 */
import type { Event, EventType } from '@shared/types';

/** Quiet time after an alert before the next may start. */
export const ALERT_COOLDOWN_MS = 60_000;

/** Waiting alerts beyond this many are dropped, least severe first. */
export const ALERT_QUEUE_LIMIT = 3;

/** An event older than this when it arrives or gets its turn is not news. */
const MAX_AGE_MS = 60 * 60_000;

/**
 * The Kp index covers three hours and is published after they end. Cyclones and floods carry the
 * time of their last update, and cyclones get one about every six hours.
 */
const MAX_AGE_BY_TYPE: Partial<Record<EventType, number>> = {
  aurora: 6 * 60 * 60_000,
  cyclone: 6 * 60 * 60_000,
  flood: 6 * 60 * 60_000,
};

/** How long an ended episode is remembered, so that one that flickers does not alert again. */
export const ALERT_MEMORY_MS = 24 * 60 * 60_000;

/** How much worse an announced event must get to alert again. Small revisions are routine. */
export const REPEAT_RISE = 1;

export interface AlertSettings {
  enabled: boolean;
  threshold: number;
  holdMs: number;
  mutedEventTypes: readonly EventType[];
  /** False while a dialog covers the display: new alerts wait until it closes. */
  canStart: boolean;
}

export type AlertPhase =
  | { name: 'ambient' }
  | { name: 'alert'; event: Event; drill: boolean; endsAt: number }
  | { name: 'cooldown'; endsAt: number };

/** Severity at which an episode was announced or first noted, and when it was last seen. */
interface Seen {
  severity: number;
  at: number;
}

export interface AlertState {
  phase: AlertPhase;
  queue: readonly Event[];
  seen: ReadonlyMap<string, Seen>;
}

export const INITIAL_ALERT_STATE: AlertState = {
  phase: { name: 'ambient' },
  queue: [],
  seen: new Map(),
};

/** Each Kp reading is a new event with its own id, but one storm is one episode. */
function episodeKey(event: Event): string {
  return event.type === 'aurora' ? 'aurora' : event.id;
}

function qualifies(event: Event, settings: AlertSettings): boolean {
  return (
    settings.enabled &&
    (event.severity ?? 0) >= settings.threshold &&
    !settings.mutedEventTypes.includes(event.type)
  );
}

function isFresh(event: Event, now: number): boolean {
  return now - event.timestamp <= (MAX_AGE_BY_TYPE[event.type] ?? MAX_AGE_MS);
}

const bySeverity = (a: Event, b: Event) =>
  (b.severity ?? 0) - (a.severity ?? 0) || b.timestamp - a.timestamp;

/**
 * Notes events without alerting: the list a page receives when it first connects describes the
 * world as it already was.
 */
export function remember(state: AlertState, events: readonly Event[], now: number): AlertState {
  const seen = new Map([...state.seen].filter(([, { at }]) => now - at < ALERT_MEMORY_MS));
  for (const event of events) {
    seen.set(episodeKey(event), { severity: event.severity ?? 0, at: now });
  }
  return { ...state, seen };
}

/** Offers every event of an update. Those that are critical, recent and news alert or wait. */
export function offer(
  state: AlertState,
  events: readonly Event[],
  settings: AlertSettings,
  now: number
): AlertState {
  const critical = events.filter((event) => qualifies(event, settings));
  if (critical.length === 0) return state;

  const known = remember(state, [], now).seen;
  const news: Event[] = [];
  const seen = new Map(known);
  for (const event of critical) {
    const key = episodeKey(event);
    const announced = known.get(key);
    // Something seen while it was minor has not been announced yet.
    const isNews =
      !announced ||
      announced.severity < settings.threshold ||
      (event.severity ?? 0) >= announced.severity + REPEAT_RISE;
    if (isNews) {
      if (isFresh(event, now)) news.push(event);
      seen.set(key, { severity: event.severity ?? 0, at: now });
    } else {
      seen.set(key, { ...announced, at: now });
    }
  }
  let next: AlertState = { ...state, seen };

  // The event on screen is updated in place: it keeps its hold and does not queue again.
  const { phase } = next;
  let waiting = news;
  if (phase.name === 'alert' && !phase.drill) {
    const key = episodeKey(phase.event);
    const update = critical.find((event) => episodeKey(event) === key);
    if (update) next = { ...next, phase: { ...phase, event: update } };
    waiting = news.filter((event) => episodeKey(event) !== key);
  }
  if (waiting.length === 0) return next;

  // The new version of a waiting event comes first, so it is the one that is kept.
  const queue = [...waiting, ...next.queue]
    .filter((event, i, all) => all.findIndex((e) => episodeKey(e) === episodeKey(event)) === i)
    .sort(bySeverity);
  next = { ...next, queue };
  if (next.phase.name === 'alert' && next.phase.drill) {
    next = { ...next, phase: { name: 'ambient' } };
  }
  next = advance(next, settings, now);
  return { ...next, queue: next.queue.slice(0, ALERT_QUEUE_LIMIT) };
}

/**
 * Moves on whatever is due: ends a hold or a cooldown and starts the next waiting alert. Also
 * applies settings that changed, so that muting a type or turning alerts off acts at once.
 */
export function advance(state: AlertState, settings: AlertSettings, now: number): AlertState {
  const { phase } = state;
  const queue = state.queue.filter((event) => qualifies(event, settings) && isFresh(event, now));
  const next = queue.length === state.queue.length ? state : { ...state, queue };

  if (phase.name === 'alert') {
    const wanted = phase.drill || qualifies(phase.event, settings);
    return wanted && now < phase.endsAt ? next : endAlert(next, now);
  }
  if (phase.name === 'cooldown' && now < phase.endsAt) return next;

  const [event, ...rest] = queue;
  if (event && settings.canStart) {
    return {
      ...next,
      queue: rest,
      phase: { name: 'alert', event, drill: false, endsAt: now + settings.holdMs },
    };
  }
  return phase.name === 'ambient' ? next : { ...next, phase: { name: 'ambient' } };
}

/** Ends the current alert early. A drill leaves no cooldown, because nothing happened. */
export function endAlert(state: AlertState, now: number): AlertState {
  if (state.phase.name !== 'alert') return state;
  return {
    ...state,
    phase: state.phase.drill
      ? { name: 'ambient' }
      : { name: 'cooldown', endsAt: now + ALERT_COOLDOWN_MS },
  };
}

/** Shows the drill, unless a real alert is on screen. Works with alerts turned off, as a preview. */
export function startDrill(
  state: AlertState,
  event: Event,
  holdMs: number,
  now: number
): AlertState {
  if (state.phase.name === 'alert' && !state.phase.drill) return state;
  return { ...state, phase: { name: 'alert', event, drill: true, endsAt: now + holdMs } };
}
