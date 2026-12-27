import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CollectorHealthStatus } from '@shared/types';
import { PEEK_HOLD_MS } from '../../modes/pressMachine';
import { MODES } from '../../modes/registry';
import { SCENES } from '../../modes/scenes';
import { FEEDBACK_MS, useModeFeedback } from '../../modes/useModeFeedback';
import { useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { ModeDeck } from './ModeDeck';

const chip = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });
const deck = () => screen.getByRole('toolbar');
const pressed = (name: string) => chip(name).getAttribute('aria-pressed');
const tapKey = (key: string) => {
  fireEvent.keyDown(document.body, { key });
  fireEvent.keyUp(document.body, { key });
};
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

describe('ModeDeck', () => {
  beforeEach(() => {
    useModeFeedback.getState().clear();
    useSettingsStore.setState(useSettingsStore.getInitialState());
    useAppStore.setState({
      settingsOpen: false,
      skyMapOpen: false,
      sourceDirectoryOpen: false,
      serverStatus: null,
    });
  });
  afterEach(() => vi.useRealTimers());

  it('renders one chip per registered mode with its state, then the scenes', () => {
    render(<ModeDeck />);
    expect(screen.getAllByRole('button')).toHaveLength(MODES.length + SCENES.length + 1);
    expect(pressed('Terminator')).toBe('false');
    expect(chip('Terminator')).toHaveTextContent('OFF');
    expect(chip('Grid')).toHaveTextContent('ON');
  });

  it('toggles on click', async () => {
    render(<ModeDeck />);
    await userEvent.click(chip('Grid'));
    expect(pressed('Grid')).toBe('false');
    expect(chip('Grid')).toHaveTextContent('OFF');
  });

  it('toggles on a click from assistive tech, which has no pointer behind it', () => {
    render(<ModeDeck />);
    fireEvent.click(chip('Grid'));
    expect(pressed('Grid')).toBe('false');
  });

  it('toggles by hotkey', () => {
    render(<ModeDeck />);
    tapKey('2');
    expect(pressed('Cities')).toBe('false');
  });

  it('ignores hotkeys with modifiers, in inputs and behind a modal', () => {
    render(
      <>
        <input aria-label="field" />
        <ModeDeck />
      </>
    );
    fireEvent.keyDown(window, { key: '1', metaKey: true });
    fireEvent.keyUp(window, { key: '1' });
    fireEvent.keyDown(screen.getByLabelText('field'), { key: '1' });
    fireEvent.keyUp(screen.getByLabelText('field'), { key: '1' });
    act(() => useAppStore.setState({ settingsOpen: true }));
    for (const key of ['1', 'e', ' ']) tapKey(key);
    expect(pressed('Terminator')).toBe('false');
    expect(pressed('Showtime')).toBe('false');
  });

  it('moves focus with arrow keys and keeps a single tab stop', async () => {
    render(<ModeDeck />);
    await userEvent.keyboard('{ArrowRight}');
    expect(chip('Terminator')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(chip('Cities')).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(chip('Showtime')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(chip('Terminator')).toHaveFocus();
    expect(screen.getAllByRole('button').filter((b) => b.tabIndex === 0)).toHaveLength(1);
  });

  it.each(['{Enter}', ' '])('toggles the focused chip once with key "%s"', async (key) => {
    render(<ModeDeck />);
    await userEvent.keyboard('{ArrowRight}');
    await userEvent.keyboard(key);
    expect(pressed('Terminator')).toBe('true');
    expect(pressed('Showtime')).toBe('false');
  });

  describe('preview', () => {
    beforeEach(() => vi.useFakeTimers());

    function holdKey() {
      render(<ModeDeck />);
      fireEvent.keyDown(document.body, { key: '1' });
      wait(PEEK_HOLD_MS);
      expect(chip('Terminator')).toHaveAttribute('data-peeking');
    }
    function expectReverted() {
      expect(chip('Terminator')).not.toHaveAttribute('data-peeking');
      expect(pressed('Terminator')).toBe('false');
      expect(useSettingsStore.getState().modeOverrides).toEqual({});
    }

    it('shows and announces a held mode, then reverts', () => {
      holdKey();
      expect(chip('Terminator')).toHaveTextContent('PEEK');
      expect(chip('Terminator')).toHaveAccessibleName('Terminator, previewing');
      expect(screen.getByRole('status')).toHaveTextContent('Previewing Terminator');
      fireEvent.keyUp(document.body, { key: '1' });
      expectReverted();
      expect(screen.queryByTestId('mode-toast')).toBeNull();
    });

    it.each([
      ['window blur', () => fireEvent.blur(window)],
      ['visibility change', () => fireEvent(document, new Event('visibilitychange'))],
      ['Escape', () => fireEvent.keyDown(document.body, { key: 'Escape' })],
      ['a modifier', () => fireEvent.keyDown(document.body, { key: 'Meta', metaKey: true })],
      ['a dialog', () => act(() => useAppStore.setState({ settingsOpen: true }))],
    ])('ends on %s, and the late release does not toggle', (_name, end) => {
      holdKey();
      end();
      expectReverted();
      fireEvent.keyUp(document.body, { key: '1' });
      expectReverted();
    });

    it.each([
      ['pointerup', fireEvent.pointerUp],
      ['pointercancel', fireEvent.pointerCancel],
      ['leaving the chip', fireEvent.pointerLeave],
    ])('of a held chip ends on %s', (_name, end) => {
      render(<ModeDeck />);
      fireEvent.pointerDown(chip('Terminator'), { button: 0, pointerId: 1 });
      wait(PEEK_HOLD_MS);
      expect(chip('Terminator')).toHaveAttribute('data-peeking');
      end(chip('Terminator'), { pointerId: 1 });
      expectReverted();
    });

    it('ends when the deck goes away', () => {
      render(<ModeDeck />).unmount();
      const { unmount } = render(<ModeDeck />);
      fireEvent.keyDown(document.body, { key: '1' });
      wait(PEEK_HOLD_MS);
      unmount();
      expect(useSettingsStore.getState().peekedModes).toEqual([]);
    });
  });

  describe('feedback', () => {
    beforeEach(() => vi.useFakeTimers());

    it('names the mode, reacts more to on than to off, and clears', () => {
      render(<ModeDeck />);
      tapKey('1');
      expect(screen.getByTestId('mode-toast')).toHaveTextContent('ENGAGED // Terminator');
      expect(screen.getByRole('status')).toHaveTextContent('Terminator on');
      expect(chip('Terminator')).toHaveAttribute('data-engaging');
      tapKey('1');
      expect(screen.getByTestId('mode-toast')).toHaveTextContent('STANDBY // Terminator');
      expect(chip('Terminator')).not.toHaveAttribute('data-engaging');
      wait(FEEDBACK_MS);
      expect(screen.queryByTestId('mode-toast')).toBeNull();
    });

    it('settles after ten toggles in a second, with one message', () => {
      render(<ModeDeck />);
      for (let i = 0; i < 10; i++) {
        tapKey('1');
        wait(100);
      }
      expect(pressed('Terminator')).toBe('false');
      expect(screen.getAllByTestId('mode-toast')).toHaveLength(1);
      expect(document.querySelectorAll('[data-engaging]')).toHaveLength(0);
      wait(FEEDBACK_MS);
      expect(screen.queryByTestId('mode-toast')).toBeNull();
    });

    it('does not take focus', () => {
      render(<ModeDeck />);
      tapKey('1');
      expect(document.body).toHaveFocus();
    });
  });

  describe('a mode whose source is off', () => {
    const report = (name: string, status: CollectorHealthStatus) =>
      act(() =>
        useAppStore.setState({
          serverStatus: {
            ready: true,
            collectors: [
              {
                name,
                status,
                lastFetchAt: null,
                errorCount: 0,
                isEnabled: status === 'healthy',
                qualityTier: 'supplementary',
                intervalMs: 0,
                expectedLatencyMs: 0,
                isStale: false,
              },
            ],
          },
        })
      );

    it('stays off and names the missing key', () => {
      render(<ModeDeck />);
      report('NASA Wildfires', 'unconfigured');
      expect(chip('Fires')).toHaveAttribute('aria-disabled', 'true');
      expect(chip('Fires')).toHaveTextContent('NO KEY');
      expect(chip('Fires')).toHaveAccessibleName('Fires, needs FIRMS_MAP_KEY on the server');
      tapKey('9');
      expect(pressed('Fires')).toBe('false');
      expect(screen.getByTestId('mode-toast')).toHaveTextContent('needs FIRMS_MAP_KEY');
      expect(screen.getByRole('status')).toHaveTextContent('Fires unavailable');
    });

    it('can still be turned off, and works again when the source is back', () => {
      render(<ModeDeck />);
      report('ISS Tracker', 'disabled');
      expect(chip('ISS Track')).toHaveTextContent('NO DATA');
      expect(chip('ISS Track')).toHaveAttribute('aria-disabled', 'false');
      tapKey('4');
      expect(pressed('ISS Track')).toBe('false');
      tapKey('4');
      expect(pressed('ISS Track')).toBe('false');
      report('ISS Tracker', 'healthy');
      tapKey('4');
      expect(pressed('ISS Track')).toBe('true');
    });

    it('is not previewed', () => {
      vi.useFakeTimers();
      render(<ModeDeck />);
      report('NASA Wildfires', 'unconfigured');
      fireEvent.keyDown(document.body, { key: '9' });
      wait(PEEK_HOLD_MS);
      expect(chip('Fires')).not.toHaveAttribute('data-peeking');
      expect(screen.getByTestId('mode-toast')).toHaveTextContent('NO KEY');
      fireEvent.keyUp(document.body, { key: '9' });
      expect(pressed('Fires')).toBe('false');
    });
  });

  describe('scenes', () => {
    it('apply by button and hotkey, and lose the highlight when modes diverge', async () => {
      render(<ModeDeck />);
      await userEvent.click(chip('Cinema'));
      expect(pressed('Cinema')).toBe('true');
      expect(screen.getByTestId('mode-toast')).toHaveTextContent('SCENE // Cinema');
      tapKey('W');
      expect(pressed('Analyst')).toBe('true');
      expect(pressed('Cinema')).toBe('false');
      tapKey('1');
      for (const { label } of SCENES) expect(pressed(label)).toBe('false');
    });
  });

  describe('Showtime control', () => {
    it('starts and stops with Space', () => {
      render(<ModeDeck />);
      tapKey(' ');
      expect(pressed('Showtime')).toBe('true');
      expect(screen.getByTestId('showtime-progress')).toBeInTheDocument();
      tapKey(' ');
      expect(pressed('Showtime')).toBe('false');
      expect(screen.queryByTestId('showtime-progress')).toBeNull();
    });

    it('starts and stops with the button, by mouse and by keyboard', async () => {
      render(<ModeDeck />);
      await userEvent.click(chip('Showtime'));
      expect(pressed('Showtime')).toBe('true');
      await userEvent.click(chip('Showtime'));
      expect(pressed('Showtime')).toBe('false');
      await userEvent.keyboard('{Enter}');
      expect(pressed('Showtime')).toBe('true');
      await userEvent.keyboard('{Enter}');
      expect(pressed('Showtime')).toBe('false');
    });

    it('gives way to a mode key, which acts on the restored modes', () => {
      render(<ModeDeck />);
      tapKey(' ');
      expect(pressed('Terminator')).toBe('true');
      tapKey('1');
      expect(pressed('Showtime')).toBe('false');
      expect(useSettingsStore.getState().modeOverrides).toEqual({ terminator: true });
    });
  });

  describe('idle strip', () => {
    beforeEach(() => vi.useFakeTimers());

    it('collapses after 6 seconds, still says what is on, and wakes on input', () => {
      render(<ModeDeck />);
      wait(5999);
      expect(deck()).not.toHaveAttribute('data-idle');
      wait(1);
      expect(deck()).toHaveAttribute('data-idle');
      expect(pressed('Grid')).toBe('true');
      for (const wake of [fireEvent.pointerDown, fireEvent.keyDown, fireEvent.touchStart]) {
        wake(document.body);
        expect(deck()).not.toHaveAttribute('data-idle');
        wait(6000);
        expect(deck()).toHaveAttribute('data-idle');
      }
    });

    it('stays open while the keyboard is in it', () => {
      render(<ModeDeck />);
      // jsdom counts focus as visible only after a Tab press.
      fireEvent.keyDown(document.body, { key: 'Tab' });
      act(() => chip('Terminator').focus());
      wait(20_000);
      expect(deck()).not.toHaveAttribute('data-idle');
      act(() => chip('Terminator').blur());
      wait(6000);
      expect(deck()).toHaveAttribute('data-idle');
    });

    it('follows the chosen time, and never collapses when set to never', () => {
      useSettingsStore.setState({ deckIdleSeconds: 15 });
      render(<ModeDeck />);
      wait(14_000);
      expect(deck()).not.toHaveAttribute('data-idle');
      wait(1000);
      expect(deck()).toHaveAttribute('data-idle');
      act(() => useSettingsStore.getState().setDeckSettings({ deckIdleSeconds: 0 }));
      wait(60_000);
      expect(deck()).not.toHaveAttribute('data-idle');
    });
  });
});
