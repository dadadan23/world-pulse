import { afterEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  canvasDpr,
  effectiveLevel,
  profileCeiling,
  sanitizeQualityProfile,
} from './qualityProfile';

const hd = { width: 1920, height: 1080, devicePixelRatio: 2 };

describe('quality profile', () => {
  it('falls back to auto for unknown values', () => {
    expect(sanitizeQualityProfile('lite')).toBe('lite');
    expect(sanitizeQualityProfile('ultra')).toBe('auto');
    expect(sanitizeQualityProfile(undefined)).toBe('auto');
  });

  it.each([
    ['full', 'floor', 'L0'],
    ['lite', 'showpiece', 'L4'],
    ['auto', 'floor', 'L4'],
    ['auto', 'recommended', 'L0'],
    ['auto', 'showpiece', 'L0'],
  ] as const)('%s on %s has ceiling %s', (profile, tier, level) => {
    expect(profileCeiling(profile, tier)).toBe(level);
  });

  it('takes the more degraded of ceiling and governor', () => {
    expect(effectiveLevel('L4', 'L0')).toBe('L4');
    expect(effectiveLevel('L0', 'L5')).toBe('L5');
    expect(effectiveLevel('L4', 'L6')).toBe('L6');
  });

  it('caps the pixel ratio by tier and level', () => {
    expect(canvasDpr('floor', 'L0', hd)).toBe(1);
    expect(canvasDpr('recommended', 'L0', hd)).toBe(1.5);
    expect(canvasDpr('recommended', 'L4', hd)).toBe(1);
    expect(canvasDpr('showpiece', 'L0', hd)).toBe(2);
    expect(canvasDpr('showpiece', 'L0', { ...hd, width: 3840, height: 2160 })).toBe(1);
    expect(canvasDpr('recommended', 'L0', { ...hd, devicePixelRatio: 1 })).toBe(1);
  });
});

describe('quality profile persistence', () => {
  const stored = (state: object) =>
    localStorage.setItem('world-pulse-settings', JSON.stringify({ state, version: 0 }));

  afterEach(() => {
    localStorage.clear();
    useSettingsStore.setState({ qualityProfile: 'auto', governorLevel: 'L0' });
  });

  it('persists the profile but not the governor level', () => {
    useSettingsStore.setState({ governorLevel: 'L5' });
    useSettingsStore.getState().setQualityProfile('lite');
    const saved = JSON.parse(localStorage.getItem('world-pulse-settings')!).state;
    expect(saved.qualityProfile).toBe('lite');
    expect(saved).not.toHaveProperty('governorLevel');
  });

  it('migrates corrupt or missing values to auto', async () => {
    stored({ qualityProfile: 'ultra', governorLevel: 'L6' });
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().qualityProfile).toBe('auto');
    expect(useSettingsStore.getState().governorLevel).toBe('L0');
  });
});
