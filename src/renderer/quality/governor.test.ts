import { describe, expect, it } from 'vitest';
import type { LadderLevel } from '../modes/effectCost';
import { capAllows, createGovernor, type Governor } from './governor';
import type { GovernorOptions } from './governorRules';
import { LADDER } from './qualityProfile';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const rank = (level: LadderLevel) => LADDER.indexOf(level);

interface Device extends Partial<GovernorOptions> {
  /** Interval between ticks while nothing is drawn. */
  refreshMs?: number;
  /** Interval after a drawn frame; defaults to the refresh interval. */
  frameMs?: (level: LadderLevel, now: number) => number;
  mainMs?: number | ((level: LadderLevel) => number);
  gpuMs?: number;
  /** What a calibration pause sees, when that is not the refresh interval. */
  pausedTickMs?: (now: number, tick: number) => number;
}

/** A display, a renderer and a fake clock around a real governor. The first frame is at 0. */
function simulate(device: Device) {
  const { refreshMs = 16.7, mainMs = 4, gpuMs } = device;
  const changes: { at: number; level: LadderLevel }[] = [];
  const precompiled: LadderLevel[][] = [];
  /** Stretches of undrawn ticks longer than the frame cap makes. */
  const pauses: { at: number; ms: number; ticks: number }[] = [];
  const drawn: number[] = [];
  let now = 0;
  let ticks = 0;
  let held: { at: number; ticks: number } | null = null;
  const governor: Governor = createGovernor({
    tier: 'recommended',
    ceiling: 'L0',
    ...device,
    onLevel: (level) => changes.push({ at: now, level }),
    onPrecompile: (levels) => precompiled.push(levels),
  });

  const run = (until: number) => {
    while (now < until) {
      const level = governor.debug().level;
      if (governor.tick(now)) {
        if (held && held.ticks > 2)
          pauses.push({ at: held.at, ms: now - held.at, ticks: held.ticks });
        held = null;
        governor.frame(now, {
          mainMs: typeof mainMs === 'number' ? mainMs : mainMs(governor.debug().level),
          gpuMs,
        });
        drawn.push(now);
        now += Math.max(refreshMs, device.frameMs?.(governor.debug().level, now) ?? 0);
      } else {
        held ??= { at: now, ticks: 0 };
        held.ticks++;
        now +=
          rank(level) >= 5 && held.ticks <= 1
            ? refreshMs
            : (device.pausedTickMs?.(now, ticks++) ?? refreshMs);
      }
    }
  };

  return {
    governor,
    changes,
    precompiled,
    pauses,
    drawn,
    run,
    now: () => now,
    level: () => governor.debug().level,
  };
}

const seconds = (changes: { at: number }[]) => changes.map((c) => c.at / SECOND);
const minutes = (changes: { at: number }[]) => changes.map((c) => c.at / MINUTE);

/** The spec rounds its times; `early` and `late` are in the unit of the lists. */
function expectTimes(actual: number[], expected: number[], late: number, early = 0.02) {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((time, i) => {
    expect(actual[i]).toBeGreaterThanOrEqual(time - early);
    expect(actual[i]).toBeLessThanOrEqual(time + late);
  });
}

/** Overloads L0 until `untilMs`, so the governor is at L1 afterwards. */
const dropToL1 = (level: LadderLevel, now: number) =>
  level === 'L0' && now < 55 * SECOND ? 40 : 0;

describe('step-down', () => {
  it('drops one level at a time to L6: first at 50 s, then every 30 s plus the pause', () => {
    const sim = simulate({ frameMs: () => 100 });
    sim.run(6 * MINUTE);
    expect(sim.changes.map((c) => c.level)).toEqual(['L1', 'L2', 'L3', 'L4', 'L5', 'L6']);
    // Up to 2 s of pause for each step.
    seconds(sim.changes).forEach((at, i) => {
      expect(at).toBeGreaterThanOrEqual(50 + i * 30);
      expect(at).toBeLessThanOrEqual(50 + i * 30 + (i + 1) * 2);
    });
    // L6 is the end of the ladder: no further pause.
    expect(sim.pauses).toHaveLength(6);
  });

  it('takes 140 s from L0 to L5 and 170 s to L6 once overloaded, plus pauses', () => {
    const sim = simulate({ frameMs: (_, now) => (now >= 5 * MINUTE ? 100 : 0) });
    sim.run(10 * MINUTE);
    const times = seconds(sim.changes).map((at) => at - 300);
    expect(times[0]).toBeGreaterThanOrEqual(10);
    expect(times[0]).toBeLessThanOrEqual(22);
    expect(times[4]).toBeGreaterThan(130);
    expect(times[4]).toBeLessThanOrEqual(150);
    expect(times[5]).toBeLessThanOrEqual(182);
  });

  it('ignores a single bad window', () => {
    const sim = simulate({ frameMs: (_, now) => (now > 60_000 && now < 69_000 ? 40 : 0) });
    sim.run(5 * MINUTE);
    expect(sim.changes).toEqual([]);
    expect(sim.pauses).toEqual([]);
  });

  it('allows 1 ms of timestamp jitter', () => {
    const inside = simulate({ frameMs: () => 20.9 });
    const outside = simulate({ frameMs: () => 21.1 });
    inside.run(2 * MINUTE);
    outside.run(2 * MINUTE);
    expect(inside.changes).toEqual([]);
    expect(outside.changes.length).toBeGreaterThan(0);
  });
});

