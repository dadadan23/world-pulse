import { vi } from 'vitest';

/** Stands in for Web Audio, which jsdom lacks. Counts the oscillators that are still sounding. */
export function stubAudio() {
  const audio = {
    contexts: 0,
    resumed: 0,
    state: 'running',
    /** Start frequency of every tone, in order. */
    started: [] as number[],
    sounding: new Set<object>(),
    connected: 0,
  };
  const node = () => ({
    connect: () => void audio.connected++,
    disconnect: () => void audio.connected--,
  });
  class MockAudioContext {
    currentTime = 0;
    destination = {};
    constructor() {
      audio.contexts++;
    }
    get state() {
      return audio.state;
    }
    async resume() {
      audio.resumed++;
    }
    createOscillator() {
      const oscillator = {
        ...node(),
        type: '',
        frequency: {
          setValueAtTime: (hz: number) => void audio.started.push(hz),
          exponentialRampToValueAtTime: vi.fn(),
        },
        onended: null as (() => void) | null,
        start: () => void audio.sounding.add(oscillator),
        // With a time it is only scheduled, and this clock stands still.
        stop: (at?: number) => {
          if (at === undefined && audio.sounding.delete(oscillator)) oscillator.onended?.();
        },
      };
      return oscillator;
    }
    createGain() {
      const gain = { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
      return { ...node(), gain };
    }
  }
  vi.stubGlobal('AudioContext', MockAudioContext);
  return audio;
}
