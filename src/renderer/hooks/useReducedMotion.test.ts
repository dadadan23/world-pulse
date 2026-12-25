import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getReducedMotion, useReducedMotion } from './useReducedMotion';

describe('useReducedMotion', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('follows the media query', () => {
    let matches = false;
    let listener = () => {};
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        get matches() {
          return matches;
        },
        addEventListener: (_: string, cb: () => void) => {
          listener = cb;
        },
        removeEventListener: () => {},
      }))
    );
    window.matchMedia = globalThis.matchMedia;

    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
    act(() => {
      matches = true;
      listener();
    });
    expect(result.current).toBe(true);
    expect(getReducedMotion()).toBe(true);
  });
});
