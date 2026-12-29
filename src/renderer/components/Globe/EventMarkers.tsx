import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useAppStore } from '../../store/useAppStore';
import { useVisibleEvents } from '../../hooks/useVisibleEvents';
import { selectLadderLevel, useSettingsStore } from '../../store/useSettingsStore';
import { atLeast } from '../../quality/qualityProfile';
import { glyphGeometry, glyphKind, isMirrored } from './disasterGlyphs';
import {
  MARKER_SIZE,
  MAX_MARKERS,
  buildMarkerInstances,
  markerFrame,
  planPulseRings,
  pulseRingFrame,
  ringFrame,
  type InstanceFrame,
} from './markerInstances';

// three.js has per-instance transforms but no per-instance opacity, hence the
// small shader. The last two includes match what meshBasicMaterial would output.
const VERTEX_SHADER = `
attribute vec3 aColor;
attribute float aOpacity;
varying vec3 vMarkerColor;
varying float vMarkerOpacity;

void main() {
  vMarkerColor = aColor;
  vMarkerOpacity = aOpacity;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = `
varying vec3 vMarkerColor;
varying float vMarkerOpacity;

void main() {
  gl_FragColor = vec4(vMarkerColor, vMarkerOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** One draw call's worth of instances, with buffers sized once for MAX_MARKERS. */
function createLayer(geometry: THREE.BufferGeometry, isRing: boolean) {
  const color = new THREE.InstancedBufferAttribute(new Float32Array(MAX_MARKERS * 3), 3);
  const opacity = new THREE.InstancedBufferAttribute(new Float32Array(MAX_MARKERS), 1);
  opacity.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aColor', color);
  geometry.setAttribute('aOpacity', opacity);

  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: !isRing,
    side: isRing ? THREE.DoubleSide : THREE.FrontSide,
    // Without this a transparent double-sided mesh is drawn twice.
    forceSinglePass: true,
  });

  const mesh = new THREE.InstancedMesh(geometry, material, MAX_MARKERS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  // Instances move inside the group, so a bounding volume computed once would go stale.
  mesh.frustumCulled = false;
  mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);

  return { mesh, color, opacity };
}

type Layer = ReturnType<typeof createLayer>;

const matrix = new THREE.Matrix4();
const scale = new THREE.Vector3();
const frame: InstanceFrame = { scale: 1, opacity: 1 };

function writeInstance(
  layer: Layer,
  index: number,
  position: THREE.Vector3,
  orientation: THREE.Quaternion,
  color: THREE.Color,
  mirrored = false
) {
  scale.setScalar(frame.scale);
  if (mirrored) scale.x *= -1;
  matrix.compose(position, orientation, scale);
  layer.mesh.setMatrixAt(index, matrix);
  layer.color.setXYZ(index, color.r, color.g, color.b);
  layer.opacity.setX(index, frame.opacity);
}

function commit(layer: Layer, count: number) {
  layer.mesh.count = count;
  layer.mesh.instanceMatrix.needsUpdate = true;
  layer.color.needsUpdate = true;
  layer.opacity.needsUpdate = true;
}

const NO_ROTATION = new THREE.Quaternion();

/**
 * All event markers: dots, rings, pulse rings and the symbols of cyclones and floods, each an
 * instanced mesh, driven by a single `useFrame`. They share one shader.
 */
export function EventMarkers({
  radius,
  reducedMotion,
}: {
  radius: number;
  reducedMotion: boolean;
}) {
  const events = useVisibleEvents();
  const featuredEvent = useAppStore((state) => state.featuredEvent);
  const setFeaturedEvent = useAppStore((state) => state.setFeaturedEvent);
  const setSelectedEvent = useAppStore((state) => state.setSelectedEvent);

  const instances = useMemo(
    () => buildMarkerInstances(events, featuredEvent?.id, radius),
    [events, featuredEvent?.id, radius]
  );

  // From L3 the quality ladder holds the pulse rings still.
  const degraded = useSettingsStore((state) => atLeast(selectLadderLevel(state), 'L3'));
  const pulseRings = useMemo(
    () => planPulseRings(instances, { reducedMotion, degraded }),
    [instances, reducedMotion, degraded]
  );

  const layers = useMemo(
    () => ({
      markers: createLayer(new THREE.SphereGeometry(MARKER_SIZE, 12, 12), false),
      rings: createLayer(new THREE.RingGeometry(0.02, 0.035, 24), true),
      pulses: createLayer(new THREE.RingGeometry(0.03, 0.035, 24), true),
      cyclone: createLayer(glyphGeometry('cyclone'), true),
      flood: createLayer(glyphGeometry('flood'), true),
    }),
    []
  );

  useEffect(
    () => () => {
      for (const { mesh } of Object.values(layers)) {
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        mesh.dispose();
      }
    },
    [layers]
  );

  // First rendered time of each event, so that only new markers animate in.
  const spawnTimes = useRef(new Map<string, number>());
  useEffect(() => {
    const present = new Set(instances.map((i) => i.event.id));
    for (const id of spawnTimes.current.keys()) {
      if (!present.has(id)) spawnTimes.current.delete(id);
    }
  }, [instances]);

  useFrame(({ clock }) => {
    const time = clock.elapsedTime;
    const counts = { rings: 0, cyclone: 0, flood: 0 };
    for (let i = 0; i < instances.length; i++) {
      const marker = instances[i];
      let spawned = spawnTimes.current.get(marker.event.id);
      if (spawned === undefined) {
        spawned = time;
        spawnTimes.current.set(marker.event.id, spawned);
      }

      markerFrame(frame, marker.isFeatured, time, time - spawned, reducedMotion);
      writeInstance(layers.markers, i, marker.markerPosition, NO_ROTATION, marker.color);

      const { event, ringPosition, orientation, color, severityColor } = marker;
      const glyph = glyphKind(event);
      if (glyph) {
        // Holds still, and keeps the opacity of the dot, so that it can be read from a distance.
        frame.scale = marker.isFeatured ? 1.3 : 1;
        const index = counts[glyph]++;
        const mirrored = isMirrored(event);
        writeInstance(layers[glyph], index, ringPosition, orientation, severityColor, mirrored);
      } else {
        ringFrame(frame, marker.isFeatured, time, reducedMotion);
        writeInstance(layers.rings, counts.rings++, ringPosition, orientation, color);
      }
    }
    for (let i = 0; i < pulseRings.length; i++) {
      const ring = pulseRings[i];
      const { pulsePosition, orientation } = ring.marker;
      pulseRingFrame(frame, ring, time, reducedMotion || degraded);
      writeInstance(layers.pulses, i, pulsePosition, orientation, ring.marker.severityColor);
    }
    commit(layers.markers, instances.length);
    commit(layers.rings, counts.rings);
    commit(layers.cyclone, counts.cyclone);
    commit(layers.flood, counts.flood);
    commit(layers.pulses, pulseRings.length);
  });

  // Only the dots are clickable, as before.
  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    const marker = e.instanceId === undefined ? undefined : instances[e.instanceId];
    if (!marker) return;
    e.stopPropagation();
    setFeaturedEvent(marker.event);
    setSelectedEvent(marker.event);
  };

  return (
    <group>
      <primitive object={layers.markers.mesh} onClick={handleClick} />
      <primitive object={layers.rings.mesh} />
      <primitive object={layers.pulses.mesh} />
      <primitive object={layers.cyclone.mesh} />
      <primitive object={layers.flood.mesh} />
    </group>
  );
}
