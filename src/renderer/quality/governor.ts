/**
 * Frame-time governor (SPEC-384 section 6.2, story #435): lowers quality when frames are
 * missed and raises it again slowly. Pure: every input, time included, is passed in.
 */

import type { LadderLevel } from '../modes/effectCost';
import {
  calibrateRefresh,
  PAUSE_INTERVALS,
  PAUSE_MAX_INTERVAL_MS,
  PAUSE_TIMEOUT_MS,
  percentile,
  type CalibrationResult,
} from './calibration';
import { GovernorRules, WINDOW_MS, type GovernorOptions } from './governorRules';

const CAP_INTERVAL_MS = 33.3;
/** A display this slow is already at or below the cap. */
const CAP_NOT_NEEDED_MS = 30;

/** The 30 fps cap at L5 and L6. Half a refresh of slack absorbs timestamp jitter. */
export function capAllows(sinceLastDrawMs: number, refreshMs: number): boolean {
  return refreshMs >= CAP_NOT_NEEDED_MS || sinceLastDrawMs >= CAP_INTERVAL_MS - refreshMs / 2;
}

export interface GovernorDebug {
  level: LadderLevel;
  refreshMs: number;
  lastPause: CalibrationResult | null;
  rejectedPauses: number;
}

export interface Governor {
  /** Call on every animation tick. False means: draw nothing this time. */
  tick: (now: number) => boolean;
  /** Call after drawing, with the tick's timestamp. */
  frame: (now: number, work: { mainMs: number; gpuMs?: number | null }) => void;
  setPaused: (paused: boolean, now: number) => void;
  setCeiling: (level: LadderLevel, now: number) => void;
  debug: () => GovernorDebug;
}

export function createGovernor(options: GovernorOptions): Governor {
  const rules = new GovernorRules(options);
  let intervals: number[] = [];
  let mainTimes: number[] = [];
  let gpuTimes: number[] = [];
  /** Last drawn frame, for the cap. */
  let lastDraw = -Infinity;
  /** Last drawn frame that the next interval may be measured from. */
  let lastFrame: number | null = null;
  let pause: { startedAt: number; lastTick: number; intervals: number[] } | null = null;

  const clearSamples = () => {
    intervals = [];
    mainTimes = [];
    gpuTimes = [];
  };

  const closeWindow = (now: number) => {
    const gpuKnown = gpuTimes.length > 0;
    const stats = intervals.length
      ? {
          intervalMs: percentile(intervals, 0.95),
          workMs: Math.max(percentile(mainTimes, 0.95), gpuKnown ? percentile(gpuTimes, 0.95) : 0),
          gpuKnown,
        }
      : null;
    clearSamples();
    rules.windowClosed(now, stats);
  };

  const setPaused = (paused: boolean, now: number) => {
    if (paused) {
      rules.pause(now);
      pause = null;
      lastFrame = null;
      clearSamples();
    } else {
      rules.resume(now);
    }
  };

  const continueCalibration = (now: number) => {
    // Counted from the tick that asked for the pause: nothing has been drawn since then.
    pause ??= { startedAt: now, lastTick: now, intervals: [] };
    const interval = now - pause.lastTick;
    pause.lastTick = now;
    if (interval > 0 && interval <= PAUSE_MAX_INTERVAL_MS) pause.intervals.push(interval);
    if (pause.intervals.length < PAUSE_INTERVALS && now - pause.startedAt < PAUSE_TIMEOUT_MS) {
      return;
    }
    const result = calibrateRefresh(pause.intervals);
    pause = null;
    rules.calibrated(now, result);
  };

  return {
    tick(now) {
      // No frame for a whole window means the machine slept, not that drawing was slow.
      if (rules.phase !== 'paused' && lastFrame !== null && now - lastFrame > WINDOW_MS) {
        setPaused(true, now);
        setPaused(false, now);
      }
      while (now >= rules.until) {
        if (rules.phase === 'settling') {
          clearSamples();
          rules.settled();
        } else {
          closeWindow(now);
        }
      }
      if (rules.phase === 'calibrating') continueCalibration(now);
      if (rules.phase === 'calibrating') return false;
      return !rules.capped || capAllows(now - lastDraw, rules.refreshMs);
    },

    frame(now, { mainMs, gpuMs }) {
      rules.start(now);
      if (rules.phase === 'measuring' && lastFrame !== null) {
        intervals.push(now - lastFrame);
        mainTimes.push(mainMs);
        if (gpuMs !== undefined && gpuMs !== null) gpuTimes.push(gpuMs);
      }
      lastDraw = now;
      lastFrame = rules.phase === 'paused' ? null : now;
    },

    setPaused,
    setCeiling(level, now) {
      rules.setCeiling(level, now);
      // Choosing a profile ends a calibration pause.
      if (rules.phase !== 'calibrating') pause = null;
    },

    debug: () => ({
      level: rules.level,
      refreshMs: rules.refreshMs,
      lastPause: rules.lastPause,
      rejectedPauses: rules.rejectedPauses,
    }),
  };
}
