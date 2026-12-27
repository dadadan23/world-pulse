import { applyScene, isModeAvailable } from '../../modes/modeActions';
import { matchesScene, type SceneDefinition, type SceneId } from '../../modes/scenes';
import { useAppStore } from '../../store/useAppStore';
import { selectModeActive, useSettingsStore } from '../../store/useSettingsStore';
import { toggleShowtime } from './useModeHotkeys';

interface DeckButtonProps {
  tabIndex?: number;
  onFocus?: () => void;
}

/** Applies a scene. Highlighted while exactly the scene's modes are on. */
export function SceneButton({
  scene,
  ...rest
}: DeckButtonProps & { scene: SceneDefinition & { id: SceneId } }) {
  const collectors = useAppStore((state) => state.serverStatus?.collectors);
  const active = useSettingsStore((state) =>
    matchesScene(
      scene,
      (id) => selectModeActive(id)(state),
      (id) => isModeAvailable(id, collectors)
    )
  );
  return (
    <button
      type="button"
      className="ob-scene"
      aria-pressed={active}
      aria-keyshortcuts={scene.hotkey}
      aria-label={`${scene.label} scene`}
      onClick={() => applyScene(scene.id)}
      {...rest}
    >
      {scene.label} <kbd aria-hidden="true">{scene.hotkey}</kbd>
    </button>
  );
}

/** Starts and stops Showtime by hand. */
export function ShowtimeButton(props: DeckButtonProps) {
  const running = useSettingsStore((state) => state.showtime !== null);
  return (
    <button
      type="button"
      className="ob-scene"
      data-showtime
      aria-pressed={running}
      aria-keyshortcuts="Space"
      aria-label="Showtime"
      onClick={toggleShowtime}
      {...props}
    >
      Showtime <kbd aria-hidden="true">space</kbd>
    </button>
  );
}
