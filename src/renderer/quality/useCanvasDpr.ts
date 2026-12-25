import { useSyncExternalStore } from 'react';
import { selectLadderLevel, useSettingsStore } from '../store/useSettingsStore';
import { getDisplayTier } from './displayTier';
import { canvasDpr } from './qualityProfile';

function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

/** Explicit pixel ratio for the globe canvas, following tier, ladder level and window size. */
export function useCanvasDpr(): number {
  const level = useSettingsStore(selectLadderLevel);
  return useSyncExternalStore(subscribe, () =>
    canvasDpr(getDisplayTier(), level, {
      width: window.innerWidth,
      height: window.innerHeight,
      devicePixelRatio: window.devicePixelRatio || 1,
    })
  );
}
