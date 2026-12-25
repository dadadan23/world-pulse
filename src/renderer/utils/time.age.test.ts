import { describe, expect, it } from 'vitest';
import { formatAge } from './time';

describe('formatAge', () => {
  const now = 1_000_000_000;
  it.each([
    [null, '--'],
    [now - 41_000, '41s'],
    [now - 14 * 60_000, '14m'],
    [now - (2 * 3_600_000 + 14 * 60_000), '2h 14m'],
    [now - 3 * 3_600_000, '3h'],
    [now - 2 * 86_400_000, '2d'],
    [now + 5_000, '0s'],
  ])('formats %s as %s', (timestamp, expected) => {
    expect(formatAge(timestamp, now)).toBe(expected);
  });
});
