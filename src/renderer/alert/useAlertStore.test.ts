import { beforeEach, describe, expect, it } from 'vitest';
import type { Event } from '@shared/types';
import { useAppStore } from '../store/useAppStore';
import { sanitizeAlertSettings, useSettingsStore } from '../store/useSettingsStore';
import { INITIAL_ALERT_STATE } from './alertMachine';
import { selectAlertEvent, useAlertStore } from './useAlertStore';

const quake = (id: string, severity = 8): Event => ({
  id,
  timestamp: Date.now(),
  type: 'earthquake',
  source: 'test',
  location: { lat: 0, lon: 0 },
  severity,
  title: id,
  data: {},
});
const alertId = () => selectAlertEvent(useAlertStore.getState())?.id;

describe('useAlertStore', () => {
  beforeEach(() => {
    useAlertStore.setState({ ...INITIAL_ALERT_STATE, primed: false });
    useAppStore.setState({ settingsOpen: false, skyMapOpen: false, sourceDirectoryOpen: false });
    useSettingsStore.setState({
      mutedEventTypes: [],
      alertsEnabled: true,
      alertThreshold: 7,
      alertHoldSeconds: 45,
    });
  });

  it('does not alert on the first list, but does on what happened during a dropout', () => {
    const { receiveInitial } = useAlertStore.getState();
    receiveInitial([quake('old')]);
    expect(alertId()).toBeUndefined();
    receiveInitial([quake('old'), quake('missed')]);
    expect(alertId()).toBe('missed');
  });

  it('follows the threshold and mute settings', () => {
    useSettingsStore.setState({ alertThreshold: 9 });
    useAlertStore.getState().receiveNew([quake('a', 8)]);
    expect(alertId()).toBeUndefined();

    useAlertStore.getState().receiveNew([quake('b', 9.5)]);
    expect(alertId()).toBe('b');
    useSettingsStore.setState({ mutedEventTypes: ['earthquake'] });
    useAlertStore.getState().tick();
    expect(alertId()).toBeUndefined();
  });

  it('keeps a drill out of the event list', () => {
    const before = useAppStore.getState().events;
    useAlertStore.getState().drill();
    expect(alertId()).toBe('alert-drill');
    expect(useAppStore.getState().events).toBe(before);
  });
});

describe('sanitizeAlertSettings', () => {
  const defaults = { alertsEnabled: true, alertThreshold: 7, alertHoldSeconds: 45 };

  it.each([
    [{}, defaults],
    [{ alertsEnabled: 'no', alertThreshold: NaN, alertHoldSeconds: 0 }, defaults],
    [{ alertThreshold: 1, alertHoldSeconds: 1e9 }, defaults],
    [
      { alertsEnabled: false, alertThreshold: 9, alertHoldSeconds: 90 },
      { alertsEnabled: false, alertThreshold: 9, alertHoldSeconds: 90 },
    ],
  ])('reads %o', (stored, expected) => {
    expect(sanitizeAlertSettings(stored)).toEqual(expected);
  });
});
