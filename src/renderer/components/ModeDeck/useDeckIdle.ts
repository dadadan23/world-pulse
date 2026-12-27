import { useEffect, useState, type RefObject } from 'react';
import { onActivity } from '../../modes/activity';
import { useSettingsStore } from '../../store/useSettingsStore';

/**
 * True once nobody has given any input for the chosen time (#375). Any input, or focus moving
 * into the deck, wakes it. Keyboard focus inside the deck and a held preview keep it open.
 */
export function useDeckIdle(deck: RefObject<HTMLElement | null>): boolean {
  const idleMs = useSettingsStore((state) => state.deckIdleSeconds) * 1000;
  const [idle, setIdle] = useState(false);

  useEffect(() => {
    if (idleMs === 0) return;
    const node = deck.current;
    let timer: ReturnType<typeof setTimeout>;
    const wait = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const inUse =
          node?.querySelector(':focus-visible') ||
          useSettingsStore.getState().peekedModes.length > 0;
        if (inUse) wait();
        else setIdle(true);
      }, idleMs);
    };
    const wake = () => {
      setIdle(false);
      wait();
    };
    wake();
    const stopListening = onActivity(wake);
    node?.addEventListener('focusin', wake);
    return () => {
      stopListening();
      node?.removeEventListener('focusin', wake);
      clearTimeout(timer);
    };
  }, [deck, idleMs]);

  return idle && idleMs > 0;
}