describe('overload is not a slow display', () => {
  it('Recommended at a steady 30 fps holds the first level that reaches 60 fps', () => {
    const sim = simulate({ frameMs: (l) => (rank(l) < 4 ? 33.3 : 0), mainMs: 14 });
    sim.run(60 * MINUTE);
    expect(sim.changes.map((c) => c.level)).toEqual(['L1', 'L2', 'L3', 'L4']);
    expectTimes(seconds(sim.changes), [50, 80, 110, 140], 2);
  });

  it('Floor at a steady 15 fps goes from L4 to L6', () => {
    const sim = simulate({ tier: 'floor', ceiling: 'L4', frameMs: () => 66.7, mainMs: 14 });
    sim.run(10 * MINUTE);
    expect(sim.changes.map((c) => c.level)).toEqual(['L5', 'L6']);
    expectTimes(seconds(sim.changes), [50, 80], 1);
  });
});

describe('slow display', () => {
  it.each([33.3, 40, 41.7])('a %s ms display never changes level', (refreshMs) => {
    const sim = simulate({ refreshMs, mainMs: 6 });
    sim.run(60 * MINUTE);
    expect(sim.changes).toEqual([]);
    expect(sim.governor.debug().refreshMs).toBeCloseTo(refreshMs);
  });

  it('recovers from L1 on a 30 Hz display', () => {
    const sim = simulate({
      refreshMs: 33.3,
      mainMs: 6,
      frameMs: (l, now) => (dropToL1(l, now) ? 60 : 0),
    });
    sim.run(40 * MINUTE);
    expect(sim.changes.map((c) => c.level)).toEqual(['L1', 'L0']);
  });
});

describe('calibration pause', () => {
  it('draws nothing for 20 refreshes, then replaces the refresh interval', () => {
    const sim = simulate({ refreshMs: 33.3 });
    sim.run(MINUTE);
    expect(sim.pauses).toHaveLength(1);
    expect(sim.pauses[0].ms).toBeCloseTo(20 * 33.3, 0);
    expect(sim.governor.debug()).toEqual({
      level: 'L0',
      refreshMs: expect.closeTo(33.3),
      lastPause: { refreshMs: expect.closeTo(33.3) },
      rejectedPauses: 0,
    });
  });

  it('gives up after 2 s and counts the rejection', () => {
    const sim = simulate({ frameMs: () => 40, pausedTickMs: () => 150 });
    sim.run(55 * SECOND);
    expect(sim.pauses[0].ms).toBeGreaterThanOrEqual(2000);
    expect(sim.pauses[0].ms).toBeLessThan(2200);
    expect(sim.governor.debug()).toMatchObject({
      level: 'L1',
      refreshMs: 16.7,
      lastPause: { rejected: 'too-few-intervals' },
      rejectedPauses: 1,
    });
  });

  it('runs hourly on a slow display and not at all on an unloaded 60 Hz one', () => {
    const slow = simulate({ refreshMs: 33.3 });
    const fast = simulate({});
    slow.run(190 * MINUTE);
    fast.run(190 * MINUTE);
    expectTimes(minutes(slow.pauses), [50 / 60, 61, 121, 181], 0.7, 0.2);
    expect(fast.pauses).toEqual([]);
  });

  it('an hourly pause waits for a running trial', () => {
    // Pauses at about 0.8 min (step-down) and 30.8 min (trial); the next is 60 min after that.
    const sim = simulate({ refreshMs: 33.3, frameMs: (l) => (l === 'L0' ? 60 : 0) });
    sim.run(100 * MINUTE);
    const trials = sim.changes.filter(
      (c, i) => i > 0 && rank(c.level) < rank(sim.changes[i - 1].level)
    );
    for (const { at } of trials) {
      expect(sim.pauses.some((p) => p.at > at && p.at < at + 20 * SECOND)).toBe(false);
    }
    expect(trials.length).toBeGreaterThan(0);
  });
});

