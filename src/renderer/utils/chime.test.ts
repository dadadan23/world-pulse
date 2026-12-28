import { describe, it, expect } from 'vitest';
import { shouldPlayChime } from './chime';

describe('shouldPlayChime', () => {
  it('returns false for an empty batch', () => {
    expect(shouldPlayChime([], { mutedEventTypes: [], severityThreshold: 7 })).toBe(false);
  });

  it('returns false when every event is below the severity threshold', () => {
    const events = [{ type: 'earthquake' as const, severity: 3 }];
    expect(shouldPlayChime(events, { mutedEventTypes: [], severityThreshold: 7 })).toBe(false);
  });

  it('returns true when an event meets the severity threshold', () => {
    const events = [{ type: 'earthquake' as const, severity: 7 }];
    expect(shouldPlayChime(events, { mutedEventTypes: [], severityThreshold: 7 })).toBe(true);
  });

  it('ignores high-severity events of a muted type', () => {
    const events = [{ type: 'earthquake' as const, severity: 9 }];
    expect(shouldPlayChime(events, { mutedEventTypes: ['earthquake'], severityThreshold: 7 })).toBe(
      false
    );
  });

  it('returns true if any event in a mixed batch qualifies', () => {
    const events = [
      { type: 'weather' as const, severity: 2 },
      { type: 'earthquake' as const, severity: 8 },
    ];
    expect(shouldPlayChime(events, { mutedEventTypes: [], severityThreshold: 7 })).toBe(true);
  });

  it('treats a missing severity as 0', () => {
    const events = [{ type: 'earthquake' as const }];
    expect(shouldPlayChime(events, { mutedEventTypes: [], severityThreshold: 0 })).toBe(true);
  });
});
