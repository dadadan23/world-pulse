/** GPU time per frame, where the browser exposes it (not Safari, and possibly not the Pi). */

interface TimerExtension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/** Results arrive a few frames late; past this many outstanding, frames go untimed. */
const MAX_PENDING = 8;

export interface GpuTimer {
  begin: () => void;
  end: () => void;
  /** The oldest finished result in ms, or null when there is none. */
  poll: () => number | null;
}

/** Null when GPU timing is unavailable. Build a new one after a lost context is restored. */
export function createGpuTimer(
  gl: WebGLRenderingContext | WebGL2RenderingContext
): GpuTimer | null {
  if (!('createQuery' in gl)) return null;
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
  if (!ext) return null;

  const pending: WebGLQuery[] = [];
  let active: WebGLQuery | null = null;

  return {
    begin() {
      if (active || pending.length >= MAX_PENDING) return;
      active = gl.createQuery();
      if (active) gl.beginQuery(ext.TIME_ELAPSED_EXT, active);
    },
    end() {
      if (!active) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      pending.push(active);
      active = null;
    },
    poll() {
      // The GPU was interrupted, for example by a clock change: no pending result is usable.
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        for (const query of pending.splice(0)) gl.deleteQuery(query);
        return null;
      }
      const oldest = pending[0];
      if (!oldest || !gl.getQueryParameter(oldest, gl.QUERY_RESULT_AVAILABLE)) return null;
      const nanoseconds = Number(gl.getQueryParameter(oldest, gl.QUERY_RESULT));
      gl.deleteQuery(oldest);
      pending.shift();
      return nanoseconds / 1e6;
    },
  };
}
