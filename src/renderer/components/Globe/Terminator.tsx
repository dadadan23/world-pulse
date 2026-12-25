import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { getSolarPosition } from '../../utils/solarPosition';

const SUN_UPDATE_MS = 60_000;
const SEGMENTS = 180;

function currentSunDirection(): THREE.Vector3 {
  const { x, y, z } = getSolarPosition().direction;
  return new THREE.Vector3(x, y, z);
}

/** Direction to the sun in globe space, refreshed once a minute. */
export function useSunDirection(): THREE.Vector3 {
  const [direction, setDirection] = useState(currentSunDirection);

  useEffect(() => {
    const timer = setInterval(() => setDirection(currentSunDirection()), SUN_UPDATE_MS);
    return () => clearInterval(timer);
  }, []);

  return direction;
}

/** Dashed great circle 90 degrees from the sun, as line-segment vertex pairs. */
export function buildTerminatorPositions(sun: THREE.Vector3, radius: number): Float32Array {
  const helper = Math.abs(sun.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const a = new THREE.Vector3().crossVectors(sun, helper).normalize();
  const b = new THREE.Vector3().crossVectors(sun, a).normalize();
  const point = (i: number) => {
    const angle = (i / SEGMENTS) * Math.PI * 2;
    return a
      .clone()
      .multiplyScalar(Math.cos(angle) * radius)
      .addScaledVector(b, Math.sin(angle) * radius);
  };

  const positions: number[] = [];
  // Every other segment is skipped, which draws the dashes without a dashed material.
  for (let i = 0; i < SEGMENTS; i += 2) {
    positions.push(...point(i).toArray(), ...point(i + 1).toArray());
  }
  return new Float32Array(positions);
}

/** Day/night boundary line plus a marker where the sun is overhead. */
export function Terminator({ sun, radius }: { sun: THREE.Vector3; radius: number }) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(buildTerminatorPositions(sun, radius), 3));
    return g;
  }, [sun, radius]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group>
      <lineSegments>
        <primitive attach="geometry" object={geometry} />
        <lineBasicMaterial color="#FF8C42" transparent opacity={0.9} />
      </lineSegments>
      <mesh position={sun.clone().multiplyScalar(radius)}>
        <sphereGeometry args={[0.014, 12, 12]} />
        <meshBasicMaterial color="#FF8C42" />
      </mesh>
    </group>
  );
}
