import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event } from '@shared/types';
import { INITIAL_ALERT_STATE } from '../../alert/alertMachine';
import { useAlertStore } from '../../alert/useAlertStore';
import { useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { AlertOverlay } from './AlertOverlay';

const quake = (over: Partial<Event> = {}): Event => ({
  id: 'q',
  timestamp: Date.now(),
  type: 'earthquake',
  source: 'test',
  location: { lat: 38.2, lon: 142.4 },
  severity: 8,
  title: 'M7.4 - offshore',
  data: { magnitude: 7.4, depth: 24 },
  ...over,
});
const overlay = () => screen.queryByTestId('alert-overlay');
const send = (event: Event) => act(() => useAlertStore.getState().receiveNew([event]));

describe('AlertOverlay', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T12:00:00Z'));
    useAlertStore.setState({ ...INITIAL_ALERT_STATE, primed: true, facingId: null });
    useAppStore.setState({ settingsOpen: false, skyMapOpen: false, sourceDirectoryOpen: false });
    useSettingsStore.setState({
      mutedEventTypes: [],
      alertsEnabled: true,
      alertThreshold: 7,
      alertHoldSeconds: 45,
    });
  });
  afterEach(() => vi.useRealTimers());

  it('states the event in words, with a countdown, then leaves', () => {
    render(<AlertOverlay />);
    expect(overlay()).toBeNull();
    send(quake());

    const alert = screen.getByRole('alert').textContent;
    expect(alert).toContain('CRITICAL // SEV 8');
    expect(alert).toContain('M7.4');
    expect(alert).toContain('12:00 UTC // NOW');
    expect(alert).not.toContain('DRILL');
    expect(screen.getByTestId('alert-countdown').textContent).toContain('00:45');

    act(() => vi.advanceTimersByTime(15_000));
    expect(screen.getByTestId('alert-countdown').textContent).toContain('00:30');
    act(() => vi.advanceTimersByTime(30_100));
    expect(overlay()).toBeNull();
  });

  it('ends early with Esc or the button, but Esc closes a dialog first', () => {
    render(<AlertOverlay />);
    send(quake());
    act(() => useAppStore.setState({ settingsOpen: true }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(overlay()).not.toBeNull();
    act(() => useAppStore.setState({ settingsOpen: false }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(overlay()).toBeNull();

    act(() => useAlertStore.getState().drill());
    fireEvent.click(screen.getByRole('button', { name: /dismiss/i }));
    expect(overlay()).toBeNull();
  });

  it('labels a drill as not real', () => {
    render(<AlertOverlay />);
    act(() => useAlertStore.getState().drill());
    expect(screen.getByRole('alert').textContent).toContain('NOT A REAL EVENT');
  });

  it('ends at once when the viewer mutes the type or turns alerts off', () => {
    render(<AlertOverlay />);
    send(quake());
    act(() => useSettingsStore.getState().muteEventType('earthquake'));
    expect(overlay()).toBeNull();
  });

  it('shows a waiting alert when the dialog closes', () => {
    render(<AlertOverlay />);
    act(() => useAppStore.setState({ skyMapOpen: true }));
    send(quake());
    expect(overlay()).toBeNull();
    act(() => useAppStore.setState({ skyMapOpen: false }));
    expect(overlay()).not.toBeNull();
  });

  it('marks the event only once the globe has turned to it', () => {
    render(<AlertOverlay />);
    send(quake());
    const reticle = () => overlay()!.querySelector('.ob-alert-reticle');
    expect(reticle()).toBeNull();
    act(() => useAlertStore.setState({ facingId: 'q' }));
    expect(reticle()).not.toBeNull();
  });

  it('points at nothing when the event has no place on the globe', () => {
    render(<AlertOverlay />);
    send(quake({ type: 'asteroid', location: null, data: {} }));
    expect(overlay()!.dataset.located).toBe('false');
    expect(overlay()!.querySelector('.ob-alert-reticle')).toBeNull();
  });
});
