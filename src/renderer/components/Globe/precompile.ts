import type { LadderLevel } from '../../modes/effectCost';

/**
 * Carries the governor's precompile requests to the scene parts that own the shaders.
 * L6's earth is the only level-specific shader today.
 */
const listeners = new Set<(levels: LadderLevel[]) => void>();

export function requestPrecompile(levels: LadderLevel[]): void {
  for (const listener of listeners) listener(levels);
}

export function onPrecompileRequest(listener: (levels: LadderLevel[]) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
