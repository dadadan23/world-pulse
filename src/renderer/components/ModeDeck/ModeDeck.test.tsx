import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { MODES } from '../../modes/registry';
import { useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { ModeDeck } from './ModeDeck';

const chip = (name: string) => screen.getByRole('button', { name });

describe('ModeDeck', () => {
  beforeEach(() => {
    useSettingsStore.setState({ modeOverrides: {} });
    useAppStore.setState({ settingsOpen: false, skyMapOpen: false, sourceDirectoryOpen: false });
  });

  it('renders one chip per registered mode with its state', () => {
    render(<ModeDeck />);
    expect(screen.getAllByRole('button')).toHaveLength(MODES.length);
    expect(chip('Terminator')).toHaveAttribute('aria-pressed', 'false');
    expect(chip('Terminator')).toHaveTextContent('OFF');
    expect(chip('Grid')).toHaveTextContent('ON');
  });

  it('toggles on click', async () => {
    render(<ModeDeck />);
    await userEvent.click(chip('Grid'));
    expect(chip('Grid')).toHaveAttribute('aria-pressed', 'false');
    expect(chip('Grid')).toHaveTextContent('OFF');
  });

  it('toggles by hotkey', () => {
    render(<ModeDeck />);
    fireEvent.keyDown(window, { key: '2' });
    expect(chip('Cities')).toHaveAttribute('aria-pressed', 'false');
  });

  it('ignores hotkeys with modifiers, in inputs and behind a modal', () => {
    render(
      <>
        <input aria-label="field" />
        <ModeDeck />
      </>
    );
    fireEvent.keyDown(window, { key: '1', metaKey: true });
    fireEvent.keyDown(screen.getByLabelText('field'), { key: '1' });
    useAppStore.setState({ settingsOpen: true });
    fireEvent.keyDown(window, { key: '1' });
    expect(chip('Terminator')).toHaveAttribute('aria-pressed', 'false');
  });

  it('moves focus with arrow keys and keeps a single tab stop', async () => {
    render(<ModeDeck />);
    await userEvent.keyboard('{ArrowRight}');
    expect(chip('Terminator')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(chip('Cities')).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(chip('Baselines')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(chip('Terminator')).toHaveFocus();
    expect(screen.getAllByRole('button').filter((b) => b.tabIndex === 0)).toHaveLength(1);
  });

  it('toggles the focused chip with Enter', async () => {
    render(<ModeDeck />);
    await userEvent.keyboard('{ArrowRight}{Enter}');
    expect(chip('Terminator')).toHaveAttribute('aria-pressed', 'true');
  });
});
