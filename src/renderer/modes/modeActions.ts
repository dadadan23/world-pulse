import { useAppStore } from '../store/useAppStore';
import { selectModeChosen, useSettingsStore } from '../store/useSettingsStore';
import { getMode, type ModeId } from './registry';
import { getScene, resolveScene, SCENES, type SceneId } from './scenes';
import { playModeSound } from './modeSound';
import { useModeFeedback } from './useModeFeedback';

const labelOf = (id: ModeId) => getMode(id)?.label ?? id;

type Collectors = NonNullable<
  ReturnType<typeof useAppStore.getState>['serverStatus']
>['collectors'];

export interface ModeOutage {
  /** Short state for the chip. */
  state: 'NO KEY' | 'NO DATA';
  /** What is wrong, in words that follow the mode's name. */
  reason: string;
}

/** Why a mode can't be shown, or null when it can. Unknown sources get the benefit of doubt. */
export function modeOutage(id: ModeId, collectors: Collectors | undefined): ModeOutage | null {
  const mode = getMode(id);
  const source = collectors?.find(({ name }) => name === mode?.collector);
  if (!source) return null;
  if (source.status === 'unconfigured') {
    return { state: 'NO KEY', reason: `needs ${mode?.keyVariable ?? 'an API key'} on the server` };
  }
  if (!source.isEnabled || source.status === 'disabled') {
    return { state: 'NO DATA', reason: 'source is down' };
  }
  return null;
}

export function isModeAvailable(id: ModeId, collectors: Collectors | undefined): boolean {
  return modeOutage(id, collectors) === null;
}

/** Says why a mode stays off, when its source can't deliver. True if it did. */
function refuseUnavailable(id: ModeId): boolean {
  const outage = modeOutage(id, useAppStore.getState().serverStatus?.collectors);
  if (!outage) return false;
  const label = labelOf(id);
  useModeFeedback.getState().show({
    text: `${outage.state} // ${label} ${outage.reason}`,
    spoken: `${label} unavailable: ${outage.reason}`,
    tone: 'off',
  });
  return true;
}

function resolve(id: SceneId) {
  const collectors = useAppStore.getState().serverStatus?.collectors;
  return resolveScene(getScene(id), (mode) => isModeAvailable(mode, collectors));
}

export function toggleMode(id: ModeId): void {
  stopShowtime();
  // A mode that is on can always be turned off.
  if (!selectModeChosen(id)(useSettingsStore.getState()) && refuseUnavailable(id)) return;
  useSettingsStore.getState().toggleMode(id);
  const on = selectModeChosen(id)(useSettingsStore.getState());
  playModeSound(on);
  const label = labelOf(id);
  useModeFeedback.getState().show({
    text: `${on ? 'ENGAGED' : 'STANDBY'} // ${label}`,
    spoken: `${label} ${on ? 'on' : 'off'}`,
    tone: on ? 'on' : 'off',
    engaged: on ? id : undefined,
  });
}

export function startPeek(id: ModeId): void {
  if (refuseUnavailable(id)) return;
  const { peekedModes } = useSettingsStore.getState();
  useSettingsStore.setState({ peekedModes: [...peekedModes, id] });
  const label = labelOf(id);
  useModeFeedback.getState().show({
    text: `PREVIEW // ${label}`,
    spoken: `Previewing ${label}. Release to turn it off.`,
    tone: 'peek',
  });
}

export function endPeek(id: ModeId): void {
  const { peekedModes } = useSettingsStore.getState();
  useSettingsStore.setState({ peekedModes: peekedModes.filter((mode) => mode !== id) });
  if (useModeFeedback.getState().feedback?.tone === 'peek') useModeFeedback.getState().clear();
}

export function applyScene(id: SceneId): void {
  stopShowtime();
  const { modes, skipped } = resolve(id);
  useSettingsStore.getState().setModes(modes);
  const { label } = getScene(id);
  const missing = skipped.join(', ');
  useModeFeedback.getState().show({
    text: `SCENE // ${label}${missing && ` // NO DATA: ${missing}`}`,
    spoken: `${label} scene${missing && `, without ${missing}: no data`}`,
    tone: 'on',
  });
}

/** Starts cycling scenes. The viewer's own modes stay saved and come back when it stops. */
export function startShowtime({ auto }: { auto: boolean }): void {
  const first = SCENES[0].id;
  useSettingsStore.setState({ showtime: { auto, scene: first, modes: resolve(first).modes } });
  useModeFeedback.getState().show({
    text: `SHOWTIME // ${getScene(first).label}`,
    spoken: 'Showtime started. Any input stops it.',
    tone: 'on',
  });
}

export function nextShowtimeScene(): void {
  const { showtime } = useSettingsStore.getState();
  if (!showtime) return;
  const index = SCENES.findIndex((scene) => scene.id === showtime.scene);
  const { id, label } = SCENES[(index + 1) % SCENES.length];
  useSettingsStore.setState({ showtime: { ...showtime, scene: id, modes: resolve(id).modes } });
  useModeFeedback.getState().show({ text: `SHOWTIME // ${label}`, tone: 'on' });
}

export function stopShowtime(): void {
  if (!useSettingsStore.getState().showtime) return;
  useSettingsStore.setState({ showtime: null });
  useModeFeedback.getState().show({
    text: 'SHOWTIME // STANDBY',
    spoken: 'Showtime stopped',
    tone: 'off',
  });
}
