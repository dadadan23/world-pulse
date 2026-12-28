import { useRef, useMemo, useState, useCallback, useEffect, useLayoutEffect } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { useAppStore } from '../../store/useAppStore';
import { createEarthTextures } from './textureRenderer';
import { latLonToVector3 } from './projection';
import { ne110mCoastlineSource } from './geoJsonCoastlineSource';
import { ne110mBoundarySource } from './geoJsonBoundarySource';
import { CityLabels } from './CityLabels';
import { CITIES } from './cityData';
import { focusOrientation } from './globeFocus';
import { lonToGlobeRotationY, shortestAngleDiff } from './globeRotation';
import { buildIssGroundTrack, ISS_ARC_BACK_DEG, ISS_ARC_FORWARD_DEG } from './issGroundTrack';
import { buildPredictedTrack } from '../../iss/predictedTrack';
import type { GeoPoint } from '../../iss/orbit';
import { auroraCap, auroraHemispheres, auroraZoneOpacity, GEOMAGNETIC_POLE } from './auroraZone';
import { Terminator } from './Terminator';
import { EventMarkers } from './EventMarkers';
import { FireMarkers } from './FireMarkers';
import { selectAlertEvent, useAlertStore } from '../../alert/useAlertStore';
import { Callout, type CalloutHandle } from '../Callout/Callout';
import { CalloutAnchor } from './CalloutAnchor';
import { onPrecompileRequest } from './precompile';
import { requestGlobeFrame } from './frameLoop';
import { START_VIEW_MS, viewerLongitude } from './startView';
import { GlobeFrameLoop } from './GlobeFrameLoop';
import { useSunDirection } from './sun';
import { OB_COLORS } from './palette';
import { useCanvasDpr } from '../../quality/useCanvasDpr';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { atLeast } from '../../quality/qualityProfile';
import {
  selectLadderLevel,
  selectModeActive,
  useSettingsStore,
} from '../../store/useSettingsStore';
import type { ISSEvent, AuroraEvent } from '@shared/types';

const GLOBE_RADIUS = 1;

const ATMOSPHERE_VERTEX_SHADER = `
varying float vFresnel;
varying float vSun;

uniform float uPower;
uniform vec3 uSunDirection;

void main() {
  vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
  vec3 worldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 viewDirection = normalize(cameraPosition - worldPosition);

  float fresnel = 1.0 - clamp(dot(worldNormal, viewDirection), 0.0, 1.0);
  vFresnel = pow(fresnel, uPower);
  vSun = clamp(dot(normalize(normal), normalize(uSunDirection)) * 0.5 + 0.5, 0.0, 1.0);

  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ATMOSPHERE_FRAGMENT_SHADER = `
varying float vFresnel;
varying float vSun;

uniform vec3 uColor;
uniform float uOpacity;
uniform float uIntensity;
uniform float uPulseAmplitude;
uniform float uTime;

