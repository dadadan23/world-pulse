import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPressMachine, PEEK_HOLD_MS } from './pressMachine';

describe('press machine', () => {
  const on = new Set<string>();
  const log: string[] = [];
  const create = () =>
    createPressMachine<string>({
      isOn: (id) => on.has(id),
      onTap: (id) => log.push(`tap ${id}`),
      onPeekStart: (id) => log.push(`peek ${id}`),
      onPeekEnd: (id) => log.push(`end ${id}`),
    });

  beforeEach(() => {
    vi.useFakeTimers();
    on.clear();
    log.length = 0;
  });
  afterEach(() => vi.useRealTimers());

  it('taps when released before the threshold', () => {
    const machine = create();
    machine.down('a', 'key');
    vi.advanceTimersByTime(PEEK_HOLD_MS - 1);
    machine.up('key');
    vi.advanceTimersByTime(PEEK_HOLD_MS);
    expect(log).toEqual(['tap a']);
  });

  it('previews on a hold and reverts on release without toggling', () => {
    const machine = create();
    machine.down('a', 'key');
    vi.advanceTimersByTime(PEEK_HOLD_MS);
    expect(log).toEqual(['peek a']);
    machine.up('key');
    expect(log).toEqual(['peek a', 'end a']);
  });

  it('treats a hold on a mode that is already on as a tap', () => {
    on.add('a');
    const machine = create();
    machine.down('a', 'key');
    vi.advanceTimersByTime(PEEK_HOLD_MS * 3);
    machine.up('key');
    expect(log).toEqual(['tap a']);
  });

  it('ignores key repeat, which must not restart the hold', () => {
    const machine = create();
    machine.down('a', 'key');
    vi.advanceTimersByTime(PEEK_HOLD_MS - 50);
    machine.down('a', 'key');
    vi.advanceTimersByTime(50);
    expect(log).toEqual(['peek a']);
  });

  it('keeps simultaneous presses apart', () => {
    const machine = create();
    machine.down('a', 'key 1');
    vi.advanceTimersByTime(PEEK_HOLD_MS);
    machine.down('b', 'key 2');
    machine.up('key 2');
    expect(log).toEqual(['peek a', 'tap b']);
    machine.up('key 1');
    expect(log.at(-1)).toBe('end a');
  });

  it('counts a key and a finger on the same mode as one press', () => {
    const machine = create();
    machine.down('a', 'key');
    machine.down('a', 'finger');
    machine.up('finger');
    machine.up('key');
    expect(log).toEqual(['tap a']);
  });

  it('cancels one press or all of them without toggling', () => {
    const machine = create();
    machine.down('a', 'key 1');
    machine.down('b', 'key 2');
    machine.cancel('key 1');
    vi.advanceTimersByTime(PEEK_HOLD_MS);
    expect(log).toEqual(['peek b']);
    machine.cancel();
    machine.up('key 2');
    expect(log).toEqual(['peek b', 'end b']);
  });
});
