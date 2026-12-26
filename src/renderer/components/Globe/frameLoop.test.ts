import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFrameLoop, onGlobeFrameRequest, requestGlobeFrame } from './frameLoop';

let queue: Map<number, FrameRequestCallback>;
let nextHandle: number;
let now: number;

/** Run one display refresh. */
function tick(ms = 16) {
  now += ms;
  const due = [...queue.values()];
  queue.clear();
  for (const callback of due) callback(now);
}

beforeEach(() => {
  queue = new Map();
  nextHandle = 0;
  now = 1000;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    queue.set(++nextHandle, callback);
    return nextHandle;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => queue.delete(handle));
});

afterEach(() => vi.unstubAllGlobals());

describe('createFrameLoop', () => {
  it('draws every refresh when continuous', () => {
    const render = vi.fn();
    const loop = createFrameLoop({ render });
    for (let i = 0; i < 5; i++) tick();
    expect(render).toHaveBeenCalledTimes(5);
    loop.stop();
  });

  it('advances animation time by the real interval', () => {
    const render = vi.fn();
    const loop = createFrameLoop({ render });
    tick();
    tick(100);
    expect(render.mock.calls[1][0] - render.mock.calls[0][0]).toBeCloseTo(0.1);
    loop.stop();
  });

  it('draws and schedules nothing while on demand with no requests', () => {
    const render = vi.fn();
    const loop = createFrameLoop({ render });
    loop.setOnDemand(true);
    for (let i = 0; i < 5; i++) tick();
    expect(render).not.toHaveBeenCalled();
    expect(queue.size).toBe(0);
    loop.stop();
  });

  it('draws the requested number of frames, then goes idle', () => {
    const render = vi.fn();
    const loop = createFrameLoop({ render });
    loop.setOnDemand(true);
    tick();
    loop.request(2);
    for (let i = 0; i < 5; i++) tick();
    expect(render).toHaveBeenCalledTimes(2);
    expect(queue.size).toBe(0);
    loop.stop();
  });

  it('keeps a request made while drawing', () => {
    let asked = false;
    const loop = createFrameLoop({
      render: vi.fn(() => {
        if (!asked) {
          asked = true;
          loop.request(1);
        }
      }),
    });
    loop.setOnDemand(true);
    loop.request(1);
    tick();
    expect(queue.size).toBe(1);
    loop.stop();
  });

  it('does not count idle time as animation time', () => {
    const render = vi.fn();
    const loop = createFrameLoop({ render, startSeconds: 5 });
    loop.setOnDemand(true);
    loop.request(1);
    tick();
    now += 600_000;
    loop.request(1);
    tick();
    expect(render.mock.calls[1][0] - render.mock.calls[0][0]).toBeCloseTo(1 / 60);
    loop.stop();
  });

  it('resumes drawing when on demand is turned off', () => {
    const render = vi.fn();
    const loop = createFrameLoop({ render });
    loop.setOnDemand(true);
    tick();
    loop.setOnDemand(false);
    tick();
    tick();
    expect(render).toHaveBeenCalledTimes(2);
    loop.stop();
  });

  it('draws nothing after stop', () => {
    const render = vi.fn();
    const loop = createFrameLoop({ render });
    loop.stop();
    loop.request();
    tick();
    expect(render).not.toHaveBeenCalled();
  });
});

describe('frames held back by mayDraw', () => {
  it('draws nothing while held, then draws on the first allowed tick', () => {
    let held = true;
    const render = vi.fn();
    const loop = createFrameLoop({ render, mayDraw: () => !held });
    tick();
    // An alert arriving now asks for a frame, but does not end the hold.
    loop.request();
    tick();
    expect(render).not.toHaveBeenCalled();
    held = false;
    tick();
    expect(render).toHaveBeenCalledTimes(1);
    loop.stop();
  });

  it('keeps an on-demand request until it can be drawn', () => {
    let held = true;
    const render = vi.fn();
    const loop = createFrameLoop({ render, mayDraw: () => !held });
    loop.setOnDemand(true);
    loop.request(1);
    for (let i = 0; i < 5; i++) tick();
    held = false;
    for (let i = 0; i < 5; i++) tick();
    expect(render).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(0);
    loop.stop();
  });

  it('gives animations the time that passed while held', () => {
    let held = false;
    const render = vi.fn();
    const loop = createFrameLoop({ render, mayDraw: () => !held });
    tick();
    held = true;
    tick();
    tick();
    held = false;
    tick();
    expect(render.mock.calls[1][0] - render.mock.calls[0][0]).toBeCloseTo(0.048);
    loop.stop();
  });
});

describe('requestGlobeFrame', () => {
  it('reaches listeners until they unsubscribe', () => {
    const listener = vi.fn();
    const off = onGlobeFrameRequest(listener);
    requestGlobeFrame(2);
    off();
    requestGlobeFrame(2);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(2);
  });
});
