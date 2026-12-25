import { describe, expect, it } from 'vitest';
import { detectDisplayTier, parseTierOverride, type DeviceCapabilities } from './displayTier';

const base: DeviceCapabilities = {
  renderer: null,
  cores: 8,
  memoryGb: 8,
  screenWidth: 1920,
  screenHeight: 1080,
  maxTextureSize: 16384,
};

describe('detectDisplayTier', () => {
  it.each([
    ['Raspberry Pi 5', { renderer: 'V3D 7.1.7', cores: 4 }, 'floor'],
    ['software renderer', { renderer: 'ANGLE (Google, SwiftShader driver)' }, 'floor'],
    ['small texture limit', { renderer: 'Apple M1', maxTextureSize: 2048 }, 'floor'],
    ['Apple M1', { renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1)' }, 'recommended'],
    ['Iris Xe', { renderer: 'Intel(R) Iris(R) Xe Graphics' }, 'recommended'],
    ['masked Safari, 4 cores', { renderer: 'Apple GPU', memoryGb: undefined, cores: 4 }, 'floor'],
    ['masked Safari, 8 cores', { renderer: 'Apple GPU', memoryGb: undefined }, 'recommended'],
    ['M1 Pro at 1080p', { renderer: 'Apple M1 Pro' }, 'recommended'],
    ['M1 Pro at 4K', { renderer: 'Apple M1 Pro', screenWidth: 3840 }, 'showpiece'],
    ['portrait 4K RTX', { renderer: 'NVIDIA GeForce RTX 3060', screenHeight: 3840 }, 'showpiece'],
    ['masked, 8 cores', {}, 'recommended'],
    ['masked, 4 cores', { cores: 4 }, 'floor'],
    ['unknown, 4 GB', { renderer: 'Mystery GPU', memoryGb: 4 }, 'floor'],
  ] as const)('%s -> %#', (_name, device, tier) => {
    expect(detectDisplayTier({ ...base, ...device })).toBe(tier);
  });
});

describe('parseTierOverride', () => {
  it('accepts only known tiers', () => {
    expect(parseTierOverride('?tier=showpiece')).toBe('showpiece');
    expect(parseTierOverride('?tier=ultra')).toBeNull();
    expect(parseTierOverride('')).toBeNull();
  });
});
