// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseWindowDays, startBaselineJob } from './baselineJob';

describe('parseWindowDays', () => {
  it.each([
    [undefined, 30],
    ['', 30],
    ['a month', 30],
    ['60', 60],
    ['1', 21],
    ['365', 89],
  ])('%s becomes %i', (value, days) => expect(parseWindowDays(value)).toBe(days));
});

describe('startBaselineJob', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const read = () => ({ observations: [], coveredHours: [] });

  it('publishes after start-up and then on a timer, until stopped', () => {
    const publish = vi.fn();
    const stop = startBaselineJob({ read, status: 'ok' }, 30, publish);
    expect(publish).not.toHaveBeenCalled();
    vi.advanceTimersByTime(15_000);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish.mock.calls[0][0]).toMatchObject({ windowDays: 30 });
    expect(publish.mock.calls[0][0].baselines).toHaveLength(3);
    vi.advanceTimersByTime(5 * 60_000);
    expect(publish).toHaveBeenCalledTimes(2);
    stop();
    vi.advanceTimersByTime(60 * 60_000);
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it('publishes nothing to compare when history is unavailable', () => {
    const publish = vi.fn();
    const stop = startBaselineJob({ read, status: 'unavailable' }, 30, publish);
    vi.advanceTimersByTime(15_000);
    expect(publish.mock.calls[0][0].baselines).toEqual([]);
    stop();
  });
});