void main() {
  float pulse = 1.0 + sin(uTime * 0.6) * uPulseAmplitude;
  float sunBoost = mix(0.85, 1.15, vSun);
  float alpha = vFresnel * uOpacity * uIntensity * pulse * sunBoost;

  gl_FragColor = vec4(uColor, alpha);
}
`;

function AtmosphereLayer({
  scale,
  opacity,
  power,
  intensity,
  reducedMotion,
  sun,
  visible = true,
}: {
  sun: THREE.Vector3;
  visible?: boolean;
  scale: number;
  opacity: number;
  power: number;
  intensity: number;
  reducedMotion: boolean;
}) {
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.AdditiveBlending,
        vertexShader: ATMOSPHERE_VERTEX_SHADER,
        fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
        uniforms: {
          uColor: { value: new THREE.Color(OB_COLORS.atmosphere) },
          uOpacity: { value: opacity },
          uPower: { value: power },
          uIntensity: { value: intensity },
          uPulseAmplitude: { value: reducedMotion ? 0 : 0.05 },
          uSunDirection: { value: sun },
          uTime: { value: 0 },
        },
      }),
    [opacity, power, intensity, reducedMotion, sun]
  );

  useEffect(() => {
    materialRef.current = material;
    return () => material.dispose();
  }, [material]);

  useFrame((state) => {
    if (!materialRef.current) return;
    materialRef.current.uniforms.uTime.value = reducedMotion ? 0 : state.clock.elapsedTime;
  });

  return (
    <mesh visible={visible}>
      <sphereGeometry args={[GLOBE_RADIUS * scale, 64, 32]} />
      <primitive attach="material" object={material} />
    </mesh>
  );
}

/** Multi-layer Fresnel atmosphere: inner soft glow + outer diffuse haze. */
function Atmosphere({ reducedMotion, sun }: { reducedMotion: boolean; sun: THREE.Vector3 }) {
  const showOuter = useSettingsStore((state) => !atLeast(selectLadderLevel(state), 'L5'));
  return (
    <group>
      <AtmosphereLayer
        scale={1.045}
        opacity={0.24}
        power={2.2}
        intensity={0.95}
        reducedMotion={reducedMotion}
        sun={sun}
      />
      <AtmosphereLayer
        visible={showOuter}
        scale={1.095}
        opacity={0.16}
        power={3.4}
        intensity={0.8}
        reducedMotion={reducedMotion}
        sun={sun}
      />
    </group>
  );
}

/** The main earth sphere with canvas texture */
function EarthSphere() {
  const textures = useMemo(
    () => createEarthTextures(ne110mCoastlineSource, ne110mBoundarySource),
    []
  );
  const simplified = useSettingsStore((state) => atLeast(selectLadderLevel(state), 'L6'));
  const showWireframe = useSettingsStore((state) => !atLeast(selectLadderLevel(state), 'L5'));
  const meshRef = useRef<THREE.Mesh>(null);
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);

  // Both stay alive, so switching between them reuses the texture and the compiled shaders.
  const materials = useMemo(() => {
    const shared = {
      map: textures.map,
      emissive: '#001826',
      emissiveIntensity: 0.2,
      toneMapped: false,
    };
    return {
      full: new THREE.MeshStandardMaterial({
        ...shared,
        normalMap: textures.normalMap,
        normalScale: new THREE.Vector2(0.5, 0.5),
        metalness: 0.22,
        roughness: 0.55,
      }),
      simplified: new THREE.MeshLambertMaterial(shared),
    };
  }, [textures]);

  useEffect(
    () => () => {
      materials.full.dispose();
      materials.simplified.dispose();
    },
    [materials]
  );

  useEffect(
    () =>
      onPrecompileRequest((levels) => {
        if (!levels.includes('L6') || !meshRef.current) return;
        const standIn = new THREE.Mesh(meshRef.current.geometry, materials.simplified);
        // On failure the shader is compiled at the switch instead: a hitch, not an error.
        gl.compileAsync(standIn, camera, scene).catch(() => undefined);
      }),
    [gl, scene, camera, materials]
  );

  return (
    <>
      {/* Solid globe with subtle shading; the last-resort level drops the relief */}
      <mesh ref={meshRef}>
        <sphereGeometry args={[GLOBE_RADIUS, 96, 48]} />
        <primitive attach="material" object={simplified ? materials.simplified : materials.full} />
      </mesh>
      {/* Thin rim wireframe overlay for technical aesthetic */}
      <mesh visible={showWireframe}>
        <sphereGeometry args={[GLOBE_RADIUS * 1.002, 48, 24]} />
        <meshBasicMaterial color={OB_COLORS.cyan} wireframe transparent opacity={0.06} />
      </mesh>
    </>
  );
}

/** Pulsing home beacon at user's geolocation */
function HomeBeacon({ reducedMotion }: { reducedMotion: boolean }) {
  const userLat = useAppStore((state) => state.userLat);
  const userLon = useAppStore((state) => state.userLon);
  const geolocationStatus = useAppStore((state) => state.geolocationStatus);
  const ringRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (!ringRef.current) return;
    // Reduced motion keeps a static halo around the dot.
    const t = reducedMotion ? 0.25 : (clock.elapsedTime % 1.8) / 1.8;
    const scale = 1 + t * 3;
    ringRef.current.scale.setScalar(scale);
    (ringRef.current.material as THREE.MeshBasicMaterial).opacity = 0.6 * (1 - t);
  });

  if (geolocationStatus !== 'granted' || userLat === null || userLon === null) return null;

  const position = latLonToVector3(userLat, userLon, GLOBE_RADIUS + 0.005);

  return (
    <group position={position}>
      {/* Static dot */}
      <mesh>
        <sphereGeometry args={[0.012, 8, 8]} />
        <meshBasicMaterial color={OB_COLORS.cyan} />
      </mesh>
      {/* Expanding pulse ring */}
      <mesh ref={ringRef}>
        <ringGeometry args={[0.02, 0.024, 24]} />
        <meshBasicMaterial
          color={OB_COLORS.cyan}
          transparent
          opacity={0.6}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

const ISS_ARC_RADIUS_MULT = 1.012; // matches the primary EventMarker surface offset
const ISS_ARC_TUBE_RADIUS = 0.0035;
/** Real ISS orbital angular speed (degrees/second), used to pace the leading-point sweep. */
const ISS_ORBIT_DEG_PER_SEC = 360 / (92.68 * 60);
/** Time in which the leading point goes from the station to the end of the bright stretch. */
const ISS_SWEEP_SECONDS = ISS_ARC_FORWARD_DEG / ISS_ORBIT_DEG_PER_SEC;
/** Fraction of the approximate arc behind the ISS's current (live marker) position. */
const ISS_ARC_START_FRACTION = ISS_ARC_BACK_DEG / (ISS_ARC_BACK_DEG + ISS_ARC_FORWARD_DEG);

const trackCurve = (points: GeoPoint[]) =>
  new THREE.CatmullRomCurve3(
    points.map((p) => latLonToVector3(p.lat, p.lon, GLOBE_RADIUS * ISS_ARC_RADIUS_MULT))
  );

/**
 * ISS ground track: a bright stretch through the ISS's current position, with a point that sweeps
 * from there to the forward tip at about the ISS's real speed, and the rest of the coming orbit
 * dimmer behind it where that is known.
 */
function IssOrbitArc({
  near,
  far = null,
  startFraction,
  reducedMotion,
}: {
  near: GeoPoint[];
  far?: GeoPoint[] | null;
  /** Where along `near` the ISS is now, 0 to 1. */
  startFraction: number;
  reducedMotion: boolean;
}) {
  const leadRef = useRef<THREE.Mesh>(null);
  const nearCurve = useMemo(() => trackCurve(near), [near]);
  const farCurve = useMemo(() => far && trackCurve(far), [far]);

  useFrame(({ clock }) => {
    if (!leadRef.current) return;
    // With reduced motion the point stays at the ISS's current position.
    const t = reducedMotion ? 0 : (clock.elapsedTime % ISS_SWEEP_SECONDS) / ISS_SWEEP_SECONDS;
    leadRef.current.position.copy(nearCurve.getPointAt(startFraction + t * (1 - startFraction)));
  });

  return (
    <group>
      <mesh>
        <tubeGeometry args={[nearCurve, 48, ISS_ARC_TUBE_RADIUS, 6, false]} />
        <meshBasicMaterial color={OB_COLORS.cyan} transparent opacity={0.45} />
      </mesh>
      {farCurve && (
        <mesh>
          <tubeGeometry args={[farCurve, 160, ISS_ARC_TUBE_RADIUS * 0.7, 6, false]} />
          <meshBasicMaterial color={OB_COLORS.cyan} transparent opacity={0.2} />
        </mesh>
      )}
      <mesh ref={leadRef}>
        <sphereGeometry args={[0.011, 10, 10]} />
        <meshBasicMaterial color={OB_COLORS.cyan} />
      </mesh>
    </group>
  );
}

/** The live ISS event's track: NASA's prediction, or an approximation when there is none. */
function IssOrbitArcLayer({ reducedMotion }: { reducedMotion: boolean }) {
  const issEvent = useAppStore((state) =>
    state.events.find((e): e is ISSEvent => e.type === 'iss')
  );
  const trajectory = useAppStore((state) => state.issTrajectory);
  const time = issEvent?.timestamp ?? 0;
  // The path itself does not move, so it is enough to move its ends once a minute.
  const minute = Math.floor(time / 60_000) * 60_000;
  const predicted = useMemo(
    () => trajectory && buildPredictedTrack(trajectory, minute),
    [trajectory, minute]
  );
  const location = issEvent?.location;
  const approximate = useMemo(
    () => (location && !predicted ? buildIssGroundTrack(location.lat, location.lon) : null),
    [location, predicted]
  );

  if (predicted) {
    return (
      <IssOrbitArc
        near={predicted.near}
        far={predicted.far}
        startFraction={(time - predicted.start) / (predicted.nearEnd - predicted.start)}
        reducedMotion={reducedMotion}
      />
    );
  }
  if (!approximate) return null;
  return (
    <IssOrbitArc
      near={approximate}
      startFraction={ISS_ARC_START_FRACTION}
      reducedMotion={reducedMotion}
    />
  );
}

const AURORA_RADIUS_MULT = 1.018;

const AURORA_VERTEX_SHADER = `
varying float vGradient;
uniform float uIsSouth;

