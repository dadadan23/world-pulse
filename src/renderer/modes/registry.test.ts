import { describe, expect, it } from 'vitest';
import { getMode, isModeId, MODES, RESERVED_HOTKEYS } from './registry';

describe('mode registry', () => {
  it('has unique ids and hotkeys', () => {
    expect(new Set(MODES.map((m) => m.id)).size).toBe(MODES.length);
    expect(new Set(MODES.map((m) => m.hotkey)).size).toBe(MODES.length);
  });

  it('avoids reserved keys', () => {
    for (const mode of MODES) expect(RESERVED_HOTKEYS).not.toContain(mode.hotkey);
  });

  it('declares performance metadata on every mode', () => {
    for (const mode of MODES) {
      expect(mode.costClass).toBeTruthy();
      expect(mode.liteBehaviour).toBeTruthy();
      expect(mode.ladderLevel).toBeTruthy();
    }
  });

  it('looks modes up by id', () => {
    expect(getMode('terminator')?.label).toBe('Terminator');
    expect(getMode('nope')).toBeUndefined();
    expect(isModeId('graticule')).toBe(true);
    expect(isModeId('nope')).toBe(false);
  });
});
