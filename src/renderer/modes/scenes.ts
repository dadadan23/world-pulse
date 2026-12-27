import { getMode, MODES, type ModeId } from './registry';

export interface SceneDefinition {
  id: string;
  label: string;
  /** Single lower-case character that applies the scene. */
  hotkey: string;
  modes: readonly ModeId[];
}

/** Named bundles of modes, in Showtime order. Contents are placeholders pending product sign-off. */
export const SCENES = [
  {
    id: 'ambient',
    label: 'Ambient',
    hotkey: 'q',
    modes: ['terminator', 'cityLabels', 'callouts'],
  },
  {
    id: 'analyst',
    label: 'Analyst',
    hotkey: 'w',
    modes: ['terminator', 'cityLabels', 'graticule', 'issTrack', 'callouts', 'baselines'],
  },
  { id: 'cinema', label: 'Cinema', hotkey: 'e', modes: ['terminator', 'aurora'] },
  {
    id: 'storm',
    label: 'Storm',
    hotkey: 'r',
    modes: ['graticule', 'aurora', 'callouts', 'baselines'],
  },
] as const satisfies readonly SceneDefinition[];

export type SceneId = (typeof SCENES)[number]['id'];

export function getScene(id: SceneId): SceneDefinition {
  return SCENES.find((scene) => scene.id === id)!;
}

export interface ResolvedScene {
  modes: ModeId[];
  /** Modes the scene asks for that can't be shown, by label. */
  skipped: string[];
}

/** Splits a scene's modes into those that can be shown and those that are skipped. */
export function resolveScene(
  scene: { modes: readonly string[] },
  isAvailable: (mode: ModeId) => boolean
): ResolvedScene {
  const modes = MODES.map((mode) => mode.id).filter(
    (id) => scene.modes.includes(id) && isAvailable(id)
  );
  const skipped = scene.modes
    .filter((id) => !modes.some((mode) => mode === id))
    .map((id) => getMode(id)?.label ?? id);
  return { modes, skipped };
}

/** True when exactly the scene's modes are on. Modes that can't be shown do not count. */
export function matchesScene(
  scene: SceneDefinition,
  isOn: (mode: ModeId) => boolean,
  isAvailable: (mode: ModeId) => boolean
): boolean {
  return MODES.every(({ id }) => !isAvailable(id) || isOn(id) === scene.modes.includes(id));
}
