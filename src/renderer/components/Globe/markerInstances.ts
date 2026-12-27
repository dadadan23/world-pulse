/**
 * Pure layout and animation maths for the instanced event markers. Kept free of
 * React and r3f so it can be unit tested without a WebGL context.
 */
import * as THREE from 'three';
import { latLonToVector3 } from './projection';
import { OB_COLORS } from './palette';
import { relevance } from '@shared/relevance';
import type { Event } from '@shared/types';

/** Maximum number of markers to display; also the capacity of every instance buffer. */
export const MAX_MARKERS = 50;

/** Minimum angular separation (radians) between two markers (~5 degrees). */
const MIN_MARKER_SEPARATION = (5 * Math.PI) / 180;

/** Duration of the marker spawn-in expand+fade, in seconds (PRD R8.4: 300ms). */
export const MARKER_ENTRY_DURATION_S = 0.3;
/** Starting scale fraction for the spawn-in "expand" effect (grows to 1.0). */
const MARKER_ENTRY_START_SCALE = 0.3;

export const MARKER_SIZE = 0.015;
const FEATURED_MARKER_SIZE = 0.025;

export interface MarkerInstance {
  event: Event;
  isFeatured: boolean;
  color: THREE.Color;
  /** Marker, ring and pulse-ring centres sit at slightly different heights. */
  markerPosition: THREE.Vector3;
  ringPosition: THREE.Vector3;
  pulsePosition: THREE.Vector3;
  /** Turns a flat ring so that it lies on the globe surface. */
  orientation: THREE.Quaternion;
}

/** Scale and opacity of one instance at one moment. */
export interface InstanceFrame {
  scale: number;
  opacity: number;
}

export function getMarkerColor(severity?: number, isFeatured?: boolean): string {
  if (isFeatured) return OB_COLORS.amber;
  if (severity === undefined) return OB_COLORS.cyan;
  if (severity >= 7) return OB_COLORS.danger;
  if (severity >= 4) return OB_COLORS.amber;
  return OB_COLORS.cyan;
}

/**
 * Picks the events that get a marker: featured first, then by relevance,
 * dropping those too close to one already picked. The featured event is
 * always kept.
 */
export function selectMarkerEvents(
  events: Event[],
  featuredId: string | undefined,
  now = Date.now()
): Event[] {
  const located = events.filter((e) => e.location);
  const ordered = [
    ...located.filter((e) => e.id === featuredId),
    ...located
      .filter((e) => e.id !== featuredId)
      .sort((a, b) => relevance(b, now) - relevance(a, now) || b.timestamp - a.timestamp),
  ];

  const positions: THREE.Vector3[] = [];
  const result: Event[] = [];
  for (const event of ordered) {
    const position = latLonToVector3(event.location!.lat, event.location!.lon, 1);
    const tooClose =
      event.id !== featuredId && positions.some((p) => p.angleTo(position) < MIN_MARKER_SEPARATION);
    if (!tooClose) {
      result.push(event);
      positions.push(position);
    }
    if (result.length >= MAX_MARKERS) break;
  }
  return result;
}

