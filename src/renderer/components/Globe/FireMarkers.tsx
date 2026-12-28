import { useLayoutEffect, useMemo, useRef } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { isModeAvailable } from '../../modes/modeActions';
import { atLeast } from '../../quality/qualityProfile';
import { useAppStore } from '../../store/useAppStore';
import {
  selectLadderLevel,
  selectModeActive,
  useSettingsStore,
} from '../../store/useSettingsStore';
import { requestGlobeFrame } from './frameLoop';
import { MAX_FIRES, fireMatrix, visibleFires, wildfireEvent } from './fireInstances';
import { OB_COLORS } from './palette';

/** Pixels the pointer may travel and still count as a click rather than turning the globe. */
const CLICK_SLOP_PX = 4;

function FireSquares({ radius }: { radius: number }) {
  const fires = useAppStore((state) => state.fires);
  const setSelectedEvent = useAppStore((state) => state.setSelectedEvent);
  const degraded = useSettingsStore((state) => atLeast(selectLadderLevel(state), 'L3'));
  const visible = useMemo(() => visibleFires(fires?.clusters ?? [], degraded), [fires, degraded]);

  // Nothing here moves, so the buffer is written only when the data changes.
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    visible.forEach((cluster, i) => mesh.setMatrixAt(i, fireMatrix(matrix, cluster, radius)));
    mesh.count = visible.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.boundingSphere = null; // three.js works it out again for the next click
    requestGlobeFrame();
  }, [visible, radius]);

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    const cluster = e.instanceId === undefined ? undefined : visible[e.instanceId];
    if (!cluster || !fires || e.delta > CLICK_SLOP_PX) return;
    e.stopPropagation();
    setSelectedEvent(wildfireEvent(cluster, fires.satellite));
  };

  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, MAX_FIRES]}
      // The squares cover the globe, so testing them against the view would never hide them.
      frustumCulled={false}
      onClick={handleClick}
    >
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial color={OB_COLORS.amber} transparent opacity={0.8} depthWrite={false} />
    </instancedMesh>
  );
}

/**
 * Wildfires as amber squares in one draw call (#410): square, so that they are never taken for
 * the round event markers. Hidden while the source is off, because old fires would look current.
 */
export function FireMarkers({ radius }: { radius: number }) {
  const active = useSettingsStore(selectModeActive('fires'));
  const muted = useSettingsStore((state) => state.mutedEventTypes.includes('wildfire'));
  const available = useAppStore((state) =>
    isModeAvailable('fires', state.serverStatus?.collectors)
  );
  return active && available && !muted ? <FireSquares radius={radius} /> : null;
}
