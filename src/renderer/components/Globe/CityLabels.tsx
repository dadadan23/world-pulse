import { useEffect, useMemo, useRef, type Ref } from 'react';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { CITIES, type CityData } from './cityData';
import { latLonToVector3 } from './projection';
import { createTextTexture } from './textTexture';

const GLOBE_RADIUS = 1;

type LatLon = { lat: number; lon: number };

/**
 * Tier-based visibility.
 * - Tier 1: always visible (10 major capitals)
 * - Tier 2: visible when zoomed (camera distance < 3.5)
 * - Tier 3: visible within ~20 degrees of the featured event
 */
export function isCityVisible(
  city: CityData,
  cameraDistance: number,
  featured?: LatLon | null
): boolean {
  if (city.tier === 1) return true;
  if (city.tier === 2) return cameraDistance < 3.5;
  if (!featured) return false;
  return Math.hypot(city.lat - featured.lat, city.lon - featured.lon) < 20;
}

function CityLabel({ city }: { city: CityData }) {
  // Position above globe surface (like EventMarkers)
  const position = useMemo(
    () => latLonToVector3(city.lat, city.lon, GLOBE_RADIUS * 1.04),
    [city.lat, city.lon]
  );

  // Create text texture (memoized per city)
  const texture = useMemo(() => createTextTexture(city.name), [city.name]);
  // Toggling the Cities mode unmounts labels, so free the GPU texture.
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    // Hidden until the frame loop says otherwise: a hidden sprite costs no draw call.
    <sprite position={position} scale={[0.15, 0.06, 1]} visible={false} userData={{ city }}>
      <spriteMaterial
        map={texture}
        transparent
        opacity={0.7}
        depthTest={false} // Prevent labels from being hidden behind globe
        sizeAttenuation={true}
      />
    </sprite>
  );
}

/** Applies tier visibility to the label sprites, without going through React. */
export function updateCityVisibility(
  labels: readonly THREE.Object3D[],
  cameraDistance: number,
  featured?: LatLon | null
): void {
  for (const label of labels) {
    label.visible = isCityVisible(label.userData.city as CityData, cameraDistance, featured);
  }
}

/** One sprite per city, all hidden until `updateCityVisibility` runs. */
export function CityLabelSprites({ groupRef }: { groupRef?: Ref<THREE.Group> }) {
  return (
    <group ref={groupRef}>
      {CITIES.map((city) => (
        <CityLabel key={city.name} city={city} />
      ))}
    </group>
  );
}

/** City labels on the globe, following the camera distance and the featured event. */
export function CityLabels({ featuredEventLocation }: { featuredEventLocation?: LatLon | null }) {
  const group = useRef<THREE.Group>(null);

  useFrame(({ camera }) => {
    if (!group.current) return;
    updateCityVisibility(group.current.children, camera.position.length(), featuredEventLocation);
  });

  return <CityLabelSprites groupRef={group} />;
}
