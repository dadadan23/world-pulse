import { act, fireEvent, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toggleMode } from '../../modes/modeActions';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useEngageGlitch } from './useEngageGlitch';

describe('useEngageGlitch', () => {
  let globe: HTMLElement;
  const toggle = () => act(() => toggleMode('terminator'));

  beforeEach(() => {
    useSettingsStore.setState(useSettingsStore.getInitialState());
    globe = document.createElement('div');
    renderHook(() => useEngageGlitch({ current: globe }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('plays once when a mode is turned on, and not when it is turned off', () => {
    toggle();
    expect(globe).toHaveClass('ob-glitch');
    fireEvent.animationEnd(globe);
    expect(globe).not.toHaveClass('ob-glitch');
    toggle();
    expect(globe).not.toHaveClass('ob-glitch');
  });

  it('does not play with reduced motion', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    toggle();
    expect(globe).not.toHaveClass('ob-glitch');
  });
});
