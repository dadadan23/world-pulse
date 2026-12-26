/**
 * The one owner of the globe's frame loop (SPEC-384 section 6.2, story #435).
 *
 * The canvas runs with r3f `frameloop="never"`; this loop decides when to draw. Continuous mode
 * draws every tick. On-demand mode (#385) draws only after something asks for a frame, and
 * schedules nothing in between. The frame-time governor holds frames back
 * through `mayDraw`: its 30 fps cap and its calibration pauses.
 */

/** Frames drawn per request: state that settles just after a change gets drawn too. */
export const REQUEST_FRAMES = 3;

/** Time step handed to animations for the first frame after an idle period. */
const RESUME_STEP_SECONDS = 1 / 60;

const listeners = new Set<(frames: number) => void>();

/**
 * Ask for the globe to be redrawn. Anything that changes the picture outside the stores,
 * such as a timer, must call this: r3f's `invalidate()` does nothing under this loop.
 */
export function requestGlobeFrame(frames = REQUEST_FRAMES): void {
  for (const listener of listeners) listener(frames);
}

export function onGlobeFrameRequest(listener: (frames: number) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface FrameLoop {
  request: (frames?: number) => void;
  setOnDemand: (onDemand: boolean) => void;
  stop: () => void;
}

export function createFrameLoop({
  render,
  mayDraw = () => true,
  startSeconds = 0,
}: {
  /** Draw one frame at this animation time, in seconds. `now` is the tick's timestamp. */
  render: (seconds: number, now: number) => void;
  /** Asked on every tick that would draw. A refused frame is drawn on a later tick. */
  mayDraw?: (now: number) => boolean;
  startSeconds?: number;
}): FrameLoop {
  let onDemand = false;
  let pending = 0;
  let handle: number | null = null;
  let seconds = startSeconds;
  /** rAF timestamp of the last drawn frame; null after the loop has been idle. */
  let lastTick: number | null = null;
  let stopped = false;

  const wake = () => {
    if (!stopped && handle === null) handle = requestAnimationFrame(tick);
  };

  function tick(now: number) {
    handle = null;
    if (onDemand && pending === 0) {
      lastTick = null;
      return;
    }
    if (!mayDraw(now)) {
      wake();
      return;
    }
    // Idle time is not animation time, or motion would jump ahead on waking.
    seconds += lastTick === null ? RESUME_STEP_SECONDS : (now - lastTick) / 1000;
    lastTick = now;
    // Counted before drawing, so a request made while drawing is kept.
    if (pending > 0) pending--;
    render(seconds, now);
    if (!onDemand || pending > 0) wake();
    else lastTick = null;
  }

  wake();

  return {
    request(frames = REQUEST_FRAMES) {
      pending = Math.max(pending, frames);
      wake();
    },
    setOnDemand(next) {
      onDemand = next;
      wake();
    },
    stop() {
      stopped = true;
      if (handle !== null) cancelAnimationFrame(handle);
      handle = null;
    },
  };
}
