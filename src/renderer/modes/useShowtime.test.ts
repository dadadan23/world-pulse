import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_ALERT_STATE } from '../alert/alertMachine';
import { useAlertStore } from '../alert/useAlertStore';
import { useAppStore } from '../store/useAppStore';
import { selectModeActive, useSettingsStore } from '../store/useSettingsStore';
import { startShowtime } from './modeActions';
import { useShowtime } from './useShowtime';

const scene = () => useSettingsStore.getState().showtime?.scene;
/** One second at a time, because each scene change sets the next timer after a render. */
const wait = (seconds: number) => {
  for (let i = 0; i < seconds; i++) act(() => vi.advanceTimersByTime(1000));
};
const move = (screenX: number) =>
  act(() => {
    window.dispatchEvent(new MouseEvent('pointermove', { screenX, screenY: 1 }));
  });
const alert = () => act(() => useAlertStore.getState().drill());

describe('useShowtime', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    useAlertStore.setState({ ...INITIAL_ALERT_STATE });
    useAppStore.setState({ settingsOpen: false, skyMapOpen: false, sourceDirectoryOpen: false });
    useSettingsStore.setState({
      ...useSettingsStore.getInitialState(),
      modeOverrides: { graticule: false },
    });
    renderHook(() => useShowtime());
  });
  afterEach(() => vi.useRealTimers());

  it('starts after 30 quiet seconds and changes scene every 8', () => {
    wait(29);
    expect(scene()).toBeUndefined();
    wait(1);
    expect(scene()).toBe('ambient');
    wait(8);
    expect(scene()).toBe('analyst');
    wait(24);
    expect(scene()).toBe('ambient');
  });

  it.each([
    ['key', () => fireEvent.keyDown(document.body, { key: 'ArrowLeft' })],
    ['pointer', () => fireEvent.pointerDown(document.body)],
    ['touch', () => fireEvent.touchStart(document.body)],
    ['wheel', () => fireEvent.wheel(document.body)],
  ])('stops at once on %s input, restores the modes and waits again', (_name, input) => {
    wait(38);
    expect(selectModeActive('graticule')(useSettingsStore.getState())).toBe(true);
    input();
    expect(scene()).toBeUndefined();
    expect(selectModeActive('graticule')(useSettingsStore.getState())).toBe(false);
    expect(useSettingsStore.getState().modeOverrides).toEqual({ graticule: false });
    wait(29);
    expect(scene()).toBeUndefined();
    wait(1);
    expect(scene()).toBe('ambient');
  });

  it('stops when the pointer moves, but not when the page moves under it', () => {
    wait(30);
    move(5);
    move(5);
    expect(scene()).toBe('ambient');
    move(6);
    expect(scene()).toBeUndefined();
  });

  it('forgives the hand leaving the mouse after a start by hand', () => {
    act(() => startShowtime({ auto: false }));
    move(1);
    move(2);
    expect(scene()).toBe('ambient');
    wait(1);
    move(3);
    expect(scene()).toBeUndefined();
  });

  it('restarts the quiet spell on every input', () => {
    wait(20);
    fireEvent.keyDown(document.body, { key: 'a' });
    wait(20);
    expect(scene()).toBeUndefined();
  });

  it('pauses during an alert and carries on afterwards', () => {
    wait(30);
    alert();
    wait(20);
    expect(scene()).toBe('ambient');
    act(() => useAlertStore.getState().dismiss());
    wait(8);
    expect(scene()).toBe('analyst');
  });

  it('does not start during an alert, a dialog or a preview', () => {
    alert();
    wait(60);
    expect(scene()).toBeUndefined();
    act(() => useAlertStore.getState().dismiss());
    for (const dialog of ['settingsOpen', 'skyMapOpen', 'sourceDirectoryOpen']) {
      act(() => useAppStore.setState({ [dialog]: true }));
      wait(60);
      expect(scene()).toBeUndefined();
      act(() => useAppStore.setState({ [dialog]: false }));
    }
    act(() => useSettingsStore.setState({ peekedModes: ['terminator'] }));
    wait(60);
    expect(scene()).toBeUndefined();
  });

  it('never starts by itself when turned off, but still runs by hand', () => {
    act(() => useSettingsStore.getState().setDeckSettings({ showtimeAuto: false }));
    wait(600);
    expect(scene()).toBeUndefined();
    act(() => startShowtime({ auto: false }));
    wait(8);
    expect(scene()).toBe('analyst');
  });

  it('follows the chosen times', () => {
    act(() =>
      useSettingsStore
        .getState()
        .setDeckSettings({ showtimeIdleSeconds: 60, showtimeCycleSeconds: 15 })
    );
    wait(59);
    expect(scene()).toBeUndefined();
    wait(1);
    wait(14);
    expect(scene()).toBe('ambient');
    wait(1);
    expect(scene()).toBe('analyst');
  });

  it('is never saved', () => {
    wait(30);
    const saved = JSON.parse(localStorage.getItem('world-pulse-settings')!).state;
    expect(saved).not.toHaveProperty('showtime');
    expect(saved).not.toHaveProperty('peekedModes');
    expect(saved.modeOverrides).toEqual({ graticule: false });
  });
});
