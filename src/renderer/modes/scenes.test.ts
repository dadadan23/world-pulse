import { beforeEach, describe, expect, it } from 'vitest';
import type { CollectorHealth } from '@shared/types';
import { useAppStore } from '../store/useAppStore';
import { selectModeChosen, useSettingsStore } from '../store/useSettingsStore';
import { applyScene, isModeAvailable } from './modeActions';
import { MODES, RESERVED_HOTKEYS, type ModeId } from './registry';
import { getScene, matchesScene, resolveScene, SCENES } from './scenes';
import { useModeFeedback } from './useModeFeedback';

const always = () => true;
const aurora = (status: CollectorHealth['status']): CollectorHealth => ({
  name: 'Aurora/Space Weather',
  status,
  lastFetchAt: null,
  errorCount: 0,
  isEnabled: status !== 'disabled',
  qualityTier: 'primary',
  intervalMs: 1000,
  expectedLatencyMs: 0,
  isStale: false,
});
const chosen = () =>
  MODES.map(({ id }) => id).filter((id) => selectModeChosen(id)(useSettingsStore.getState()));

describe('scene definitions', () => {
  it('have unique ids, contents and reserved hotkeys that no mode uses', () => {
    expect(new Set(SCENES.map(({ id }) => id)).size).toBe(SCENES.length);
    expect(new Set(SCENES.map(({ modes }) => [...modes].sort().join())).size).toBe(SCENES.length);
    expect(new Set(SCENES.map(({ hotkey }) => hotkey)).size).toBe(SCENES.length);
    const modeKeys = MODES.map(({ hotkey }): string => hotkey);
    for (const { hotkey } of SCENES) {
      expect(RESERVED_HOTKEYS).toContain(hotkey);
      expect(modeKeys).not.toContain(hotkey);
    }
  });

  it('skip and report modes that are unknown or unavailable', () => {
    expect(
      resolveScene({ modes: ['graticule', 'aurora', 'fires'] }, (id) => id !== 'aurora')
    ).toEqual({ modes: ['graticule'], skipped: ['Aurora', 'fires'] });
  });

  it('match only the exact mode set', () => {
    const cinema = getScene('cinema');
    const on =
      (...ids: ModeId[]) =>
      (id: ModeId) =>
        ids.includes(id);
    expect(matchesScene(cinema, on('terminator', 'aurora'), always)).toBe(true);
    expect(matchesScene(cinema, on('terminator'), always)).toBe(false);
    expect(matchesScene(cinema, on('terminator', 'aurora', 'graticule'), always)).toBe(false);
    expect(matchesScene(cinema, on('terminator'), (id) => id !== 'aurora')).toBe(true);
  });
});

describe('mode availability', () => {
  it('needs a source that is on and has its key', () => {
    expect(isModeAvailable('aurora', undefined)).toBe(true);
    expect(isModeAvailable('aurora', [aurora('healthy')])).toBe(true);
    expect(isModeAvailable('aurora', [aurora('degraded')])).toBe(true);
    expect(isModeAvailable('aurora', [aurora('disabled')])).toBe(false);
    expect(isModeAvailable('aurora', [aurora('unconfigured')])).toBe(false);
    expect(isModeAvailable('graticule', [aurora('disabled')])).toBe(true);
  });
});

describe('applying a scene', () => {
  beforeEach(() => {
    useSettingsStore.setState({ modeOverrides: {}, peekedModes: [], showtime: null });
    useAppStore.setState({ serverStatus: null });
  });

  it('replaces the whole mode set and names the scene', () => {
    applyScene('cinema');
    expect(chosen()).toEqual(['terminator', 'aurora']);
    expect(useModeFeedback.getState().feedback?.text).toBe('SCENE // Cinema');
  });

  it('says what it had to leave out', () => {
    useAppStore.setState({ serverStatus: { ready: true, collectors: [aurora('disabled')] } });
    applyScene('cinema');
    expect(chosen()).toEqual(['terminator']);
    expect(useModeFeedback.getState().feedback?.text).toBe('SCENE // Cinema // NO DATA: Aurora');
  });
});