const ORIGIN = new THREE.Vector3(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

export function buildMarkerInstances(
  events: Event[],
  featuredId: string | undefined,
  radius: number
): MarkerInstance[] {
  return selectMarkerEvents(events, featuredId).map((event) => {
    const { lat, lon } = event.location!;
    const isFeatured = event.id === featuredId;
    const markerPosition = latLonToVector3(lat, lon, radius * 1.01);
    return {
      event,
      isFeatured,
      color: new THREE.Color(getMarkerColor(event.severity, isFeatured)),
      markerPosition,
      ringPosition: latLonToVector3(lat, lon, radius * 1.008),
      pulsePosition: latLonToVector3(lat, lon, radius * 1.006),
      orientation: new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().lookAt(markerPosition, ORIGIN, UP)
      ),
    };
  });
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

// The frame functions write into `out` so that the render loop allocates nothing.

/**
 * The marker dot: expands and fades in, then pulses if featured. With reduced
 * motion it appears at full size and stays there.
 */
export function markerFrame(
  out: InstanceFrame,
  isFeatured: boolean,
  time: number,
  age: number,
  reducedMotion: boolean
): InstanceFrame {
  const entry = reducedMotion ? 1 : easeOutCubic(Math.min(1, age / MARKER_ENTRY_DURATION_S));
  const entryScale = MARKER_ENTRY_START_SCALE + (1 - MARKER_ENTRY_START_SCALE) * entry;
  const pulse = isFeatured && !reducedMotion ? 1 + Math.sin(time * 3) * 0.3 : 1;
  const size = isFeatured ? FEATURED_MARKER_SIZE / MARKER_SIZE : 1;
  out.scale = size * pulse * entryScale;
  out.opacity = entry;
  return out;
}

/** The breathing ring around every marker; held at mid-pulse with reduced motion. */
export function ringFrame(
  out: InstanceFrame,
  isFeatured: boolean,
  time: number,
  reducedMotion: boolean
): InstanceFrame {
  const pulse = reducedMotion ? 0.5 : (Math.sin(time * 2) + 1) / 2;
  out.scale = 1 + pulse * (isFeatured ? 0.8 : 0.3);
  out.opacity = isFeatured ? 0.5 - pulse * 0.3 : 0.3 - pulse * 0.2;
  return out;
}

/** Seconds per expansion; matches the CSS `--ob-timing-pulse` token. */
export const PULSE_PERIOD_S = 3;
/** Concurrent animated rings at full quality (SPEC-384 pulse-ring budget). */
export const MAX_ANIMATED_RINGS = 8;
/** Concurrent rings once the quality ladder has made them static (L3 and below). */
export const MAX_DEGRADED_RINGS = 3;

/** How many rings an event gets and how far they reach, so severity is not colour alone. */
export function pulseRingParams(
  severity: number | undefined,
  isFeatured: boolean
): { count: number; maxScale: number } {
  const level = Math.min(10, Math.max(0, severity ?? 0));
  const bySeverity = level >= 9 ? 3 : level >= 7 ? 2 : level >= 5 ? 1 : 0;
  return { count: Math.max(bySeverity, isFeatured ? 1 : 0), maxScale: 2 + level * 0.2 };
}

export interface PulseRing {
  marker: MarkerInstance;
  /** Severity colour, even for the featured event whose dot is amber. */
  color: THREE.Color;
  /** Offset within the period, 0 to 1, that spaces an event's rings apart. */
  phase: number;
  maxScale: number;
}

/**
 * Hands out the ring budget in marker order (featured, then most relevant). Events past the cap
 * keep their ordinary marker. Static rings are one per event.
 */
export function planPulseRings(
  markers: MarkerInstance[],
  { reducedMotion, degraded }: { reducedMotion: boolean; degraded: boolean }
): PulseRing[] {
  const isStatic = reducedMotion || degraded;
  // Reduced motion alone is not a performance limit, so every severe event keeps its ring.
  let budget = degraded ? MAX_DEGRADED_RINGS : reducedMotion ? MAX_MARKERS : MAX_ANIMATED_RINGS;
  const rings: PulseRing[] = [];
  for (const marker of markers) {
    if (budget === 0) break;
    const { count, maxScale } = pulseRingParams(marker.event.severity, marker.isFeatured);
    const granted = Math.min(isStatic ? Math.min(count, 1) : count, budget);
    const color = new THREE.Color(getMarkerColor(marker.event.severity));
    for (let i = 0; i < granted; i++) {
      rings.push({ marker, color, phase: i / granted, maxScale });
    }
    budget -= granted;
  }
  return rings;
}

/** One expanding ring at one moment. A static ring sits part way out, where it stays visible. */
export function pulseRingFrame(
  out: InstanceFrame,
  ring: Pick<PulseRing, 'phase' | 'maxScale'>,
  time: number,
  isStatic: boolean
): InstanceFrame {
  const t = isStatic ? 0.5 : (time / PULSE_PERIOD_S + ring.phase) % 1;
  out.scale = 1 + t * (ring.maxScale - 1);
  out.opacity = 0.6 * (1 - t);
  return out;
}
