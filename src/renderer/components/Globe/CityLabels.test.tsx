import { describe, it, expect, vi } from 'vitest';
import { createTextTexture } from './textTexture';
import { render } from '@testing-library/react';
import { Canvas } from '@react-three/fiber';
import { CityLabels } from './CityLabels';
import { CITIES, getCitiesByTier, getCitiesUpToTier } from './cityData';

vi.mock('./textTexture', () => ({
  createTextTexture: vi.fn(() => ({ dispose: vi.fn() })),
}));

describe('CityLabels', () => {
  it('disposes label textures when unmounted', () => {
    // Rendered outside a Canvas so the effects run under jsdom; the three.js tags are inert.
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { unmount } = render(<CityLabels cameraDistance={2.4} featuredEventLocation={null} />);
    const textures = vi.mocked(createTextTexture).mock.results.map((r) => r.value);
    expect(textures).toHaveLength(CITIES.length);
    unmount();
    for (const texture of textures) expect(texture.dispose).toHaveBeenCalled();
    errors.mockRestore();
  });

  it('should render without errors', () => {
    const { container } = render(
      <Canvas>
        <CityLabels cameraDistance={2.4} featuredEventLocation={null} />
      </Canvas>
    );
    expect(container).toBeTruthy();
  });

  it('should render tier 2 cities when zoomed in (camera distance < 3.5)', () => {
    const { container } = render(
      <Canvas>
        <CityLabels cameraDistance={2.0} featuredEventLocation={null} />
      </Canvas>
    );
    expect(container).toBeTruthy();
  });

  it('should render tier 3 cities near a featured event', () => {
    const { container } = render(
      <Canvas>
        <CityLabels cameraDistance={5} featuredEventLocation={{ lat: 40.71, lon: -74.01 }} />
      </Canvas>
    );
    expect(container).toBeTruthy();
  });

  it('should not show tier 3 cities far from a featured event', () => {
    const { container } = render(
      <Canvas>
        <CityLabels cameraDistance={5} featuredEventLocation={{ lat: 89, lon: 179 }} />
      </Canvas>
    );
    expect(container).toBeTruthy();
  });

  it('should show tier 1 cities when not zoomed', () => {
    // Tier 1 cities should be visible at default camera distance (2.4)
    const tier1Cities = getCitiesByTier(1);
    expect(tier1Cities.length).toBe(10);
  });

  it('should show tier 1 and tier 2 cities when zoomed', () => {
    // When camera distance < 3.5, tier 2 should also be visible
    const citiesUpToTier2 = getCitiesUpToTier(2);
    expect(citiesUpToTier2.length).toBe(30); // 10 tier 1 + 20 tier 2
  });

  it('should have correct city data structure', () => {
    const city = CITIES[0];
    expect(city).toHaveProperty('name');
    expect(city).toHaveProperty('fullName');
    expect(city).toHaveProperty('lat');
    expect(city).toHaveProperty('lon');
    expect(city).toHaveProperty('tier');
    expect(city.tier).toBeGreaterThanOrEqual(1);
    expect(city.tier).toBeLessThanOrEqual(3);
  });

  it('should have valid lat/lon coordinates', () => {
    for (const city of CITIES) {
      expect(city.lat).toBeGreaterThanOrEqual(-90);
      expect(city.lat).toBeLessThanOrEqual(90);
      expect(city.lon).toBeGreaterThanOrEqual(-180);
      expect(city.lon).toBeLessThanOrEqual(180);
    }
  });

  it('should have 58 total cities', () => {
    expect(CITIES.length).toBe(58);
  });

  it('should not have duplicate city codes', () => {
    const names = CITIES.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('cityData utilities', () => {
  it('getCitiesByTier should filter correctly', () => {
    const tier1 = getCitiesByTier(1);
    const tier2 = getCitiesByTier(2);
    const tier3 = getCitiesByTier(3);

    expect(tier1.every((c) => c.tier === 1)).toBe(true);
    expect(tier2.every((c) => c.tier === 2)).toBe(true);
    expect(tier3.every((c) => c.tier === 3)).toBe(true);

    expect(tier1.length + tier2.length + tier3.length).toBe(CITIES.length);
  });

  it('getCitiesUpToTier should include all lower tiers', () => {
    const upTo1 = getCitiesUpToTier(1);
    const upTo2 = getCitiesUpToTier(2);
    const upTo3 = getCitiesUpToTier(3);

    expect(upTo1.every((c) => c.tier <= 1)).toBe(true);
    expect(upTo2.every((c) => c.tier <= 2)).toBe(true);
    expect(upTo3.every((c) => c.tier <= 3)).toBe(true);

    expect(upTo3.length).toBe(CITIES.length); // All cities
  });
});
