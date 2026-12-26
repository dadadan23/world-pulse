import { useMemo, useRef, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useAppStore } from '../../store/useAppStore';
import { latLonToVector3 } from './projection';
import type { CalloutHandle } from '../Callout/Callout';

/**
 * Sits in the rotating globe group and tells the DOM callout where the featured event is on
 * screen, or that it is out of sight.
 */
export function CalloutAnchor({
  target,
  radius,
}: {
  target: RefObject<CalloutHandle | null>;
  radius: number;
}) {
  const location = useAppStore((state) => state.featuredEvent?.location);
  const group = useRef<THREE.Group>(null);
  const local = useMemo(
    () => (location ? latLonToVector3(location.lat, location.lon, radius * 1.01) : null),
    [location, radius]
  );
  const scratch = useRef({ world: new THREE.Vector3(), toCamera: new THREE.Vector3() });

  // May run before RotatingGlobe's frame callback and so trail it by one frame; the next
  // frame catches up.
  useFrame(({ camera, size }) => {
    if (!group.current || !target.current) return;
    if (!local) return target.current.moveTo(null);

    const { world, toCamera } = scratch.current;
    group.current.updateWorldMatrix(true, false);
    world.copy(local).applyMatrix4(group.current.matrixWorld);
    // On the far side when the surface normal points away from the camera.
    toCamera.copy(camera.position).sub(world);
    if (world.dot(toCamera) <= 0) return target.current.moveTo(null);

    camera.updateMatrixWorld();
    world.project(camera);
    target.current.moveTo({
      x: ((world.x + 1) / 2) * size.width,
      y: ((1 - world.y) / 2) * size.height,
    });
  });

  return <group ref={group} />;
}
