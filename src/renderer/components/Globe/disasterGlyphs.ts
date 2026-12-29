/**
 * Symbols for cyclones and floods (#582): flat shapes that lie on the globe around the event's dot
 * and take the place of its ring, so that each type is told apart by shape as well as by colour.
 */
import * as THREE from 'three';
import type { Event } from '@shared/types';

export type GlyphKind = 'cyclone' | 'flood';

export function glyphKind({ type }: Pick<Event, 'type'>): GlyphKind | null {
  return type === 'cyclone' || type === 'flood' ? type : null;
}

/** A band along `centre`, `thickness` wide at each point. Both take 0 to 1. */
function band(
  centre: (t: number) => THREE.Vector2,
  thickness: (t: number) => number,
  steps = 16
): THREE.Shape {
  const left: THREE.Vector2[] = [];
  const right: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const along = centre(Math.min(1, t + 0.01)).sub(centre(Math.max(0, t - 0.01)));
    const across = new THREE.Vector2(-along.y, along.x).setLength(thickness(t) / 2);
    left.push(centre(t).add(across));
    right.push(centre(t).sub(across));
  }
  return new THREE.Shape([...left, ...right.reverse()]);
}

const EYE_RADIUS = 0.028;
const LINE = 0.009;

/** The storm symbol of weather maps, as drawn north of the equator: an eye with two arms. */
function cycloneShapes(): THREE.Shape[] {
  const eye = new THREE.Shape().absarc(0, 0, EYE_RADIUS + LINE / 2, 0, Math.PI * 2, false);
  eye.holes.push(new THREE.Path().absarc(0, 0, EYE_RADIUS - LINE / 2, 0, Math.PI * 2, true));
  // Each arm leaves the eye and trails behind the anticlockwise wind.
  const arm = (start: number) =>
    band(
      (t) => {
        const angle = start - t * 0.75 * Math.PI;
        const r = EYE_RADIUS * (1 + 1.1 * t);
        return new THREE.Vector2(Math.cos(angle) * r, Math.sin(angle) * r);
      },
      (t) => LINE * (1.2 - 0.9 * t)
    );
  return [eye, arm(Math.PI), arm(0)];
}

/** Waves above and below the dot. */
function floodShapes(): THREE.Shape[] {
  const width = 0.09;
  return [0.028, -0.028, -0.048].map((y) =>
    band(
      (t) => new THREE.Vector2((t - 0.5) * width, y + 0.006 * Math.sin(t * 4 * Math.PI)),
      () => LINE * 0.9,
      24
    )
  );
}

export function glyphGeometry(kind: GlyphKind): THREE.BufferGeometry {
  return new THREE.ShapeGeometry(kind === 'cyclone' ? cycloneShapes() : floodShapes(), 12);
}

/** Storms turn the other way south of the equator, so their symbol is mirrored there. */
export function isMirrored(event: Event): boolean {
  return event.type === 'cyclone' && (event.location?.lat ?? 0) < 0;
}
