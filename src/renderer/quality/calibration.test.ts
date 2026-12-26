import { describe, expect, it } from 'vitest';
import { calibrateRefresh, percentile } from './calibration';

const times = (count: number, ms: number) => Array<number>(count).fill(ms);

describe('percentile', () => {
  it('uses the nearest rank and leaves the input alone', () => {
    const values = [30, 10, 20];
    expect(percentile(values, 0.95)).toBe(30);
    expect(percentile(values, 0.1)).toBe(10);
    expect(percentile(values, 0.5)).toBe(20);
    expect(values).toEqual([30, 10, 20]);
  });
});

describe('calibrateRefresh', () => {
  it.each([16.7, 33.3, 40, 41.7, 8.3])('accepts a steady %s ms display', (ms) => {
    expect(calibrateRefresh(times(20, ms))).toEqual({ refreshMs: ms });
  });

  it('ignores a couple of stalls', () => {
    expect(calibrateRefresh([...times(18, 16.7), 60, 60])).toEqual({ refreshMs: 16.7 });
  });

  it('rejects fewer than 10 intervals', () => {
    expect(calibrateRefresh(times(9, 16.7))).toEqual({ rejected: 'too-few-intervals' });
    expect(calibrateRefresh(times(10, 16.7))).toEqual({ refreshMs: 16.7 });
  });

  it('rejects a median more than 15% above the 10th percentile', () => {
    expect(calibrateRefresh([...times(5, 10), ...times(15, 11.6)])).toEqual({ rejected: 'uneven' });
    expect(calibrateRefresh([...times(5, 10), ...times(15, 11.4)])).toEqual({ refreshMs: 10 });
  });

  it('rejects results outside 4 to 42 ms', () => {
    expect(calibrateRefresh(times(20, 3.9))).toEqual({ rejected: 'out-of-range' });
    expect(calibrateRefresh(times(20, 42.1))).toEqual({ rejected: 'out-of-range' });
  });
});
