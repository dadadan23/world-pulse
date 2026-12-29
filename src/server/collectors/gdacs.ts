/**
 * Tropical cyclones and floods (#581, ADR-415).
 * API: GDACS, the Global Disaster Alert and Coordination System of the United Nations and the
 * European Commission. https://www.gdacs.org/
 *
 * One collector per kind, because health, activity and mutes all go by event type.
 */

import axios from 'axios';
import type { CycloneEvent, DisasterAlertLevel, Event, FloodEvent } from '@shared/types';
import { BaseCollector } from './base';

const URL = 'https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH';
/** A year of Orange and Red events is well under 1 MB. */
const MAX_BYTES = 5 * 1024 * 1024;

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;
const POLL_MS = 30 * MINUTE_MS;
/**
 * A year always has some Orange or Red events of each kind, so an answer without any is a fault
 * and not good news. The search holds at most 100 events, and a year has about 15 of each.
 */
const LOOKBACK_MS = 365 * DAY_MS;

const SEVERITY: Record<DisasterAlertLevel, number> = { orange: 6, red: 8 };
/** An alert that is over stays on display until something more relevant needs its place. */
const ENDED_SEVERITY = 2;

export type DisasterKind = 'cyclone' | 'flood';
type DisasterEvent = CycloneEvent | FloodEvent;

const KINDS: Record<DisasterKind, { name: string; code: string }> = {
  cyclone: { name: 'GDACS Cyclones', code: 'TC' },
  flood: { name: 'GDACS Floods', code: 'FL' },
};

export interface GdacsFeature {
  geometry: { coordinates?: unknown } | null;
  properties: Record<string, unknown>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

function isFeatureList(data: unknown): data is { features: GdacsFeature[] } {
  return (
    isObject(data) &&
    Array.isArray(data.features) &&
    data.features.length > 0 &&
    data.features.every((feature) => isObject(feature) && isObject(feature.properties))
  );
}

/**
 * Every cyclone or flood that was Orange or Red at any point and overlaps the period. Throws on an
 * empty answer, so ask for a period long enough to have some.
 */
export async function fetchDisasters(
  kind: DisasterKind,
  from: number,
  to: number
): Promise<GdacsFeature[]> {
  const day = (time: number) => new Date(time).toISOString().slice(0, 10);
  const { data } = await axios.get<unknown>(URL, {
    timeout: 30_000,
    maxContentLength: MAX_BYTES,
    // No `alertlevel`: naming levels leaves out events that belong in the answer (ADR-415).
    params: { eventlist: KINDS[kind].code, fromdate: day(from), todate: day(to) },
  });
  if (!isFeatureList(data)) throw new Error(`Unrecognised or empty response from ${URL}`);
  return data.features;
}

const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?$/;

/** Times are UTC without saying so, which `Date.parse` would read as local time. */
export function parseGdacsTime(value: unknown): number {
  return typeof value === 'string' && TIME.test(value) ? Date.parse(`${value}Z`) : NaN;
}

/** How bad it is now, or null when it is over or no longer serious. */
function currentLevel({ properties }: GdacsFeature): DisasterAlertLevel | null {
  // Text in the feed, but a real boolean would mean the same.
  if (String(properties.iscurrent) !== 'true') return null;
  // Not `alertlevel`, which stays at the worst level the event ever had.
  const level = text(properties.episodealertlevel).toLowerCase();
  return level === 'orange' || level === 'red' ? level : null;
}

/** "Philippines, Guam, Japan and 3 more": a storm can list every country it ever threatened. */
function shortList(countries: string): string | undefined {
  const names = countries.split(',').flatMap((name) => name.trim() || []);
  if (names.length <= 3) return names.join(', ') || undefined;
  return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
}

function ended(event: DisasterEvent, now: number): DisasterEvent {
  return {
    ...event,
    timestamp: now,
    severity: ENDED_SEVERITY,
    title: `${event.data.name} - ALERT ENDED`,
    description: 'GDACS no longer rates this event Orange or Red.',
    data: { ...event.data, ended: true },
  } as DisasterEvent;
}

export class GdacsCollector extends BaseCollector {
  public readonly expectedLatencyMs = 95 * MINUTE_MS; // three missed polls

  /** Events sent at Orange or Red, by id, so that the end of each one can be told too. */
  private active = new Map<string, DisasterEvent>();

  constructor(private readonly kind: DisasterKind) {
    super(KINDS[kind].name, kind, POLL_MS);
  }

  /** Current events at Orange or Red, and once more each one that has just stopped being that. */
  async fetch(): Promise<Event[]> {
    const now = Date.now();
    const features = await fetchDisasters(this.kind, now - LOOKBACK_MS, now + DAY_MS);

    const active = new Map<string, DisasterEvent>();
    const episodes = new Map<string, number>();
    for (const feature of features) {
      const level = currentLevel(feature);
      if (!level || feature.properties.eventtype !== KINDS[this.kind].code) continue;
      const event = this.transform(feature, level);
      const episode = Number(feature.properties.episodeid) || 0;
      if (episode < (episodes.get(event.id) ?? 0)) continue;
      episodes.set(event.id, episode);
      active.set(event.id, event);
    }

    const over = [...this.active.values()].filter(({ id }) => !active.has(id));
    this.active = active;
    return [...active.values(), ...over.map((event) => ended(event, now))];
  }

  validate(data: unknown): boolean {
    return isFeatureList(data);
  }

  /** Throws when a serious event can't be read: a source that says so beats a missing storm. */
  private transform(
    { geometry, properties }: GdacsFeature,
    alertLevel: DisasterAlertLevel
  ): DisasterEvent {
    const code = KINDS[this.kind].code;
    const { eventid } = properties;
    const id = `gdacs-${code}-${String(eventid)}`;
    const timestamp = parseGdacsTime(properties.datemodified);
    const coordinates = Array.isArray(geometry?.coordinates) ? geometry.coordinates : [];
    const [lon, lat] = coordinates as unknown[];
    if (
      !/^\d+$/.test(String(eventid)) ||
      Number.isNaN(timestamp) ||
      typeof lat !== 'number' ||
      typeof lon !== 'number' ||
      !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
    ) {
      throw new Error(`Unusable ${this.kind} in GDACS response: ${id}`);
    }

    const place = shortList(text(properties.country));
    const base = {
      id,
      timestamp,
      source: 'GDACS',
      location: { lat, lon, name: place },
      severity: SEVERITY[alertLevel],
    };
    const level = alertLevel.toUpperCase();

    if (this.kind === 'flood') {
      const name = text(properties.name) || 'Flood';
      return {
        ...base,
        type: 'flood',
        title: name,
        description: `GDACS rates the expected humanitarian impact ${level}.`,
        data: { name, alertLevel, ended: false },
      };
    }

    // "CHAMPI-26": the year adds nothing to a storm that is happening now.
    const storm = text(properties.eventname).replace(/-\d{2}$/, '');
    const name = storm ? `Cyclone ${storm}` : 'Cyclone';
    const { severitydata } = properties;
    const wind = isObject(severitydata) ? severitydata : {};
    // The strongest wind of the whole storm. A weakened storm keeps the value of its peak.
    const peakWind =
      typeof wind.severity === 'number' && wind.severity > 0 && wind.severityunit === 'km/h'
        ? Math.round(wind.severity)
        : null;
    return {
      ...base,
      type: 'cyclone',
      title: name,
      description:
        `GDACS rates the expected humanitarian impact ${level}.` +
        (peakWind === null ? '' : ` Peak wind ${peakWind} km/h.`),
      data: { name, alertLevel, ended: false, peakWind },
    };
  }
}