void main() {
  // SphereGeometry's v (uv.y) runs from thetaStart (0) to thetaStart+thetaLength (1).
  // For the north cap, v=0 is at the pole; for the south cap (built from the other
  // side), v=1 is at the pole - uIsSouth picks the orientation where 1.0 = pole.
  vGradient = mix(1.0 - uv.y, uv.y, uIsSouth);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const AURORA_FRAGMENT_SHADER = `
varying float vGradient;
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
uniform float uShimmerAmplitude;

void main() {
  float shimmer = 1.0 + sin(uTime * 1.4 + vGradient * 6.0) * uShimmerAmplitude;
  float alpha = smoothstep(0.0, 1.0, vGradient) * uOpacity * shimmer;
  gl_FragColor = vec4(uColor, alpha);
}
`;

/** Translucent elliptical polar-cap disc for an aurora event, fading from pole to its visible-latitude edge. */
function AuroraDisc({
  pole,
  capAngleRad,
  opacity,
  reducedMotion,
}: {
  pole: 'north' | 'south';
  capAngleRad: number;
  opacity: number;
  reducedMotion: boolean;
}) {
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: AURORA_VERTEX_SHADER,
        fragmentShader: AURORA_FRAGMENT_SHADER,
        uniforms: {
          uColor: { value: new THREE.Color(OB_COLORS.cyan) },
          uOpacity: { value: opacity },
          uIsSouth: { value: pole === 'south' ? 1 : 0 },
          uShimmerAmplitude: { value: reducedMotion ? 0 : 0.15 },
          uTime: { value: 0 },
        },
      }),
    [opacity, pole, reducedMotion]
  );

  useEffect(() => {
    materialRef.current = material;
    return () => material.dispose();
  }, [material]);

  useFrame((state) => {
    if (materialRef.current) {
      materialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    }
  });

  const thetaStart = pole === 'north' ? 0 : Math.PI - capAngleRad;

  return (
    <mesh>
      <sphereGeometry
        args={[GLOBE_RADIUS * AURORA_RADIUS_MULT, 48, 24, 0, Math.PI * 2, thetaStart, capAngleRad]}
      />
      <primitive attach="material" object={material} />
    </mesh>
  );
}

