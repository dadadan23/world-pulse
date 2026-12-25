import { useEffect } from 'react';
import { MODES } from '../../modes/registry';
import { useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';

/** True when a keystroke belongs to a text field rather than to the display. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.closest('input, textarea, select') !== null;
}

export function isModalOpen(): boolean {
  const { settingsOpen, skyMapOpen, sourceDirectoryOpen } = useAppStore.getState();
  return settingsOpen || skyMapOpen || sourceDirectoryOpen;
}

/** Global number keys toggle modes, unless typing, a modal is open or a modifier is held. */
export function useModeHotkeys(): void {
  useEffect(() => {
    function handleKey(event: KeyboardEvent) {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target) || isModalOpen()) return;
      const mode = MODES.find((m) => m.hotkey === event.key);
      if (!mode) return;
      event.preventDefault();
      useSettingsStore.getState().toggleMode(mode.id);
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);
}
