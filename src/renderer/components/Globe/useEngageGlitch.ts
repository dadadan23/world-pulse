import { useEffect, type RefObject } from 'react';
import { useModeFeedback } from '../../modes/useModeFeedback';
import { getReducedMotion } from '../../hooks/useReducedMotion';

/** Plays the 60 ms glitch once on the globe each time a mode is turned on (#376). */
export function useEngageGlitch(globe: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const stop = () => globe.current?.classList.remove('ob-glitch');
    const unsubscribe = useModeFeedback.subscribe(({ feedback }) => {
      const node = globe.current;
      if (!node) return;
      stop();
      if (!feedback?.engaged || getReducedMotion()) return;
      // Reading the layout makes the browser restart an animation that is still running.
      void node.offsetWidth;
      node.classList.add('ob-glitch');
    });
    const node = globe.current;
    node?.addEventListener('animationend', stop);
    return () => {
      unsubscribe();
      node?.removeEventListener('animationend', stop);
    };
  }, [globe]);
}
