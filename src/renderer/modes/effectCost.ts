/**
 * Performance metadata every mode declares (SPEC-384 section 6.2, effect registry contract).
 * Kept in the renderer on purpose: nothing here crosses the server boundary.
 */

/** Rendering cost of a mode. Non-visual modes use `none`. */
export type CostClass = 'none' | 'low' | 'medium' | 'high';

/** What the mode does under the Lite quality profile. */
export type LiteBehaviour = 'same' | 'reduced' | 'off';

/** Degrade-ladder level that affects the mode. L0 means it is never auto-disabled. */
export type LadderLevel = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5' | 'L6';