/** Turns the globe's axis to the geomagnetic one, which the aurora is centred on. */
const TO_GEOMAGNETIC_POLE = new THREE.Quaternion().setFromUnitVectors(
  new THREE.Vector3(0, 1, 0),
  latLonToVector3(GEOMAGNETIC_POLE.lat, GEOMAGNETIC_POLE.lon, 1)
);
const UPRIGHT = new THREE.Quaternion();

/** Renders translucent polar-cap discs for the latest aurora event, per PRD R5. */
function AuroraZones({ reducedMotion }: { reducedMotion: boolean }) {
  const auroraEvent = useAppStore((state) =>
    state.events.find((e): e is AuroraEvent => e.type === 'aurora')
  );

  const cap = auroraEvent && auroraCap(auroraEvent);
  if (!cap) return null;

  const capAngleRad = THREE.MathUtils.degToRad(90 - cap.boundaryLat);
  const opacity = auroraZoneOpacity(auroraEvent.severity ?? 0);
  const poles = auroraHemispheres(auroraEvent.data.hemisphere);

  return (
    <group quaternion={cap.magnetic ? TO_GEOMAGNETIC_POLE : UPRIGHT}>
      {poles.map((pole) => (
        <AuroraDisc
          key={pole}
          pole={pole}
          capAngleRad={capAngleRad}
          opacity={opacity}
          reducedMotion={reducedMotion}
        />
      ))}
    </group>
  );
}

