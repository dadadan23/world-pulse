import { useEffect } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useSettingsStore } from '../store/useSettingsStore';
import { useAlertStore } from './useAlertStore';

/** Moves alert mode on when a hold or cooldown ends, or when settings or dialogs change. */
export function useAlertTimer(): void {
  const endsAt = useAlertStore(({ phase }) => (phase.name === 'ambient' ? null : phase.endsAt));

  useEffect(() => {
    if (endsAt === null) return;
    // Timers may fire a little early, so repeat until the change has happened.
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      timer = setTimeout(
        () => {
          useAlertStore.getState().tick();
          wait();
        },
        Math.max(50, endsAt - Date.now())
      );
    };
    wait();
    return () => clearTimeout(timer);
  }, [endsAt]);

  useEffect(() => {
    const { tick } = useAlertStore.getState();
    const offSettings = useSettingsStore.subscribe(tick);
    const offApp = useAppStore.subscribe((state, previous) => {
      if (
        state.settingsOpen !== previous.settingsOpen ||
        state.skyMapOpen !== previous.skyMapOpen ||
        state.sourceDirectoryOpen !== previous.sourceDirectoryOpen
      ) {
        tick();
      }
    });
    return () => {
      offSettings();
      offApp();
    };
  }, []);
}
