import { useEffect, useRef } from 'react';
import { advance, useStore, useThree } from '@react-three/fiber';
import { useAppStore } from '../../store/useAppStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { createFrameLoop, onGlobeFrameRequest, type FrameLoop as Loop } from './frameLoop';

/** Long enough for textures and DOM labels to mount, about half a second. */
const STARTUP_FRAMES = 30;

interface ChangeEmitter {
  addEventListener: (type: 'change', listener: () => void) => void;
  removeEventListener: (type: 'change', listener: () => void) => void;
}

/**
 * Drives the globe canvas, which must be set to `frameloop="never"`. While `onDemand` is true
 * it draws only when the data, settings, canvas, camera or a timer changes something.
 */
export function GlobeFrameLoop({ onDemand }: { onDemand: boolean }) {
  const store = useStore();
  const gl = useThree((state) => state.gl);
  const controls = useThree((state) => state.controls) as unknown as ChangeEmitter | null;
  const loopRef = useRef<Loop | null>(null);

  useEffect(() => {
    const loop = createFrameLoop({
      startSeconds: store.getState().clock.elapsedTime,
      // Passing this root's state leaves other canvases (Sky Map) on their own loop.
      render: (seconds) => advance(seconds, true, store.getState()),
    });
    loopRef.current = loop;
    loop.request(STARTUP_FRAMES);

    const redraw = () => loop.request();
    const unsubscribe = [
      onGlobeFrameRequest((frames) => loop.request(frames)),
      useAppStore.subscribe(redraw),
      useSettingsStore.subscribe(redraw),
      // Canvas size, pixel ratio and camera.
      store.subscribe(redraw),
    ];
    const canvas = gl.domElement;
    canvas.addEventListener('webglcontextrestored', redraw);

    return () => {
      for (const off of unsubscribe) off();
      canvas.removeEventListener('webglcontextrestored', redraw);
      loop.stop();
      loopRef.current = null;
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

  return null;
}