describe('a wrong refresh interval corrects itself', () => {
  const overloaded = (wrongPauses: number) => {
    let pause = 0;
    let last = -Infinity;
    return simulate({
      frameMs: () => 33.3,
      mainMs: 14,
      pausedTickMs: (now) => {
        if (now - last > SECOND) pause++;
        last = now;
        return pause <= wrongPauses ? 33 : 16.7;
      },
    });
  };

  it.each([
    [1, 62],
    [2, 122],
  ])('%s wrong-high pauses delay the first step-down to within %s min', (wrong, limit) => {
    const sim = overloaded(wrong);
    sim.run(125 * MINUTE);
    expect(sim.changes[0].at / MINUTE).toBeGreaterThan(limit - 3);
    expect(sim.changes[0].at / MINUTE).toBeLessThanOrEqual(limit);
  });

  const uneven = (_now: number, tick: number) => (tick % 3 ? 40 : 20);

  it('recovers from L5 when early pauses on a 30 Hz display are rejected', () => {
    const sim = simulate({
      refreshMs: 33.3,
      pausedTickMs: (now, tick) => (now < 200 * SECOND ? uneven(now, tick) : 33.3),
    });
    sim.run(160 * MINUTE);
    expect(sim.changes.map((c) => c.level).slice(0, 5)).toEqual(['L1', 'L2', 'L3', 'L4', 'L5']);
    expect(sim.changes[4].at / SECOND).toBeLessThanOrEqual(175);
    expectTimes(minutes(sim.changes.slice(5)), [33, 63, 93, 123, 153], 1, 0.2);
    expect(sim.level()).toBe('L0');
  });

  it('holds L5, never L6, when every pause is rejected', () => {
    const sim = simulate({ refreshMs: 33.3, pausedTickMs: uneven });
    sim.run(460 * MINUTE);
    expect(sim.changes.map((c) => c.level)).not.toContain('L6');
    expect(sim.level()).toBe('L5');
    const { refreshMs, rejectedPauses } = sim.governor.debug();
    expect(refreshMs).toBe(16.7);
    expect(rejectedPauses).toBe(sim.pauses.length);
    const trials = sim.changes.filter((c) => c.level === 'L4').slice(1);
    expectTimes(minutes(trials), [33, 93, 214, 454], 1, 0.7);
  });
});

describe('recovery', () => {
  it.each([undefined, 4])('returns to L0 30 min after the drop, GPU time %s', (gpuMs) => {
    const sim = simulate({ frameMs: dropToL1, gpuMs });
    sim.run(80 * MINUTE);
    expect(sim.changes.map((c) => c.level)).toEqual(['L1', 'L0']);
    const wait = (sim.changes[1].at - sim.changes[0].at) / MINUTE;
    expect(wait).toBeGreaterThanOrEqual(30);
    expect(wait).toBeLessThan(30.5);
  });

  it.each([
    { mainMs: 5, gpuMs: 5, recovers: true },
    { mainMs: 5, gpuMs: 9, recovers: false },
    { mainMs: 6, gpuMs: undefined, recovers: true },
    { mainMs: 7, gpuMs: undefined, recovers: false },
    { mainMs: 7, gpuMs: 1, recovers: true },
  ])('needs headroom: main $mainMs ms, GPU $gpuMs ms', ({ mainMs, gpuMs, recovers }) => {
    const sim = simulate({ frameMs: dropToL1, mainMs, gpuMs });
    sim.run(40 * MINUTE);
    expect(sim.level()).toBe(recovers ? 'L0' : 'L1');
  });

  it.each([
    { mainMs: 16, gpuMs: 1, recovers: true },
    { mainMs: 17, gpuMs: 1, recovers: false },
    { mainMs: 13, gpuMs: undefined, recovers: true },
    { mainMs: 14, gpuMs: undefined, recovers: false },
  ])('L6 tries L5 with main $mainMs ms, GPU $gpuMs ms', ({ mainMs, gpuMs, recovers }) => {
    const sim = simulate({ frameMs: (_, now) => (now < 205 * SECOND ? 100 : 0), mainMs, gpuMs });
    sim.run(40 * MINUTE);
    expect(sim.changes[5].level).toBe('L6');
    expect(sim.level()).toBe(recovers ? 'L5' : 'L6');
  });

  it.each([
    { from: 'L5', until: 175, trials: 5 },
    { from: 'L6', until: 205, trials: 6 },
  ])('climbs from $from to L0 in $trials trials, 30 min apart', ({ from, until, trials }) => {
    const sim = simulate({ frameMs: (_, now) => (now < until * SECOND ? 100 : 0) });
    sim.run(200 * MINUTE);
    const down = LADDER.length - (from === 'L5' ? 2 : 1);
    expect(sim.changes[down - 1].level).toBe(from);
    const climbs = sim.changes.slice(down);
    expect(climbs).toHaveLength(trials);
    expect(sim.level()).toBe('L0');
    climbs.reduce(
      (previous, { at }) => {
        expect((at - previous) / MINUTE).toBeGreaterThanOrEqual(30);
        expect((at - previous) / MINUTE).toBeLessThan(30.5);
        return at;
      },
      sim.changes[down - 1].at
    );
  });
});