/** Container that auto-rotates and holds the globe + markers */
function RotatingGlobe({
  children,
  isPaused,
  reducedMotion,
}: {
  children: React.ReactNode;
  isPaused: boolean;
  reducedMotion: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  const featuredId = useAppStore((state) => state.featuredEvent?.id);
  const targetYRef = useRef<number | null>(null);
  /** Rotation to go back to after an alert; null when no alert has moved the globe. */
  const restoreYRef = useRef<number | null>(null);
  const goal = useRef(new THREE.Quaternion());
  /** True while the globe still shows the viewer's own part of the world. */
  const startViewRef = useRef(true);
  const userLon = useAppStore((state) => state.userLon);

  const turnToFeatured = useCallback(() => {
    const event = useAppStore.getState().featuredEvent;
    if (!event?.location) return;
    // The alert already shows it, and the globe goes back to where it was afterwards.
    if (selectAlertEvent(useAlertStore.getState())?.id === event.id) return;
    targetYRef.current = lonToGlobeRotationY(event.location.lon);
    requestGlobeFrame();
  }, []);

  useLayoutEffect(() => {
    if (ref.current) ref.current.rotation.y = lonToGlobeRotationY(viewerLongitude());
  }, []);

  // The device's location can take a few seconds, or a question to the viewer, to arrive.
  useEffect(() => {
    if (startViewRef.current) targetYRef.current = lonToGlobeRotationY(viewerLongitude());
  }, [userLon]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (!startViewRef.current) return;
      startViewRef.current = false;
      turnToFeatured();
    }, START_VIEW_MS);
    return () => clearTimeout(timer);
  }, [turnToFeatured]);

  // A viewer who takes hold of the globe decides where it goes from there.
  useEffect(() => {
    if (!isPaused || !startViewRef.current) return;
    startViewRef.current = false;
    targetYRef.current = null;
  }, [isPaused]);

  // When a different event with a location is featured, turn the globe to it. A position update
  // of the same event (the ISS, every 10 s) must not pull the globe back.
  useEffect(() => {
    if (featuredId && !startViewRef.current) turnToFeatured();
  }, [featuredId, turnToFeatured]);

  useFrame(({ camera }, delta) => {
    if (!ref.current) return;

    const alertEvent = selectAlertEvent(useAlertStore.getState());
    if (alertEvent?.location || restoreYRef.current !== null) {
      const globe = ref.current;
      if (alertEvent?.location) {
        if (restoreYRef.current === null) {
          restoreYRef.current = globe.rotation.y;
          if (useAppStore.getState().featuredEvent?.id === alertEvent.id) targetYRef.current = null;
        }
        const { lat, lon } = alertEvent.location;
        focusOrientation(lat, lon, camera.position, goal.current);
      } else {
        goal.current.setFromAxisAngle(GLOBE_AXIS, restoreYRef.current!);
      }
      if (
        reducedMotion ||
        globe.quaternion.angleTo(goal.current) < ROTATION_CONVERGENCE_THRESHOLD
      ) {
        globe.quaternion.copy(goal.current);
        const facingId = alertEvent?.location ? alertEvent.id : null;
        if (useAlertStore.getState().facingId !== facingId) useAlertStore.setState({ facingId });
        if (!alertEvent?.location) {
          globe.rotation.set(0, restoreYRef.current!, 0);
          restoreYRef.current = null;
        }
      } else {
        globe.quaternion.slerp(
          goal.current,
          Math.min(ROTATION_INTERPOLATION_SPEED * delta, MAX_ROTATION_STEP)
        );
      }
      return;
    }

    if (targetYRef.current !== null) {
      // Smoothly interpolate towards the target rotation, taking the shortest path
      const diff = shortestAngleDiff(ref.current.rotation.y, targetYRef.current);
      // Reduced motion jumps to the featured event instead of spinning to it.
      if (reducedMotion || Math.abs(diff) < ROTATION_CONVERGENCE_THRESHOLD) {
        ref.current.rotation.y += diff;
        targetYRef.current = null;
      } else {
        ref.current.rotation.y +=
          diff * Math.min(ROTATION_INTERPOLATION_SPEED * delta, MAX_ROTATION_STEP);
      }
    } else if (!isPaused && !reducedMotion && !startViewRef.current) {
      ref.current.rotation.y += delta * 0.06;
    }
  });

  return <group ref={ref}>{children}</group>;
}

