import { useEffect, useRef } from 'react';
import { advance, useStore, useThree } from '@react-three/fiber';
import { useAlertStore } from '../../alert/useAlertStore';
import { useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { getDisplayTier } from '../../quality/displayTier';
import { createGovernor, type Governor, type GovernorDebug } from '../../quality/governor';
import { createGpuTimer } from '../../quality/gpuTimer';
import { profileCeiling } from '../../quality/qualityProfile';
import { requestPrecompile } from './precompile';
import { createFrameLoop, onGlobeFrameRequest, type FrameLoop as Loop } from './frameLoop';

/** Long enough for textures and DOM labels to mount, about half a second. */
const STARTUP_FRAMES = 30;

declare global {
  interface Window {
    /** Governor state for on-device checks; see `scripts/perf/README.md`. */
    __wpGovernor?: () => GovernorDebug;
  }
}

const currentCeiling = () =>
  profileCeiling(useSettingsStore.getState().qualityProfile, getDisplayTier());

interface ChangeEmitter {
  addEventListener: (type: 'change', listener: () => void) => void;
  removeEventListener: (type: 'change', listener: () => void) => void;
}

/**
 * Drives the globe canvas, which must be set to `frameloop="never"`. While `onDemand` is true
 * it draws only when the data, settings, canvas, camera or a timer changes something. Also
 * runs the frame-time governor, which sets the quality level and may hold frames back.
 */
export function GlobeFrameLoop({ onDemand }: { onDemand: boolean }) {
  const store = useStore();
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as unknown as ChangeEmitter | null;
  const loopRef = useRef<Loop | null>(null);
  const governorRef = useRef<Governor | null>(null);
  const skyMapOpen = useAppStore((state) => state.skyMapOpen);
  const profile = useSettingsStore((state) => state.qualityProfile);

  useEffect(() => {
    const governor = createGovernor({
      tier: getDisplayTier(),
      ceiling: currentCeiling(),
      onLevel: (governorLevel) => useSettingsStore.setState({ governorLevel }),
      onPrecompile: requestPrecompile,
    });
    governorRef.current = governor;
    useSettingsStore.setState({ governorLevel: governor.debug().level });
    window.__wpGovernor = governor.debug;
    let gpuTimer = createGpuTimer(gl.getContext());

    const loop = createFrameLoop({
      startSeconds: store.getState().clock.elapsedTime,
      // Passing this root's state leaves other canvases (Sky Map) on their own loop.
      render: (seconds, now) => {
        const gpuMs = gpuTimer?.poll();
        const began = performance.now();
        gpuTimer?.begin();
        advance(seconds, true, store.getState());
        gpuTimer?.end();
        governor.frame(now, { mainMs: performance.now() - began, gpuMs });
      },
      mayDraw: governor.tick,
    });
    loopRef.current = loop;
    loop.request(STARTUP_FRAMES);

    const redraw = () => loop.request();
    const unsubscribe = [
      onGlobeFrameRequest((frames) => loop.request(frames)),
      useAppStore.subscribe(redraw),
      useSettingsStore.subscribe(redraw),
      useAlertStore.subscribe(redraw),
      // Canvas size, pixel ratio and camera.
      store.subscribe(redraw),
    ];
    const canvas = gl.domElement;
    const restore = () => {
      gpuTimer = createGpuTimer(gl.getContext());
      redraw();
    };
    canvas.addEventListener('webglcontextrestored', restore);

    return () => {
      for (const off of unsubscribe) off();
      canvas.removeEventListener('webglcontextrestored', restore);
      loop.stop();
      loopRef.current = null;
      governorRef.current = null;
      delete window.__wpGovernor;
    };
  }, [store, gl]);

  // Dragging and zooming, including the damped glide afterwards.
  useEffect(() => {
    if (!controls) return;
    const redraw = () => loopRef.current?.request();
    controls.addEventListener('change', redraw);
    return () => controls.removeEventListener('change', redraw);
  }, [controls]);

  useEffect(() => {
    loopRef.current?.setOnDemand(onDemand);
    loopRef.current?.request();
  }, [onDemand, store, gl]);

  // Frame times say nothing about the globe's cost while it is hidden, sharing the screen with
  // the Sky Map's own canvas, or drawn on demand.
  useEffect(() => {
    const update = () =>
      governorRef.current?.setPaused(document.hidden || skyMapOpen || onDemand, performance.now());
    update();
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, [skyMapOpen, onDemand, store, gl]);

  useEffect(() => {
    governorRef.current?.setCeiling(currentCeiling(), performance.now());
  }, [profile, store, gl]);

  return null;
}
