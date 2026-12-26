import { describe, expect, it, vi } from 'vitest';
import { createGpuTimer } from './gpuTimer';

function fakeGl({ extension = true } = {}) {
  const state = { ready: false, disjoint: false, nanoseconds: 5_000_000 };
  const gl = {
    QUERY_RESULT_AVAILABLE: 1,
    QUERY_RESULT: 2,
    getExtension: () => (extension ? { TIME_ELAPSED_EXT: 10, GPU_DISJOINT_EXT: 11 } : null),
    getParameter: () => state.disjoint,
    createQuery: vi.fn(() => ({})),
    deleteQuery: vi.fn(),
    beginQuery: vi.fn(),
    endQuery: vi.fn(),
    getQueryParameter: (_: unknown, what: number) => (what === 1 ? state.ready : state.nanoseconds),
  };
  return { gl, state, timer: createGpuTimer(gl as unknown as WebGL2RenderingContext) };
}

describe('createGpuTimer', () => {
  it('is null without WebGL2 or the extension', () => {
    expect(createGpuTimer({} as WebGLRenderingContext)).toBeNull();
    expect(fakeGl({ extension: false }).timer).toBeNull();
  });

  it('reports a frame in milliseconds once the result is ready', () => {
    const { state, timer } = fakeGl();
    timer?.begin();
    timer?.end();
    expect(timer?.poll()).toBeNull();
    state.ready = true;
    expect(timer?.poll()).toBe(5);
    expect(timer?.poll()).toBeNull();
  });

  it('drops outstanding results after a disjoint event', () => {
    const { gl, state, timer } = fakeGl();
    timer?.begin();
    timer?.end();
    state.ready = true;
    state.disjoint = true;
    expect(timer?.poll()).toBeNull();
    expect(gl.deleteQuery).toHaveBeenCalledTimes(1);
    state.disjoint = false;
    expect(timer?.poll()).toBeNull();
  });

  it('stops timing when results do not come back', () => {
    const { gl, timer } = fakeGl();
    for (let i = 0; i < 20; i++) {
      timer?.begin();
      timer?.end();
    }
    expect(gl.createQuery).toHaveBeenCalledTimes(8);
    expect(gl.endQuery).toHaveBeenCalledTimes(8);
  });
});
