const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'touchstart', 'wheel', 'keydown'] as const;

/**
 * Calls back on any sign of a person: pointer, touch, wheel, key or TV remote. Runs before the
 * event reaches the element it is for.
 */
export function onActivity(listener: (event: Event) => void): () => void {
  let lastPosition: string | null = null;

  function handle(event: Event) {
    if (event.type === 'pointermove') {
      // Browsers also send moves when the page changes under a pointer that is at rest.
      const { screenX, screenY } = event as PointerEvent;
      const position = `${screenX},${screenY}`;
      const moved = lastPosition !== null && position !== lastPosition;
      lastPosition = position;
      if (!moved) return;
    }
    listener(event);
  }

  const options = { capture: true, passive: true };
  for (const type of ACTIVITY_EVENTS) window.addEventListener(type, handle, options);
  return () => {
    for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, handle, options);
  };
}