const GLOBE_AXIS = new THREE.Vector3(0, 1, 0);

/** Speed multiplier for globe rotation animation (radians/second scale factor). */
const ROTATION_INTERPOLATION_SPEED = 2.5;

/** Maximum per-frame rotation step to prevent sudden jumps on low frame rates. */
const MAX_ROTATION_STEP = 0.25;

/** Convergence threshold (~0.3 degrees) below which rotation animation is considered complete. */
const ROTATION_CONVERGENCE_THRESHOLD = 0.005;

const GRATICULE_RADIUS = GLOBE_RADIUS * 1.003;
const GRATICULE_STEPS = 64;

function buildGraticulePositions(): Float32Array {
  const pts: number[] = [];

  // Parallels at every 30° latitude (skip poles)
  for (const lat of [-60, -30, 0, 30, 60]) {
    for (let i = 0; i < GRATICULE_STEPS; i++) {
      const lon1 = (i / GRATICULE_STEPS) * 360 - 180;
      const lon2 = ((i + 1) / GRATICULE_STEPS) * 360 - 180;
      const p1 = latLonToVector3(lat, lon1, GRATICULE_RADIUS);
      const p2 = latLonToVector3(lat, lon2, GRATICULE_RADIUS);
      pts.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  }

  // Meridians at every 30° longitude
  for (let lon = -180; lon < 180; lon += 30) {
    for (let i = 0; i < GRATICULE_STEPS; i++) {
      const lat1 = (i / GRATICULE_STEPS) * 180 - 90;
      const lat2 = ((i + 1) / GRATICULE_STEPS) * 180 - 90;
      const p1 = latLonToVector3(lat1, lon, GRATICULE_RADIUS);
      const p2 = latLonToVector3(lat2, lon, GRATICULE_RADIUS);
      pts.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  }

  return new Float32Array(pts);
}

/** Latitude/longitude graticule grid — subtle geographic reference lines */
function Graticule() {
  const positions = useMemo(() => buildGraticulePositions(), []);

  return (
    <lineSegments>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[positions, 3]}
          count={positions.length / 3}
          itemSize={3}
        />
      </bufferGeometry>
      <lineBasicMaterial color={OB_COLORS.cyan} transparent opacity={0.09} />
    </lineSegments>
  );
}

const STAR_COUNT = 800;

const STAR_VERTEX_SHADER = `
attribute float aSize;
attribute float aPhase;
varying float vTwinkle;
uniform float uTime;
uniform float uTwinkleAmplitude;

void main() {
  vTwinkle = 1.0 + sin(uTime * 0.8 + aPhase) * uTwinkleAmplitude;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * (300.0 / -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const STAR_FRAGMENT_SHADER = `
varying float vTwinkle;
uniform vec3 uColor;
uniform float uBaseOpacity;

void main() {
  vec2 coord = gl_PointCoord - vec2(0.5);
  float dist = length(coord);
  if (dist > 0.5) discard;
  float edgeFade = smoothstep(0.5, 0.0, dist);
  gl_FragColor = vec4(uColor, uBaseOpacity * vTwinkle * edgeFade);
}
`;

/** Small background stars for ambiance, with varied size and a slow per-star twinkle for depth. */
function Stars({ reducedMotion }: { reducedMotion: boolean }) {
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);

  const { positions, sizes, phases } = useMemo(() => {
    const pos = new Float32Array(STAR_COUNT * 3);
    const sizeArr = new Float32Array(STAR_COUNT);
    const phaseArr = new Float32Array(STAR_COUNT);
    /* eslint-disable react-hooks/purity -- decorative star field generated once via useMemo([]) */
    for (let i = 0; i < STAR_COUNT; i++) {
      const r = 8 + Math.random() * 15;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      pos[i * 3 + 2] = r * Math.cos(phi);
      // Most stars stay small and dim; a handful render larger/brighter for a sense of depth.
      sizeArr[i] = Math.random() < 0.08 ? 2.2 + Math.random() * 1.8 : 0.8 + Math.random();
      phaseArr[i] = Math.random() * Math.PI * 2;
    }
    /* eslint-enable react-hooks/purity */
    return { positions: pos, sizes: sizeArr, phases: phaseArr };
  }, []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        vertexShader: STAR_VERTEX_SHADER,
        fragmentShader: STAR_FRAGMENT_SHADER,
        uniforms: {
          uColor: { value: new THREE.Color(OB_COLORS.stars) },
          uBaseOpacity: { value: 0.3 },
          uTwinkleAmplitude: { value: reducedMotion ? 0 : 0.25 },
          uTime: { value: 0 },
        },
      }),
    [reducedMotion]
  );

  useEffect(() => {
    materialRef.current = material;
    return () => material.dispose();
  }, [material]);

  useFrame((state) => {
    if (materialRef.current) materialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
  });

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[positions, 3]}
          count={STAR_COUNT}
          itemSize={3}
        />
        <bufferAttribute
          attach="attributes-aSize"
          args={[sizes, 1]}
          count={STAR_COUNT}
          itemSize={1}
        />
        <bufferAttribute
          attach="attributes-aPhase"
          args={[phases, 1]}
          count={STAR_COUNT}
          itemSize={1}
        />
      </bufferGeometry>
      <primitive attach="material" object={material} />
    </points>
  );
}

const CITY_LIGHT_VERTEX_SHADER = `
varying float vNightFactor;
uniform vec3 uSunDirection;

void main() {
  // Points sit directly on the globe surface, so the normalized local position
  // doubles as the surface normal; the sun direction is in the same globe space.
  float sunDot = dot(normalize(position), normalize(uSunDirection));
  vNightFactor = smoothstep(0.15, -0.15, sunDot);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = 64.0 / -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
}
`;

const CITY_LIGHT_FRAGMENT_SHADER = `
varying float vNightFactor;
uniform vec3 uColor;

void main() {
  vec2 coord = gl_PointCoord - vec2(0.5);
  float dist = length(coord);
  if (dist > 0.5) discard;
  float edgeFade = smoothstep(0.5, 0.0, dist);
  gl_FragColor = vec4(uColor, vNightFactor * edgeFade * 0.9);
}
`;

const NIGHT_LIGHT_RADIUS_MULT = 1.0015;

/** Warm light points at major-city locations (PRD Story C), visible only on the globe's night side. */
function NightLights({ sun }: { sun: THREE.Vector3 }) {
  const positions = useMemo(() => {
    const arr = new Float32Array(CITIES.length * 3);
    CITIES.forEach((city, i) => {
      const v = latLonToVector3(city.lat, city.lon, GLOBE_RADIUS * NIGHT_LIGHT_RADIUS_MULT);
      arr[i * 3] = v.x;
      arr[i * 3 + 1] = v.y;
      arr[i * 3 + 2] = v.z;
    });
    return arr;
  }, []);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: CITY_LIGHT_VERTEX_SHADER,
        fragmentShader: CITY_LIGHT_FRAGMENT_SHADER,
        uniforms: {
          uColor: { value: new THREE.Color(OB_COLORS.amber) },
          uSunDirection: { value: sun },
        },
      }),
    [sun]
  );

  useEffect(() => () => material.dispose(), [material]);

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[positions, 3]}
          count={CITIES.length}
          itemSize={3}
        />
      </bufferGeometry>
      <primitive attach="material" object={material} />
    </points>
  );
}

/** Everything lit by the sun. Lives inside the rotating group, so day stays on geography. */
function SunLitEarth({
  reducedMotion,
  showGraticule,
  showTerminator,
}: {
  reducedMotion: boolean;
  showGraticule: boolean;
  showTerminator: boolean;
}) {
  const sun = useSunDirection();
  const lightRef = useRef<THREE.DirectionalLight>(null);

  useFrame(() => {
    lightRef.current?.position.copy(sun).multiplyScalar(5);
  });

  return (
    <>
      <directionalLight ref={lightRef} intensity={0.8} color={OB_COLORS.cyan} />
      <EarthSphere />
      <NightLights sun={sun} />
      {showGraticule && <Graticule />}
      {showTerminator && <Terminator sun={sun} radius={GLOBE_RADIUS * 1.004} />}
      <Atmosphere reducedMotion={reducedMotion} sun={sun} />
    </>
  );
}

/** Main Globe component - fills its container (100vw x 100vh from Dashboard) */
export function Globe() {
  const [isInteracting, setIsInteracting] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const dpr = useCanvasDpr();
  const showTerminator = useSettingsStore(selectModeActive('terminator'));
  const showCityLabels = useSettingsStore(selectModeActive('cityLabels'));
  const showGraticule = useSettingsStore(selectModeActive('graticule'));
  const showIssTrack = useSettingsStore(selectModeActive('issTrack'));
  const showAurora = useSettingsStore(selectModeActive('aurora'));
  const alerting = useAlertStore((state) => state.phase.name === 'alert');
  // An alert has a readout of its own.
  const showCallouts = useSettingsStore(selectModeActive('callouts')) && !alerting;
  const featuredLocation = useAppStore((state) => state.featuredEvent?.location);
  const calloutRef = useRef<CalloutHandle>(null);

  const handlePointerDown = useCallback(() => setIsInteracting(true), []);
  const handlePointerUp = useCallback(() => {
    setTimeout(() => setIsInteracting(false), 2000);
  }, []);

  return (
    <div
      className="w-full h-full cursor-grab active:cursor-grabbing"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <Canvas
        dpr={dpr}
        // GlobeFrameLoop decides when to draw.
        frameloop="never"
        camera={{ position: [0, 0.4, 2.6], fov: 45 }}
        style={{ background: 'transparent', width: '100%', height: '100%' }}
        gl={{ antialias: true, alpha: true }}
      >
        {/* Lighting */}
        <ambientLight intensity={0.5} />
        <hemisphereLight args={['#102030', '#000000', 0.3]} />
        {/* Dim viewer-side fill keeps the night side navy rather than flat grey */}
        <directionalLight position={[5, 5, 5]} intensity={0.35} color={OB_COLORS.cyan} />

        <Stars reducedMotion={prefersReducedMotion} />
        <RotatingGlobe isPaused={isInteracting} reducedMotion={prefersReducedMotion}>
          <SunLitEarth
            reducedMotion={prefersReducedMotion}
            showGraticule={showGraticule}
            showTerminator={showTerminator}
          />
          <HomeBeacon reducedMotion={prefersReducedMotion} />
          <FireMarkers radius={GLOBE_RADIUS} />
          <EventMarkers radius={GLOBE_RADIUS} reducedMotion={prefersReducedMotion} />
          {showIssTrack && <IssOrbitArcLayer reducedMotion={prefersReducedMotion} />}
          {showAurora && <AuroraZones reducedMotion={prefersReducedMotion} />}
          {showCityLabels && <CityLabels featuredEventLocation={featuredLocation} />}
          {showCallouts && <CalloutAnchor target={calloutRef} radius={GLOBE_RADIUS} />}
        </RotatingGlobe>
        <GlobeFrameLoop onDemand={prefersReducedMotion} />
        <OrbitControls
          makeDefault
          enableZoom={true}
          enablePan={false}
          minDistance={1.3}
          maxDistance={8}
          zoomSpeed={0.6}
        />
      </Canvas>
      {showCallouts && <Callout ref={calloutRef} />}
    </div>
  );
}
