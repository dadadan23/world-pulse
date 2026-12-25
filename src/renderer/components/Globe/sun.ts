import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getReducedMotion } from '../../hooks/useReducedMotion';
import { getSolarPosition } from '../../utils/solarPosition';
import { requestGlobeFrame } from './frameLoop';

const SUN_UPDATE_MS = 60_000;
/** Steps below this are invisible on the soft terminator and are applied at once. */
const SNAP_ANGLE = THREE.MathUtils.degToRad(1);
const EASE_RATE = 2;

export function currentSunDirection(date?: Date): THREE.Vector3 {
  const { x, y, z } = getSolarPosition(date).direction;
  return new THREE.Vector3(x, y, z);
}

/**
 * Move `sun` toward `target` in place, so every uniform holding the vector follows.
 * Small steps (and reduced motion) snap; large ones, such as after sleep, ease.
 */
export function stepSunDirection(
  sun: THREE.Vector3,
  target: THREE.Vector3,
  delta: number,
  reducedMotion = false
): void {
  const angle = sun.angleTo(target);
  if (angle === 0) return;
  if (reducedMotion || angle < SNAP_ANGLE) {
    sun.copy(target);
    return;
  }
  const full = new THREE.Quaternion().setFromUnitVectors(sun, target);
  const t = Math.min(1, delta * EASE_RATE);
  sun.applyQuaternion(new THREE.Quaternion().slerp(full, t)).normalize();
}

/**
 * Direction to the sun in globe space. The returned vector keeps its identity for the life
 * of the component and is updated in place; the target is resampled once a minute.
 */
export function useSunDirection(): THREE.Vector3 {
  const sun = useMemo(() => currentSunDirection(), []);
  const target = useRef<THREE.Vector3 | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      target.current = currentSunDirection();
      requestGlobeFrame();
    }, SUN_UPDATE_MS);
    return () => clearInterval(timer);
  }, []);

  useFrame((_, delta) => {
    if (!target.current) return;
    stepSunDirection(sun, target.current, delta, getReducedMotion());
    if (sun.equals(target.current)) target.current = null;
  });

  return sun;
}
