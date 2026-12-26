import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { useSettingsStore } from '../../store/useSettingsStore';
import { QualitySection } from './QualitySection';

const option = (name: string) => screen.getByRole('button', { name });

describe('QualitySection', () => {
  beforeEach(() => useSettingsStore.setState({ qualityProfile: 'full', governorLevel: 'L0' }));

  it('changes and saves the profile', async () => {
    render(<QualitySection />);
    expect(option('FULL')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(option('LITE'));
    expect(option('LITE')).toHaveAttribute('aria-pressed', 'true');
    expect(option('FULL')).toHaveAttribute('aria-pressed', 'false');
    const saved = JSON.parse(localStorage.getItem('world-pulse-settings')!).state;
    expect(saved.qualityProfile).toBe('lite');
  });

  it('shows when the display has lowered quality by itself', () => {
    render(<QualitySection />);
    expect(screen.getByText(/NOW: FULL QUALITY/)).toBeInTheDocument();
    act(() => useSettingsStore.setState({ governorLevel: 'L3' }));
    expect(screen.getByText(/NOW: REDUCED, STEP 3 OF 6/)).toBeInTheDocument();
  });
});
