import { describe, expect, it } from 'vitest';
import { calloutContent, formatCoordinates } from './calloutContent';
import type { Event, EventType } from '@shared/types';

function event(type: EventType, data: Record<string, unknown>, severity?: number): Event {
  return {
    id: 'a',
    timestamp: 0,
    type,
    source: 'test',
    location: { lat: 38.5, lon: -37 },
    severity,
    title: 'A title',
    data,
  };
}

describe('calloutContent', () => {
  it.each([
    ['earthquake', { magnitude: 5.14, depth: 10.4 }, 'M5.1', 'DEPTH 10 KM'],
    ['volcano', { volcanoName: 'Etna', alertLevel: 'watch' }, 'Etna', 'ALERT WATCH'],
    ['asteroid', { name: '2026 AB', missDistance: 1200000 }, '2026 AB', 'MISS 1,200,000 KM'],
    ['iss', { altitude: 419.6 }, 'A title', 'ALTITUDE 420 KM'],
    ['aurora', { kpIndex: 6, stormLevel: 'storm' }, 'KP 6', 'STORM'],
  ] as const)('reads %s data', (type, data, headline, detail) => {
    const content = calloutContent(event(type, data), '11:55 UTC // 4m ago');
    expect(content.headline).toBe(headline);
    expect(content.lines[0]).toBe(detail);
  });

  it.each(['weather', 'news', 'astronomy', 'planet', 'historical'] as const)(
    'falls back to the title for %s',
    (type) => {
      const content = calloutContent(event(type, {}), '11:55 UTC // 4m ago');
      expect(content.headline).toBe('A title');
      expect(content.kind).toBe(type.toUpperCase());
      expect(content.lines[0]).toBe('38.5N 37.0W');
      expect(content.lines[1]).toBe('11:55 UTC // 4M AGO');
    }
  );

  it('falls back to the title when a field is missing or the wrong type', () => {
    const content = calloutContent(event('earthquake', { magnitude: '5' }), 'now');
    expect(content.headline).toBe('A title');
    expect(content.lines).toHaveLength(2);
  });

  it.each([
    [undefined, 'cyan', 'INFO'],
    [3, 'cyan', 'NOMINAL // SEV 3'],
    [4, 'amber', 'ELEVATED // SEV 4'],
    [7.25, 'danger', 'CRITICAL // SEV 7.3'],
  ] as const)('states severity %s in words', (severity, tone, text) => {
    expect(calloutContent(event('news', {}, severity), 'now')).toMatchObject({
      tone,
      severity: text,
    });
  });

  it('formats southern and eastern coordinates', () => {
    expect(formatCoordinates(-12, 140.25)).toBe('12.0S 140.3E');
  });

  it('credits GDACS with the alert level of a cyclone or flood', () => {
    const storm = { name: 'Cyclone CHAMPI', alertLevel: 'red', ended: false, peakWind: 296 };
    const content = calloutContent(event('cyclone', storm, 8), 'Updated 28 DEC');
    expect(content).toMatchObject({ kind: 'DISASTER', headline: 'Cyclone CHAMPI', tone: 'danger' });
    expect(content.lines.slice(0, 2)).toEqual(['GDACS RED ALERT', 'PEAK WIND 296 KM/H']);
    expect(content.lines.at(-1)).toBe('UPDATED 28 DEC');

    const flood = { name: 'Flood in Nepal', alertLevel: 'orange', ended: true };
    expect(calloutContent(event('flood', flood, 2), 'now').lines[0]).toBe('GDACS ALERT ENDED');
  });
});
