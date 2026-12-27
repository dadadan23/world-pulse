import type { AuroraEvent } from '@shared/types';

/** Map event severity (0-10 scale) to the polar-disc opacity range from PRD R5.2 (0.05-0.3). */
export function auroraZoneOpacity(severity: number): number {
  const normalized = Math.max(0, Math.min(10, severity)) / 10;
  return 0.05 + normalized * 0.25;
}

/** Resolve which pole(s) an aurora event's disc should render at. */
export function auroraHemispheres(
  hemisphere: AuroraEvent['data']['hemisphere']
): ('north' | 'south')[] {
  return hemisphere === 'both' ? ['north', 'south'] : [hemisphere];
}

/** Geomagnetic north pole (IGRF-13, 2025). The south pole is opposite. It drifts 0.1° in years. */
export const GEOMAGNETIC_POLE = { lat: 80.8, lon: -72.8 };

/**
 * Magnetic latitude of the aurora's edge nearest the equator. NOAA's rule of thumb: about 66° at
 * Kp 0 and 2° closer to the equator for each step, so 56° at Kp 5 and 48° at Kp 9. An average;
 * single nights differ. https://www.spaceweather.gov/content/tips-viewing-aurora
 */
export function auroraBoundaryLat(kp: number): number {
  return 66 - 2 * Math.max(0, Math.min(9, kp));
}

export interface AuroraCap {
  /** Latitude the zone reaches down to, 0-90. */
  boundaryLat: number;
  /** True when it is a magnetic latitude, so the zone is centred on the geomagnetic pole. */
  magnetic: boolean;
}

/** Size and centre of the zone: from Kp, else from the event's location, else none. */
export function auroraCap(event: AuroraEvent): AuroraCap | null {
  const { kpIndex } = event.data;
  if (Number.isFinite(kpIndex)) return { boundaryLat: auroraBoundaryLat(kpIndex), magnetic: true };
  if (!event.location) return null;
  return { boundaryLat: Math.abs(event.location.lat), magnetic: false };
}
