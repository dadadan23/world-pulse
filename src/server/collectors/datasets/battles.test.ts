import { describe, it, expect } from 'vitest';
import { formatHistoricalDate } from '@renderer/utils/time';
import { BATTLES } from './battles';

describe('battle dates before the common era (#553)', () => {
  it.each([
    ['battle_thermopylae', '480 BC'],
    ['battle_marathon', '490 BC'],
  ])('%s reads %s', (id, expected) => {
    const battle = BATTLES.find((b) => b.id === id);
    expect(formatHistoricalDate(battle!.date)).toBe(expected);
  });
});
