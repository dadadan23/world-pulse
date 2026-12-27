import { useEffect } from 'react';
import { applyScene, startShowtime, stopShowtime } from '../../modes/modeActions';
import type { PressMachine } from '../../modes/pressMachine';
import { MODES, type ModeId } from '../../modes/registry';
import { SCENES } from '../../modes/scenes';
import { isShowtimeKey } from '../../modes/useShowtime';
import { selectModalOpen, useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';

/** True when a keystroke belongs to a text field rather than to the display. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.closest('input, textarea, select') !== null;
}

export function isModalOpen(): boolean {
  return selectModalOpen(useAppStore.getState());
}

export function hasModifier(event: Pick<KeyboardEvent, 'metaKey' | 'ctrlKey' | 'altKey'>): boolean {
  return event.metaKey || event.ctrlKey || event.altKey;
}

/** Names a held key. The code stays the same when Shift changes the character it types. */
export function keySource(event: Pick<KeyboardEvent, 'code' | 'key'>): string {
  return `key:${event.code || event.key}`;
}

export function toggleShowtime(): void {
  if (useSettingsStore.getState().showtime) stopShowtime();
  else startShowtime({ auto: false });
}

const PRESS_ENDERS = ['Escape', 'Meta', 'Control', 'Alt'];

/**
 * Global keys: numbers toggle or preview a mode, Q W E R apply a scene, Space runs Showtime.
 * Ignored while typing, behind a dialog or with a modifier. Also ends every held press when its
 * release could be missed, so that no preview gets stuck (#380).
 */
export function useModeHotkeys(presses: PressMachine<ModeId>): void {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (PRESS_ENDERS.includes(event.key)) presses.cancel();
      if (event.repeat || hasModifier(event) || event.defaultPrevented) return;
      if (isTypingTarget(event.target) || isModalOpen()) return;

      const key = event.key.toLowerCase();
      const mode = MODES.find(({ hotkey }) => hotkey === key);
      const scene = SCENES.find(({ hotkey }) => hotkey === key);
      if (mode) presses.down(mode.id, keySource(event));
      else if (scene) applyScene(scene.id);
      else if (isShowtimeKey(event)) toggleShowtime();
      else return;
      event.preventDefault();
    }
    const handleKeyUp = (event: KeyboardEvent) => presses.up(keySource(event));
    const cancelAll = () => presses.cancel();
    const stopWatchingModals = useAppStore.subscribe((state) => {
      if (selectModalOpen(state)) cancelAll();
    });

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', cancelAll);
    document.addEventListener('visibilitychange', cancelAll);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', cancelAll);
      document.removeEventListener('visibilitychange', cancelAll);
      stopWatchingModals();
      cancelAll();
    };
  }, [presses]);
}