describe('30 fps cap', () => {
  it.each([
    [16.7, 33.4],
    [33.3, 33.3],
    [20, 40],
    [41.7, 41.7],
  ])('on a %s ms display draws every %s ms', (refreshMs, expected) => {
    let last = 0;
    const gaps: number[] = [];
    for (let i = 1; i < 200; i++) {
      const now = i * refreshMs + (i % 3) * 0.25;
      if (!capAllows(now - last, refreshMs)) continue;
      gaps.push(now - last);
      last = now;
    }
    for (const gap of gaps) expect(Math.abs(gap - expected)).toBeLessThanOrEqual(0.51);
  });

  it('applies at L5', () => {
    const sim = simulate({ ceiling: 'L5' });
    sim.run(10 * SECOND);
    expect(sim.drawn[10] - sim.drawn[9]).toBeCloseTo(33.4);
  });
});

describe('trial gate', () => {
  it('waits 30 min, then doubles after each failure up to 4 h', () => {
    const sim = simulate({ frameMs: (l) => (l === 'L0' ? 33.3 : 0) });
    sim.run(700 * MINUTE);
    const [drop, ...rest] = sim.changes;
    const trials = rest.filter((c) => c.level === 'L0').map((c) => (c.at - drop.at) / MINUTE);
    expectTimes(trials, [30, 90, 211, 451, 691], 1, 0.5);
    const reverts = rest.filter((c) => c.level === 'L1');
    reverts.forEach((c, i) => {
      expect((c.at - drop.at) / MINUTE - trials[i]).toBeCloseTo(20 / 60, 1);
    });
  });

  it('returns to 30 min once a trial is kept', () => {
    // The first trial fails, the second is kept, then the load returns once more.
    const loads = [
      [0, 55 * SECOND],
      [25 * MINUTE, 40 * MINUTE],
      [120 * MINUTE, 121 * MINUTE],
    ];
    const sim = simulate({
      frameMs: (l, now) => (l === 'L0' && loads.some(([a, b]) => now >= a && now < b) ? 33.3 : 0),
    });
    sim.run(160 * MINUTE);
    expect(sim.changes.map((c) => c.level)).toEqual(['L1', 'L0', 'L1', 'L0', 'L1', 'L0']);
    expect((sim.changes[3].at - sim.changes[2].at) / MINUTE).toBeGreaterThanOrEqual(60);
    expect((sim.changes[5].at - sim.changes[4].at) / MINUTE).toBeLessThan(30.5);
  });
});

describe('profile ceiling', () => {
  it('never climbs above it', () => {
    const sim = simulate({ ceiling: 'L4', gpuMs: 1, mainMs: 1 });
    sim.run(120 * MINUTE);
    expect(sim.level()).toBe('L4');
    expect(sim.changes).toEqual([]);
  });

  it('follows a new profile at once when nothing had to be degraded', () => {
    const sim = simulate({ ceiling: 'L4' });
    sim.run(MINUTE);
    sim.governor.setCeiling('L0', sim.now());
    expect(sim.level()).toBe('L0');
    sim.governor.setCeiling('L4', sim.now());
    expect(sim.level()).toBe('L4');
  });

  it('keeps a level it had to drop to', () => {
    const sim = simulate({ ceiling: 'L4', tier: 'floor', frameMs: () => 66.7 });
    sim.run(55 * SECOND);
    expect(sim.level()).toBe('L5');
    sim.governor.setCeiling('L0', sim.now());
    expect(sim.level()).toBe('L5');
  });
});

