import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeDeckSettings, useSettingsStore } from '../../store/useSettingsStore';
import { DeckSection } from './DeckSection';

describe('DeckSection', () => {
  beforeEach(() => useSettingsStore.setState(useSettingsStore.getInitialState()));

  it('turns Showtime auto-start off and changes the times', async () => {
    render(<DeckSection />);
    const choose = (group: string, name: string) =>
      userEvent.click(
        within(screen.getByRole('group', { name: group })).getByRole('button', { name })
      );
    await userEvent.click(screen.getByRole('button', { name: /START SHOWTIME WHEN IDLE/ }));
    await choose('START AFTER', '5 MIN');
    await choose('CHANGE SCENE EVERY', '15 S');
    await choose('COLLAPSE MODE DECK AFTER', 'NEVER');
    expect(useSettingsStore.getState()).toMatchObject({
      showtimeAuto: false,
      showtimeIdleSeconds: 300,
      showtimeCycleSeconds: 15,
      deckIdleSeconds: 0,
    });
  });

  it('turns the mode sound on, and says when reduced motion keeps it silent', async () => {
    const { rerender } = render(<DeckSection />);
    await userEvent.click(screen.getByRole('button', { name: /SOUND WHEN A MODE CHANGES/ }));
    expect(useSettingsStore.getState().modeSoundEnabled).toBe(true);
    expect(screen.queryByText(/SILENT WHILE/)).not.toBeInTheDocument();

    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
    rerender(<DeckSection />);
    expect(screen.getByText(/SILENT WHILE REDUCED MOTION/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('replaces unusable stored values with the defaults', () => {
    const defaults = {
      modeSoundEnabled: false,
      showtimeAuto: true,
      showtimeIdleSeconds: 30,
      showtimeCycleSeconds: 8,
      deckIdleSeconds: 6,
    };
    expect(sanitizeDeckSettings({})).toEqual(defaults);
    expect(
      sanitizeDeckSettings({
        modeSoundEnabled: 'yes',
        showtimeAuto: 'no',
        showtimeIdleSeconds: 0.001,
        deckIdleSeconds: -1,
      })
    ).toEqual(defaults);
  });
});
