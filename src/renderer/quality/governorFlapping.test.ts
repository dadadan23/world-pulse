/**
 * SPEC-384 AC 5, flap bound: a day of bursty load, at every burst length and period.
 * Drives the rules window by window; frame-by-frame would take hours.
 */
import { describe, expect, it } from 'vitest';
import { GovernorRules } from './governorRules';
import { LADDER } from './qualityProfile';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const PAUSE_MS = 334;

interface Load {
  onMs: number;
  periodMs: number;
  phaseMs: number;
  /** Levels L0 to L(depth - 1) miss their budget during a burst. */
  depth: number;
}

/** Times of level changes over a day; `up` marks trial starts. */
function runDay({ onMs, periodMs, phaseMs, depth }: Load) {
  const changes: { at: number; up: boolean }[] = [];
  let now = 0;
  let index = 0;
  const rules = new GovernorRules({
    tier: 'recommended',
    ceiling: 'L0',
    onLevel: (level) => {
      const next = LADDER.indexOf(level);
      changes.push({ at: now, up: next < index });
      index = next;
    },
  });
  const good = { intervalMs: 16.7, workMs: 4, gpuKnown: true };
  const goodCapped = { ...good, intervalMs: 33.4 };
  const bad = { ...good, intervalMs: 100 };
  rules.start(0);
  while (now < DAY) {
    if (rules.phase === 'calibrating') {
      now += PAUSE_MS;
      rules.calibrated(now, { refreshMs: 16.7 });
      continue;
    }
    now = rules.until;
    if (rules.phase === 'settling') {
      rules.settled();
      continue;
    }
    // More than 5% of the window in a burst moves its p95.
    const into = (((now - phaseMs) % periodMs) + periodMs) % periodMs;
    const burst = into < onMs ? Math.min(into, 10_000) : Math.max(0, onMs - into + 10_000);
    const overloaded = index < depth && burst > 500;
    rules.windowClosed(now, overloaded ? bad : index >= 5 ? goodCapped : good);
  }
  return changes;
}

function busiestHour(changes: { at: number }[]): number {
  let most = 0;
  let first = 0;
  for (let last = 0; last < changes.length; last++) {
    // Half-open: a change exactly 60 min earlier is outside.
    while (changes[last].at - changes[first].at >= HOUR) first++;
    most = Math.max(most, last - first + 1);
  }
  return most;
}

function sweep(depth: number) {
  let perHour = 0;
  let perDay = 0;
  let trialGap = Infinity;
  for (let on = 0.5; on <= 10; on += 0.5) {
    for (let period = 3; period <= 120; period++) {
      for (let phase = 0; phase < 4; phase++) {
        const periodMs = period * MINUTE;
        const changes = runDay({
          onMs: on * MINUTE,
          periodMs,
          phaseMs: (phase * periodMs) / 4,
          depth,
        });
        perHour = Math.max(perHour, busiestHour(changes));
        perDay = Math.max(perDay, changes.length);
        let previous = -Infinity;
        for (const { at, up } of changes) {
          if (!up) continue;
          trialGap = Math.min(trialGap, at - previous);
          previous = at;
        }
      }
    }
  }
  return { perHour, perDay, trialGap };
}

describe('flap bound over 24 h of bursts', () => {
  it('changes level at most 4 times an hour and 97 a day when only L0 is too heavy', () => {
    const { perHour, perDay, trialGap } = sweep(1);
    expect(perHour).toBeLessThanOrEqual(4);
    expect(perDay).toBeLessThanOrEqual(97);
    expect(trialGap).toBeGreaterThanOrEqual(30 * MINUTE);
    // Not vacuous: bursts do move the level.
    expect(perDay).toBeGreaterThan(20);
  }, 60_000);

  it.each([2, 3, 4, 5, 6])(
    'at most 10 an hour and 102 a day when %s levels are too heavy',
    (depth) => {
      const { perHour, perDay, trialGap } = sweep(depth);
      expect(perHour).toBeLessThanOrEqual(10);
      expect(perDay).toBeLessThanOrEqual(102);
      expect(trialGap).toBeGreaterThanOrEqual(30 * MINUTE);
    },
    60_000
  );

  it('stays at 4 an hour for 6 min of load every 46 min', () => {
    const changes = runDay({ onMs: 6 * MINUTE, periodMs: 46 * MINUTE, phaseMs: 0, depth: 1 });
    expect(busiestHour(changes)).toBeLessThanOrEqual(4);
    expect(changes.length).toBeGreaterThan(20);
  });
});
