/**
 * Volcano Alert Collector
 * API: USGS Volcano Hazards Program (HANS)
 * https://volcanoes.usgs.gov/hans-public/api/volcano/
 */

import axios from 'axios';
import type { Event, GeoLocation, VolcanoEvent, QualityTier } from '@shared/types';
import { BaseCollector } from './base';

const API = 'https://volcanoes.usgs.gov/hans-public/api/volcano';
/** Every US volcano above its normal state. */
const ELEVATED_URL = `${API}/getElevatedVolcanoes`;
/** Every monitored volcano, including quiet ones, in the same format. */
const MONITORED_URL = `${API}/getMonitoredVolcanoes`;
/** The status lists carry no coordinates; this one does, keyed by the same `vnum`. */
const LOCATIONS_URL = `${API}/getUSVolcanoes`;
const TIMEOUT_MS = 10_000;

interface VolcanoStatus {
  volcano_name: string;
  /** Smithsonian volcano number; null for a few regional entries. */
  vnum: string | null;
  color_code: string | null;
  alert_level: string | null;
  /** UTC without a zone, e.g. `2026-06-19 19:22:36`; null for a volcano never reported on. */
  sent_utc: string | null;
}

type AlertLevel = VolcanoEvent['data']['alertLevel'];
type ColorCode = VolcanoEvent['data']['colorCode'];

const COLOR_FOR_ALERT: Record<AlertLevel, ColorCode> = {
  normal: 'green',
  advisory: 'yellow',
  watch: 'orange',
  warning: 'red',
};
const ALERT_FOR_COLOR: Record<ColorCode, AlertLevel> = {
  green: 'normal',
  yellow: 'advisory',
  orange: 'watch',
  red: 'warning',
};
const SEVERITY: Record<ColorCode, number> = { green: 1, yellow: 4, orange: 7, red: 10 };

/** USGS can leave either scale UNASSIGNED (or empty), so each one fills in for the other. */
function readStatus(entry: VolcanoStatus): { alertLevel: AlertLevel; colorCode: ColorCode } {
  const alert = (entry.alert_level ?? '').toLowerCase();
  const color = (entry.color_code ?? '').toLowerCase();
  const knownAlert = alert in COLOR_FOR_ALERT ? (alert as AlertLevel) : null;
  const knownColor = color in ALERT_FOR_COLOR ? (color as ColorCode) : null;
  return {
    alertLevel: knownAlert ?? (knownColor ? ALERT_FOR_COLOR[knownColor] : 'normal'),
    colorCode: knownColor ?? (knownAlert ? COLOR_FOR_ALERT[knownAlert] : 'green'),
  };
}

const isTextOrNull = (value: unknown) => value === null || typeof value === 'string';

function isElevated(entry: VolcanoStatus): boolean {
  const { alertLevel, colorCode } = readStatus(entry);
  return alertLevel !== 'normal' || colorCode !== 'green';
}

export class VolcanoCollector extends BaseCollector {
  public readonly expectedLatencyMs = 45 * 60 * 1000; // three missed 15 min polls
  public readonly qualityTier: QualityTier = 'primary';
  /** Coordinates by `vnum`. Volcanoes don't move, so one successful fetch lasts. */
  private locations: Map<string, GeoLocation> | null = null;

  constructor() {
    // Update every 15 minutes
    super('USGS Volcanoes', 'volcano', 15 * 60 * 1000);
  }

  /** Volcanoes above their normal state. An empty list means none are, not that a fetch failed. */
  async fetch(): Promise<Event[]> {
    const elevated = await this.fetchElevated();
    if (elevated.length === 0) return [];
    const locations = await this.fetchLocations();
    return elevated.map((entry) => this.transform(entry, locations));
  }

  validate(data: unknown): data is VolcanoStatus[] {
    return (
      Array.isArray(data) &&
      data.every((entry: Partial<Record<keyof VolcanoStatus, unknown>> | null) => {
        if (typeof entry !== 'object' || entry === null) return false;
        return (
          typeof entry.volcano_name === 'string' &&
          isTextOrNull(entry.color_code) &&
          isTextOrNull(entry.alert_level) &&
          isTextOrNull(entry.sent_utc)
        );
      })
    );
  }

  private async fetchElevated(): Promise<VolcanoStatus[]> {
    try {
      return await this.fetchStatuses(ELEVATED_URL);
    } catch (error) {
      console.warn(`[${this.name}] Elevated list failed, using the monitored list:`, error);
      const monitored = await this.fetchStatuses(MONITORED_URL);
      return monitored.filter(isElevated);
    }
  }

  private async fetchStatuses(url: string): Promise<VolcanoStatus[]> {
    const { data } = await axios.get<unknown>(url, { timeout: TIMEOUT_MS });
    if (!this.validate(data)) throw new Error(`Unrecognised response from ${url}`);
    return data;
  }

  /** Without coordinates the alerts are still worth listing, so a failure here is not fatal. */
  private async fetchLocations(): Promise<Map<string, GeoLocation>> {
    if (this.locations) return this.locations;
    const locations = new Map<string, GeoLocation>();
    try {
      const { data } = await axios.get<unknown>(LOCATIONS_URL, { timeout: TIMEOUT_MS });
      if (!Array.isArray(data)) throw new Error(`Unrecognised response from ${LOCATIONS_URL}`);
      for (const { vnum, latitude, longitude } of data) {
        if (vnum && Number.isFinite(latitude) && Number.isFinite(longitude)) {
          locations.set(String(vnum), { lat: latitude, lon: longitude });
        }
      }
      if (locations.size === 0) throw new Error(`No coordinates in ${LOCATIONS_URL}`);
      this.locations = locations;
    } catch (error) {
      console.warn(`[${this.name}] No coordinates; will try again on the next update:`, error);
    }
    return locations;
  }

  private transform(entry: VolcanoStatus, locations: Map<string, GeoLocation>): VolcanoEvent {
    const { alertLevel, colorCode } = readStatus(entry);
    const name = entry.volcano_name;
    const location = entry.vnum ? locations.get(String(entry.vnum)) : undefined;

    return {
      id: `volcano-${entry.vnum ?? name}`,
      timestamp: entry.sent_utc ? Date.parse(`${entry.sent_utc.replace(' ', 'T')}Z`) : Date.now(),
      type: 'volcano',
      source: 'USGS Volcano Hazards Program',
      location: location ? { ...location, name } : null,
      severity: SEVERITY[colorCode],
      title: `${name} - ${alertLevel.toUpperCase()}`,
      description: `Alert: ${alertLevel} | Color: ${colorCode}`,
      data: { volcanoName: name, alertLevel, colorCode },
    };
  }
}
