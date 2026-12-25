/**
 * Pure layout and animation maths for the instanced event markers. Kept free of
 * React and r3f so it can be unit tested without a WebGL context.
 */
import * as THREE from 'three';
import { latLonToVector3 } from './projection';
import { OB_COLORS } from './palette';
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

export function hasPulseRing(event: Event, isFeatured: boolean): boolean {
  return isFeatured || (event.severity !== undefined && event.severity >= 5);
}

/**
 * Picks the events that get a marker: featured first, then by severity and
 * recency, dropping those too close to one already picked. The featured event is
 * always kept.
 */
export function selectMarkerEvents(events: Event[], featuredId: string | undefined): Event[] {
  const located = events.filter((e) => e.location);
  const ordered = [
    ...located.filter((e) => e.id === featuredId),
    ...located
      .filter((e) => e.id !== featuredId)
      .sort((a, b) => (b.severity ?? 0) - (a.severity ?? 0) || b.timestamp - a.timestamp),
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

/**
 * The expanding ring for severe and featured events (2 s cycle). With reduced
 * motion it is a static outer ring, so the cue does not disappear.
 */
export function pulseRingFrame(
  out: InstanceFrame,
  time: number,
  reducedMotion: boolean
): InstanceFrame {
  const t = reducedMotion ? 0.25 : (time % 2) / 2;
  out.scale = 1 + t * 2;
  out.opacity = 0.4 * (1 - t);
  return out;
}
