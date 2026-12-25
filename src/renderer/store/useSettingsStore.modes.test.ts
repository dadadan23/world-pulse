import { beforeEach, describe, expect, it } from 'vitest';
import { sanitizeModeOverrides, selectModeActive, useSettingsStore } from './useSettingsStore';

const isOn = () => selectModeActive('graticule')(useSettingsStore.getState());

describe('useSettingsStore modes', () => {
  beforeEach(() => {
    localStorage.clear();
    useSettingsStore.setState({ modeOverrides: {} });
  });

  it('applies the registry default on first run', () => {
    expect(isOn()).toBe(true);
  });

  it('keeps the terminator off by default', () => {
    expect(selectModeActive('terminator')(useSettingsStore.getState())).toBe(false);
  });

  it('toggles and persists a mode', () => {
    useSettingsStore.getState().toggleMode('graticule');
    expect(isOn()).toBe(false);
    expect(localStorage.getItem('world-pulse-settings')).toContain('"graticule":false');
  });

  it('restores persisted choices and drops unknown ids', async () => {
    localStorage.setItem(
      'world-pulse-settings',
      JSON.stringify({ state: { modeOverrides: { terminator: false, gone: true } }, version: 0 })
    );
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().modeOverrides).toEqual({ terminator: false });
  });

  it.each([null, 'junk', 7, ['terminator']])('falls back to defaults for %j', (value) => {
    expect(sanitizeModeOverrides(value)).toEqual({});
  });
});