describe('paused: hidden, Sky Map open or drawing on demand', () => {
  it('ignores frames, however slow, and holds the level', () => {
    const sim = simulate({ frameMs: () => 5000 });
    sim.governor.setPaused(true, 0);
    sim.run(120 * MINUTE);
    expect(sim.changes).toEqual([]);
    expect(sim.pauses).toEqual([]);
  });

  it('discards what it saw before and during the pause, then settles', () => {
    let slow = true;
    const sim = simulate({ frameMs: () => (slow ? 40 : 0) });
    sim.run(45 * SECOND);
    sim.governor.setPaused(true, sim.now());
    sim.run(5 * MINUTE);
    sim.governor.setPaused(false, sim.now());
    // Still slow while settling.
    sim.run(5 * MINUTE + 9 * SECOND);
    slow = false;
    sim.run(10 * MINUTE);
    expect(sim.changes).toEqual([]);
    slow = true;
    sim.run(10 * MINUTE + 35 * SECOND);
    expect(sim.level()).toBe('L1');
  });

  it('still allows 30 s for startup when it began paused', () => {
    const sim = simulate({ frameMs: () => 40 });
    sim.governor.setPaused(true, 0);
    sim.run(5 * SECOND);
    sim.governor.setPaused(false, sim.now());
    sim.run(3 * MINUTE);
    expect(sim.changes[0].at / SECOND).toBeGreaterThanOrEqual(50);
  });

  it('abandons a trial without lengthening the gate', () => {
    const sim = simulate({ frameMs: dropToL1 });
    while (sim.changes.length < 2) sim.run(sim.now() + SECOND);
    expect(sim.level()).toBe('L0');
    sim.governor.setPaused(true, sim.now());
    expect(sim.level()).toBe('L1');
    const revertedAt = sim.now();
    sim.run(revertedAt + MINUTE);
    sim.governor.setPaused(false, sim.now());
    sim.run(revertedAt + 31 * MINUTE);
    expect(sim.changes.map((c) => c.level)).toEqual(['L1', 'L0', 'L1', 'L0']);
    expect((sim.changes[3].at - revertedAt) / MINUTE).toBeGreaterThanOrEqual(30);
  });

  it('abandons a calibration pause and draws again', () => {
    const sim = simulate({ frameMs: () => 40 });
    while (sim.governor.tick(sim.now())) sim.run(sim.now() + 1);
    sim.governor.setPaused(true, sim.now());
    expect(sim.governor.tick(sim.now() + 17)).toBe(true);
    expect(sim.governor.debug().lastPause).toBeNull();
    expect(sim.level()).toBe('L0');
  });

  it('treats a gap longer than a window as sleep, not slow drawing', () => {
    let slept = false;
    const sim = simulate({
      frameMs: (_, now) => {
        if (now < 65 * SECOND || slept) return 0;
        slept = true;
        return 8 * 60 * MINUTE;
      },
    });
    sim.run(9 * 60 * MINUTE);
    expect(sim.changes).toEqual([]);
  });
});

describe('drawing after a pause', () => {
  it('draws on the very tick that ends the pause', () => {
    const governor = createGovernor({ tier: 'recommended', ceiling: 'L0' });
    let now = 0;
    while (governor.tick(now)) {
      governor.frame(now, { mainMs: 4 });
      now += 40;
    }
    let undrawn = 1;
    while (!governor.tick((now += 16.7))) undrawn++;
    expect(undrawn).toBe(20);
    expect(governor.debug().lastPause).toEqual({ refreshMs: expect.closeTo(16.7) });
  });
});

describe('precompile', () => {
  it('asks for both neighbours on each change, and for L6 only from L5', () => {
    const sim = simulate({ frameMs: () => 100 });
    sim.run(MINUTE / 2);
    expect(sim.precompiled).toEqual([]);
    sim.run(6 * MINUTE);
    expect(sim.precompiled).toEqual([
      ['L0', 'L2'],
      ['L1', 'L3'],
      ['L2', 'L4'],
      ['L3', 'L5'],
      ['L4', 'L6'],
      ['L5'],
    ]);
  });
});
