/** Quality profile to degrade-ladder level and pixel ratio (SPEC-384 sections 6.1 and 6.2). */

import type { LadderLevel } from '../modes/effectCost';
import type { DisplayTier } from './displayTier';

export type QualityProfile = 'auto' | 'full' | 'lite';

export function sanitizeQualityProfile(value: unknown): QualityProfile {
  return value === 'full' || value === 'lite' ? value : 'auto';
}

/** Ladder levels, best first. */
export const LADDER: readonly LadderLevel[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6'];

/** Best level the profile allows. Lite applies L1 to L4; no profile starts at L5 or L6. */
export function profileCeiling(profile: QualityProfile, tier: DisplayTier): LadderLevel {
  if (profile === 'full') return 'L0';
  if (profile === 'lite') return 'L4';
  return tier === 'floor' ? 'L4' : 'L0';
}

/** The more degraded of the profile ceiling and the governor's level. */
export function effectiveLevel(ceiling: LadderLevel, governor: LadderLevel): LadderLevel {
  return LADDER.indexOf(governor) > LADDER.indexOf(ceiling) ? governor : ceiling;
}

export function atLeast(level: LadderLevel, step: LadderLevel): boolean {
  return LADDER.indexOf(level) >= LADDER.indexOf(step);
}

const TIER_DPR: Record<DisplayTier, number> = { floor: 1, recommended: 1.5, showpiece: 2 };
const MAX_RENDER = { long: 3840, short: 2160 };

export function canvasDpr(
  tier: DisplayTier,
  level: LadderLevel,
  view: { width: number; height: number; devicePixelRatio: number }
): number {
  let cap = TIER_DPR[tier];
  if (tier === 'showpiece') {
    // Never render more than 3840x2160, in either orientation.
    cap = Math.min(
      cap,
      MAX_RENDER.long / Math.max(view.width, view.height),
      MAX_RENDER.short / Math.min(view.width, view.height)
    );
  }
  if (atLeast(level, 'L4')) cap = Math.min(cap, 1);
  return Math.min(view.devicePixelRatio, cap);
}
