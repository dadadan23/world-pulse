/**
 * How often alerts would have interrupted a display (PRD section 5): real earthquakes, cyclones and
 * floods, played through the app's own alert rules at their default settings.
 *
 * The period is fixed, so a different number points to changed rules, not to the news. Geomagnetic
 * storms and volcanoes also raise alerts, but their sources keep no history to play back.
 */
import axios from 'axios';
import type { Event } from '../../src/shared/types';
import {
  advance,
  INITIAL_ALERT_STATE,
  offer,
  remember,
  type AlertSettings,
} from '../../src/renderer/alert/alertMachine';
import {
  DEFAULT_ALERT_HOLD_SECONDS,
  DEFAULT_ALERT_THRESHOLD,
} from '../../src/renderer/store/useSettingsStore';
import {
  fetchDisasters,
  parseGdacsTime,
  type GdacsFeature,
} from '../../src/server/collectors/gdacs';
import { EarthquakeCollector } from '../../src/server/collectors/earthquakes';

const DAY_MS = 24 * 60 * 60_000;

/** Owner decision, 2026-12-27. */
export const MAX_ALERTS_PER_WEEK = 7;

export const ALERT_PERIOD = { from: Date.UTC(2026, 7, 1), days: 91 };

export const DEFAULT_ALERTS: AlertSettings = {
  enabled: true,
  threshold: DEFAULT_ALERT_THRESHOLD,
  holdMs: DEFAULT_ALERT_HOLD_SECONDS * 1000,
  mutedEventTypes: [],
  canStart: true,
};

export interface AlertLoad {
  from: string;
  days: number;
  events: number;
  alerts: number;
  perWeek: number;
  busiestDay: { date: string; alerts: number };
  quietDays: number;
  /** Red cyclones and floods in the replay, or null when GDACS could not be read. */
  disasters?: number | null;
}

/** Runs a display that is always on through `events`, polling like the collector does. */
export function replayAlerts(
  events: readonly Event[],
  settings: AlertSettings,
  { from, days }: { from: number; days: number },
  pollMs = 5 * 60_000
): AlertLoad {
  const sorted = [...events].sort((a, b) => a.timestamp - b.timestamp);
  const perDay = new Array<number>(days).fill(0);
  let state = INITIAL_ALERT_STATE;
  let current: Event | null = null;
  const note = (now: number) => {
    const showing = state.phase.name === 'alert' ? state.phase.event : null;
    if (showing && showing.id !== current?.id) perDay[Math.floor((now - from) / DAY_MS)]++;
    current = showing;
  };

  let due = 0;
  let oldest = 0;
  for (let poll = from; poll < from + days * DAY_MS; poll += pollMs) {
    while (due < sorted.length && sorted[due].timestamp <= poll) due++;
    while (oldest < due && sorted[oldest].timestamp <= poll - DAY_MS) oldest++;
    const recent = sorted.slice(oldest, due);
    // The first list a display receives is background, not news.
    state = poll === from ? remember(state, recent, poll) : offer(state, recent, settings, poll);
    note(poll);
    // Holds and cooldowns end between polls, which lets waiting alerts start.
    while (state.phase.name !== 'ambient' && state.phase.endsAt < poll + pollMs) {
      const now: number = state.phase.endsAt;
      state = advance(state, settings, now);
      note(now);
    }
  }

  const alerts = perDay.reduce((sum, count) => sum + count, 0);
  const busiest = Math.max(...perDay);
  const date = (day: number) => new Date(from + day * DAY_MS).toISOString().slice(0, 10);
  return {
    from: date(0),
    days,
    events: events.length,
    alerts,
    perWeek: (alerts / days) * 7,
    busiestDay: { date: date(perDay.indexOf(busiest)), alerts: busiest },
    quietDays: perDay.filter((count) => count === 0).length,
  };
}

/** The collector's own request and parsing, pointed at the fixed period. */
async function fetchEarthquakes({ from, days }: typeof ALERT_PERIOD): Promise<Event[]> {
  const interceptor = axios.interceptors.request.use((config) => ({
    ...config,
    timeout: 60_000,
    params: {
      ...config.params,
      starttime: new Date(from - DAY_MS).toISOString(),
      endtime: new Date(from + days * DAY_MS).toISOString(),
    },
  }));
  try {
    return await new EarthquakeCollector().fetch();
  } finally {
    axios.interceptors.request.eject(interceptor);
  }
}

/**
 * One event for each cyclone or flood that was ever Red in the period. GDACS keeps only the latest
 * state of each, so the alert is placed at its start. One that went back below Red for a day and
 * returned would have alerted twice.
 */
export function redDisasters(
  features: readonly GdacsFeature[],
  { from, days }: { from: number; days: number }
): Event[] {
  return features.flatMap(({ properties }): Event[] => {
    const start = parseGdacsTime(properties.fromdate);
    if (properties.alertlevel !== 'Red' || !(start < from + days * DAY_MS)) return [];
    return [
      {
        id: `gdacs-${String(properties.eventtype)}-${String(properties.eventid)}`,
        // After the first poll, which a display takes as background.
        timestamp: Math.max(start, from + 1),
        type: properties.eventtype === 'TC' ? 'cyclone' : 'flood',
        source: 'GDACS',
        location: null,
        severity: 8,
        title: String(properties.name),
        data: {},
      },
    ];
  });
}

async function fetchRedDisasters(period: typeof ALERT_PERIOD): Promise<Event[] | null> {
  try {
    const to = period.from + period.days * DAY_MS;
    const lists = await Promise.all([
      fetchDisasters('cyclone', period.from, to),
      fetchDisasters('flood', period.from, to),
    ]);
    return redDisasters(lists.flat(), period);
  } catch (error) {
    console.error('[measures] GDACS could not be read:', error);
    return null;
  }
}

export async function measureAlertLoad(): Promise<AlertLoad> {
  const [events, disasters] = await Promise.all([
    fetchEarthquakes(ALERT_PERIOD),
    fetchRedDisasters(ALERT_PERIOD),
  ]);
  // An empty or partial answer would read as a calm display.
  const lastDay = ALERT_PERIOD.from + (ALERT_PERIOD.days - 1) * DAY_MS;
  if (
    !events.some(
      (e) => e.timestamp < ALERT_PERIOD.from + DAY_MS && e.timestamp >= ALERT_PERIOD.from
    ) ||
    !events.some((e) => e.timestamp >= lastDay)
  ) {
    throw new Error('USGS returned an incomplete list of earthquakes');
  }
  const load = replayAlerts([...events, ...(disasters ?? [])], DEFAULT_ALERTS, ALERT_PERIOD);
  return { ...load, disasters: disasters && disasters.length };
}
