import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { INITIAL_ALERT_STATE } from '../../alert/alertMachine';
import { useAlertStore } from '../../alert/useAlertStore';
import { useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { AlertSection } from './AlertSection';

describe('AlertSection', () => {
  beforeEach(() => {
    useAlertStore.setState(INITIAL_ALERT_STATE);
    useSettingsStore.setState({ alertsEnabled: true, alertThreshold: 7, alertHoldSeconds: 45 });
  });

  it('changes when alerts happen and how long they hold', () => {
    render(<AlertSection />);
    fireEvent.click(screen.getByRole('button', { name: /full-screen alerts/i }));
    fireEvent.change(screen.getByRole('slider'), { target: { value: '8.5' } });
    fireEvent.click(screen.getByRole('button', { name: '90 S' }));
    expect(useSettingsStore.getState()).toMatchObject({
      alertsEnabled: false,
      alertThreshold: 8.5,
      alertHoldSeconds: 90,
    });
  });

  it('closes the settings to show a drill', () => {
    useAppStore.setState({ settingsOpen: true });
    render(<AlertSection />);
    fireEvent.click(screen.getByRole('button', { name: /drill/i }));
    expect(useAppStore.getState().settingsOpen).toBe(false);
    expect(useAlertStore.getState().phase).toMatchObject({ name: 'alert', drill: true });
  });
});
