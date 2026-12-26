/**
 * When the frame-time governor changes level (SPEC-384 section 6.2). Works on closed 10 s
 * windows and has no clock of its own; `governor.ts` turns frames into windows.
 *
 * Step-down reacts to missed frames. Step-up can't, because a vsynced display hides spare
 * capacity, so it needs measured headroom and then a trial that reverts if frames are missed.
 */

import type { LadderLevel } from '../modes/effectCost';
import type { CalibrationResult } from './calibration';
import type { DisplayTier } from './displayTier';
import { LADDER } from './qualityProfile';

const MINUTE = 60_000;
export const WINDOW_MS = 10_000;
const STARTUP_SETTLE_MS = 30_000;
const SETTLE_MS = 10_000;

const OVER_WINDOWS = 2;
const HEADROOM_WINDOWS = 6;
const TRIAL_WINDOWS = 2;

/** Wait between a level change and the next trial; doubles after each failed trial. */
const TRIAL_GATE_MS = 30 * MINUTE;
const MAX_TRIAL_GATE_MS = 240 * MINUTE;

/** At this refresh interval or slower, a wrong measurement could hide missed frames. */
const RECHECK_REFRESH_MS = 20;
const RECHECK_EVERY_MS = 60 * MINUTE;

const DEFAULT_REFRESH_MS = 16.7;
const CAPPED_FRAME_MS = 33.3;
const CAPPED_BUDGET_MS = 50;
const TOLERANCE_MS = 1;

const TIER_BUDGET_MS: Record<DisplayTier, number> = { floor: 50, recommended: 20, showpiece: 20 };
const TIER_FRAME_MS: Record<DisplayTier, number> = {
  floor: 33.3,
  recommended: 16.7,
  showpiece: 16.7,
};

const CAPPED_INDEX = LADDER.indexOf('L5');
const LAST_INDEX = LADDER.length - 1;

/** One closed window, from drawn frames only. */
export interface WindowStats {
  /** p95 time between drawn frames. */
  intervalMs: number;
  /** p95 render work: the larger of main thread and, when known, GPU. */
  workMs: number;
  gpuKnown: boolean;
}

export interface GovernorOptions {
  tier: DisplayTier;
  /** Best level the viewer's profile allows; also where the governor starts. */
  ceiling: LadderLevel;
  onLevel?: (level: LadderLevel) => void;
  /** Shaders these levels need should be compiled now, before a switch needs them. */
  onPrecompile?: (levels: LadderLevel[]) => void;
}

type Phase = 'waiting' | 'settling' | 'measuring' | 'calibrating' | 'paused';

export class GovernorRules {
  phase: Phase = 'waiting';
  /** When the current settle or window ends. */
  until = Infinity;
  refreshMs = DEFAULT_REFRESH_MS;
  lastPause: CalibrationResult | null = null;
  rejectedPauses = 0;

  private index: number;
  private ceiling: number;
  private started = false;
  private startupEnds = 0;
  private lastChange = 0;
  private lastPauseAt = 0;
  private gate = TRIAL_GATE_MS;
  private overCount = 0;
  private headroomCount = 0;
  private pauseFor: 'step-down' | 'trial' | 'recheck' = 'recheck';
  private pauseWindow: WindowStats | null = null;
  /** Good windows seen in the running trial; null when there is none. */
  private trialWindows: number | null = null;

  constructor(private readonly options: GovernorOptions) {
    this.ceiling = LADDER.indexOf(options.ceiling);
    this.index = this.ceiling;
  }

  get level(): LadderLevel {
    return LADDER[this.index];
  }

  get capped(): boolean {
    return this.index >= CAPPED_INDEX;
  }

  /** The first frame has been drawn. */
  start(now: number): void {
    if (this.started) return;
    this.started = true;
    this.startupEnds = now + STARTUP_SETTLE_MS;
    this.lastChange = now;
    if (this.phase === 'waiting') this.settle(now);
  }

  /** Stop judging: the page is hidden, covered, or drawing on demand. The level is held. */
  pause(now: number): void {
    if (this.phase === 'paused') return;
    this.abandonTrial(now);
    this.phase = 'paused';
    this.until = Infinity;
  }

  resume(now: number): void {
    if (this.phase !== 'paused') return;
    if (this.started) this.settle(now);
    else this.phase = 'waiting';
  }

