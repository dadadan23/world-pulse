import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { OB_COLORS } from './palette';

const SEGMENTS = 180;
/** The circle is built around this axis, then turned to face the sun. */
const BASE_SUN = new THREE.Vector3(0, 0, 1);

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

/** Day/night boundary line plus a labeled marker where the sun is overhead. */
export function Terminator({ sun, radius }: { sun: THREE.Vector3; radius: number }) {
  const groupRef = useRef<THREE.Group>(null);
  const markerRef = useRef<THREE.Mesh>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const world = useMemo(() => new THREE.Vector3(), []);

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute(
      'position',
      new THREE.BufferAttribute(buildTerminatorPositions(BASE_SUN, radius), 3)
    );
    return g;
  }, [radius]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(({ camera }) => {
    groupRef.current?.quaternion.setFromUnitVectors(BASE_SUN, sun);
    if (!markerRef.current || !labelRef.current) return;
    // DOM labels are not depth tested, so hide this one when the marker is over the horizon.
    markerRef.current.getWorldPosition(world);
    const facing = world.dot(camera.position) > radius * radius;
    labelRef.current.style.visibility = facing ? 'visible' : 'hidden';
  });

  return (
    <group ref={groupRef}>
      <lineSegments>
        <primitive attach="geometry" object={geometry} />
        <lineBasicMaterial color={OB_COLORS.amber} transparent opacity={0.9} />
      </lineSegments>
      <mesh ref={markerRef} position={[0, 0, radius]}>
        <sphereGeometry args={[0.014, 12, 12]} />
        <meshBasicMaterial color={OB_COLORS.amber} />
        <Html center zIndexRange={[5, 3]} style={{ pointerEvents: 'none' }}>
          <div ref={labelRef} className="ob-label ob-globe-label">
            Subsolar
          </div>
        </Html>
      </mesh>
    </group>
  );
}
