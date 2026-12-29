// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { validateEventPayload } from '@shared/types';
import { GdacsCollector } from './gdacs';

vi.mock('axios');

const NOW = Date.UTC(2026, 9, 27, 12);

/** Shape and values as published by GDACS, checked on 2026-12-28 (ADR-415). */
function feature(properties: Record<string, unknown> = {}, coordinates: unknown = [128.4, 24.1]) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties: {
      eventtype: 'TC',
      eventid: 1001338,
      episodeid: 30,
      eventname: 'CHAMPI-26',
      name: 'Tropical Cyclone CHAMPI-26',
      alertlevel: 'Red',
      episodealertlevel: 'Red',
      iscurrent: 'true',
      country: 'Philippines, Guam, Northern Mariana Islands, Japan, China, South Korea',
      fromdate: '2026-10-14T12:00:00',
      todate: '2026-10-27T06:00:00',
      datemodified: '2026-10-27T10:50:19',
      source: 'JTWC',
      severitydata: {
        severity: 296.2944,
        severitytext: 'Tropical Storm (maximum wind speed of 296 km/h)',
        severityunit: 'km/h',
      },
      ...properties,
    },
  };
}

const flood = (properties: Record<string, unknown> = {}) =>
  feature({
    eventtype: 'FL',
    eventid: 1104124,
    eventname: '',
    name: 'Flood in Nepal',
    country: 'Nepal',
    datemodified: '2026-10-25T06:51:33.9',
    severitydata: { severity: 0, severitytext: 'Magnitude 0 ', severityunit: '' },
    ...properties,
  });

const serve = (...features: unknown[]) =>
  vi.mocked(axios.get).mockResolvedValue({ data: { type: 'FeatureCollection', features } });

describe('GdacsCollector', () => {
  let cyclones: GdacsCollector;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.mocked(axios.get).mockReset();
    cyclones = new GdacsCollector('cyclone');
    return () => vi.useRealTimers();
  });

  it('reads a cyclone, with GDACS times as UTC', async () => {
    serve(feature());
    const [event, ...rest] = await cyclones.fetch();
    expect(rest).toEqual([]);
    expect(event).toEqual({
      id: 'gdacs-TC-1001338',
      type: 'cyclone',
      timestamp: Date.UTC(2026, 9, 27, 10, 50, 19),
      source: 'GDACS',
      location: {
        lat: 24.1,
        lon: 128.4,
        name: 'Philippines, Guam, Northern Mariana Islands and 3 more',
      },
      severity: 8,
      title: 'Cyclone CHAMPI',
      description: 'GDACS rates the expected humanitarian impact RED. Peak wind 296 km/h.',
      data: { name: 'Cyclone CHAMPI', alertLevel: 'red', ended: false, peakWind: 296 },
    });
    expect(validateEventPayload(event).valid).toBe(true);
  });

  it('reads a flood without its meaningless magnitude', async () => {
    serve(flood({ episodealertlevel: 'Orange' }));
    const [event] = await new GdacsCollector('flood').fetch();
    expect(event).toMatchObject({
      id: 'gdacs-FL-1104124',
      type: 'flood',
      timestamp: Date.UTC(2026, 9, 25, 6, 51, 33, 900),
      severity: 6,
      title: 'Flood in Nepal',
      data: { alertLevel: 'orange', ended: false },
    });
    expect(JSON.stringify(event)).not.toMatch(/magnitude/i);
  });

  it('asks for a year of one kind, and names no alert level', async () => {
    serve(feature());
    await cyclones.fetch();
    expect(vi.mocked(axios.get).mock.calls[0][1]?.params).toEqual({
      eventlist: 'TC',
      fromdate: '2025-10-27',
      todate: '2026-10-28',
    });
  });

  it('keeps only current events whose latest episode is Orange or Red', async () => {
    serve(
      feature({ eventid: 1, iscurrent: 'false' }),
      feature({ eventid: 2, episodealertlevel: 'Green' }),
      feature({ eventid: 3, eventtype: 'EQ' }),
      feature({ eventid: 4, iscurrent: true }),
      feature({ eventid: 5, episodealertlevel: 'Orange' })
    );
    const events = await cyclones.fetch();
    expect(events.map((e) => [e.id, e.severity])).toEqual([
      ['gdacs-TC-4', 8],
      ['gdacs-TC-5', 6],
    ]);
  });

  it('updates a cyclone in place, and uses the latest episode if one is listed twice', async () => {
    serve(feature());
    const [before] = await cyclones.fetch();
    serve(feature({ episodeid: 32 }, [130, 26]), feature({ episodeid: 31 }, [129, 25]));
    const after = await cyclones.fetch();
    expect(after).toHaveLength(1);
    expect(after[0].id).toBe(before.id);
    expect(after[0].location).toMatchObject({ lat: 26, lon: 130 });
  });

  it.each([
    ['is over', [feature({ iscurrent: 'false' })]],
    ['drops to Green', [feature({ episodealertlevel: 'Green' })]],
    ['is withdrawn', [feature({ eventid: 7, iscurrent: 'false' })]],
  ])('says once that an alert has ended when the event %s', async (_case, features) => {
    serve(feature());
    await cyclones.fetch();
    serve(...features);
    expect(await cyclones.fetch()).toMatchObject([
      {
        id: 'gdacs-TC-1001338',
        timestamp: NOW,
        severity: 2,
        title: 'Cyclone CHAMPI - ALERT ENDED',
        data: { ended: true },
      },
    ]);
    expect(await cyclones.fetch()).toEqual([]);
  });

  it('starts again when an ended alert returns', async () => {
    serve(feature());
    await cyclones.fetch();
    serve(feature({ episodealertlevel: 'Green' }));
    await cyclones.fetch();
    serve(feature());
    expect(await cyclones.fetch()).toMatchObject([{ severity: 8, data: { ended: false } }]);
  });

  it.each([
    ['nothing', ''],
    ['an error page', '<html></html>'],
    ['an empty list', { features: [] }],
    ['a broken list', { features: [null] }],
  ])('fails on %s, without ending the alerts it knows', async (_case, data) => {
    serve(feature());
    await cyclones.fetch();
    vi.mocked(axios.get).mockResolvedValue({ data });
    await expect(cyclones.fetch()).rejects.toThrow('Unrecognised or empty');
    serve(feature());
    expect(await cyclones.fetch()).toMatchObject([{ severity: 8 }]);
  });

  it.each([
    ['time', feature({ datemodified: '27 Oct 2026' })],
    ['position', feature({}, ['128', '24'])],
    ['latitude', feature({}, [24, 128])],
    ['id', feature({ eventid: undefined })],
  ])('fails when a serious event has no usable %s', async (_field, broken) => {
    serve(broken);
    await expect(cyclones.fetch()).rejects.toThrow('Unusable cyclone');
  });

  it('is not put off by an old event it can not read', async () => {
    serve(feature({ iscurrent: 'false', datemodified: null }), feature({ eventid: 2 }));
    expect(await cyclones.fetch()).toHaveLength(1);
  });

  it('leaves the wind out when there is none', async () => {
    serve(feature({ severitydata: null, country: '' }));
    const [event] = await cyclones.fetch();
    expect(event.data.peakWind).toBeNull();
    expect(event.description).not.toContain('wind');
    expect(event.location?.name).toBeUndefined();
  });
});
