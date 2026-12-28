import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubAudio } from '../../test/mockAudio';

/** Fresh modules, because the app has one AudioContext for its whole life. */
async function load() {
  vi.resetModules();
  const { useSettingsStore } = await import('../store/useSettingsStore');
  const { armAudioOnFirstInteraction } = await import('../utils/audio');
  const { playChime } = await import('../utils/chime');
  const { toggleMode } = await import('./modeActions');
  armAudioOnFirstInteraction();
  useSettingsStore.setState({ modeSoundEnabled: true });
  return { useSettingsStore, playChime, toggleMode };
}
const press = () => window.dispatchEvent(new Event('pointerdown'));

describe('mode sound', () => {
  let audio: ReturnType<typeof stubAudio>;
  beforeEach(() => {
    localStorage.clear();
    audio = stubAudio();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is off by default', async () => {
    const { useSettingsStore, toggleMode } = await load();
    expect(useSettingsStore.getInitialState().modeSoundEnabled).toBe(false);
    useSettingsStore.setState({ modeSoundEnabled: false });
    press();
    toggleMode('graticule');
    expect(audio.started).toEqual([]);
  });

  it('starts higher when a mode turns on than when it turns off', async () => {
    const { toggleMode, useSettingsStore } = await load();
    useSettingsStore.setState({ modeOverrides: { graticule: false } });
    press();
    toggleMode('graticule');
    toggleMode('graticule');
    const [on, off] = audio.started;
    expect(on).toBeGreaterThan(off);
  });

  it('keeps one sound and no leftover nodes through rapid toggling', async () => {
    const { toggleMode } = await load();
    press();
    for (let i = 0; i < 50; i++) toggleMode('graticule');
    expect(audio.started).toHaveLength(50);
    expect(audio.sounding.size).toBe(1);
    expect(audio.connected).toBe(2); // the last oscillator and its gain
  });

  it('shares one AudioContext with the chime, and only after the first press', async () => {
    const { toggleMode, playChime } = await load();
    toggleMode('graticule');
    playChime();
    expect(audio.contexts).toBe(0);
    press();
    press();
    toggleMode('graticule');
    playChime();
    expect(audio.contexts).toBe(1);
    expect(audio.started).toHaveLength(2);
  });

  it('wakes a context that the browser created asleep', async () => {
    const { toggleMode } = await load();
    audio.state = 'suspended';
    press();
    toggleMode('graticule');
    expect(audio.resumed).toBe(1);
  });

  it('is silent with reduced motion', async () => {
    const { toggleMode } = await load();
    press();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    toggleMode('graticule');
    expect(audio.started).toEqual([]);
  });
});
