/**
 * Tells a tap from a hold (#379), for keys, mouse and touch alike. A tap toggles a mode. Holding
 * a mode that is off previews it until release. Knows nothing about React or the DOM.
 */

/** How long a press must last to become a preview. */
export const PEEK_HOLD_MS = 350;

export interface PressHandlers<Id> {
  isOn: (id: Id) => boolean;
  onTap: (id: Id) => void;
  onPeekStart: (id: Id) => void;
  onPeekEnd: (id: Id) => void;
}

/** What is being held, such as one key or one finger. */
type Source = string;

interface Press<Id> {
  id: Id;
  timer: ReturnType<typeof setTimeout>;
  peeking: boolean;
}

export interface PressMachine<Id> {
  /** Starts a press. Ignored while the same source or the same mode is already held. */
  down: (id: Id, source: Source) => void;
  /** Ends a press: a tap toggles, a preview reverts. */
  up: (source: Source) => void;
  /** Ends one press, or all of them, without toggling anything. */
  cancel: (source?: Source) => void;
}

export function createPressMachine<Id>(handlers: PressHandlers<Id>): PressMachine<Id> {
  const presses = new Map<Source, Press<Id>>();

  function release(source: Source): Press<Id> | undefined {
    const press = presses.get(source);
    if (!press) return undefined;
    clearTimeout(press.timer);
    presses.delete(source);
    if (press.peeking) handlers.onPeekEnd(press.id);
    return press;
  }

  return {
    down(id, source) {
      if (presses.has(source) || [...presses.values()].some((press) => press.id === id)) return;
      const press: Press<Id> = {
        id,
        peeking: false,
        timer: setTimeout(() => {
          if (handlers.isOn(id)) return;
          press.peeking = true;
          handlers.onPeekStart(id);
        }, PEEK_HOLD_MS),
      };
      presses.set(source, press);
    },
    up(source) {
      const press = release(source);
      if (press && !press.peeking) handlers.onTap(press.id);
    },
    cancel(source) {
      for (const held of source === undefined ? [...presses.keys()] : [source]) release(held);
    },
  };
}