  /** The viewer picked another profile. A level the governor had to drop to is kept. */
  setCeiling(level: LadderLevel, now: number): void {
    const next = LADDER.indexOf(level);
    if (next === this.ceiling) return;
    this.abandonTrial(now);
    const atCeiling = this.index === this.ceiling;
    this.ceiling = next;
    const target = atCeiling ? next : Math.max(this.index, next);
    if (target !== this.index) this.changeLevel(target, now);
    if (this.started && this.phase !== 'paused') this.settle(now);
  }

  /** `until` has passed while settling: start the first window. */
  settled(): void {
    this.phase = 'measuring';
    this.until += WINDOW_MS;
  }

  /** `until` has passed while measuring. Null means nothing was drawn, which says nothing. */
  windowClosed(now: number, stats: WindowStats | null): void {
    this.until += WINDOW_MS;
    if (!stats) return;
    const over = this.isOver(stats);

    if (this.trialWindows !== null) {
      if (over) {
        this.trialWindows = null;
        this.gate = Math.min(this.gate * 2, MAX_TRIAL_GATE_MS);
        this.changeLevel(this.index + 1, now);
        this.settle(now);
      } else if (++this.trialWindows >= TRIAL_WINDOWS) {
        this.trialWindows = null;
        this.gate = TRIAL_GATE_MS;
      }
      return;
    }

    this.overCount = over ? this.overCount + 1 : 0;
    this.headroomCount = this.hasHeadroom(stats) ? this.headroomCount + 1 : 0;

    if (this.overCount >= OVER_WINDOWS && this.index < LAST_INDEX) {
      this.calibrate('step-down', stats);
    } else if (this.headroomCount >= HEADROOM_WINDOWS && now - this.lastChange >= this.gate) {
      this.calibrate('trial', stats);
    } else if (this.refreshMs >= RECHECK_REFRESH_MS && now - this.lastPauseAt >= RECHECK_EVERY_MS) {
      this.calibrate('recheck', stats);
    }
  }

  /** The calibration pause has ended. */
  calibrated(now: number, result: CalibrationResult): void {
    this.lastPause = result;
    this.lastPauseAt = now;
    if ('refreshMs' in result) this.refreshMs = result.refreshMs;
    else this.rejectedPauses++;

    // Judge the same window again: the new refresh interval may explain it.
    const stats = this.pauseWindow;
    this.pauseWindow = null;
    if (stats && this.pauseFor === 'step-down' && this.isOver(stats)) {
      this.changeLevel(this.index + 1, now);
    } else if (stats && this.pauseFor === 'trial' && this.hasHeadroom(stats)) {
      this.trialWindows = 0;
      this.changeLevel(this.index - 1, now);
    }
    this.settle(now);
  }

  private calibrate(reason: 'step-down' | 'trial' | 'recheck', stats: WindowStats): void {
    this.pauseFor = reason;
    this.pauseWindow = stats;
    this.phase = 'calibrating';
    this.until = Infinity;
  }

  private settle(now: number): void {
    this.phase = 'settling';
    this.until = Math.max(now + SETTLE_MS, this.startupEnds);
    this.overCount = 0;
    this.headroomCount = 0;
  }

  /** Not a failed trial, so the gate keeps its length and counts from here. */
  private abandonTrial(now: number): void {
    if (this.trialWindows === null) return;
    this.trialWindows = null;
    this.changeLevel(this.index + 1, now);
  }

  private changeLevel(index: number, now: number): void {
    this.index = index;
    this.lastChange = now;
    this.options.onLevel?.(LADDER[index]);
    this.options.onPrecompile?.(LADDER.filter((_, i) => Math.abs(i - index) === 1));
  }

  private isOver({ intervalMs }: WindowStats): boolean {
    const budget = this.capped ? CAPPED_BUDGET_MS : TIER_BUDGET_MS[this.options.tier];
    return intervalMs > Math.max(budget, 1.2 * this.refreshMs) + TOLERANCE_MS;
  }

  /** Room for the next better level, if the profile allows one. */
  private hasHeadroom(stats: WindowStats): boolean {
    if (this.index <= this.ceiling || this.isOver(stats)) return false;
    const frame =
      this.index - 1 >= CAPPED_INDEX ? CAPPED_FRAME_MS : TIER_FRAME_MS[this.options.tier];
    // Stricter when the GPU's share of the work can't be seen.
    const share = stats.gpuKnown ? 0.5 : 0.4;
    return stats.workMs <= share * Math.max(frame, this.refreshMs);
  }
}
