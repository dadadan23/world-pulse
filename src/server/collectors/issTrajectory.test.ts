// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import type { IssTrajectory } from '@shared/types';
import { ISS_FILE, ISS_FILE_START } from '../../test/issTrajectory';
import { SOURCE_CATALOG } from '@renderer/sourceDirectory/sourceCatalog';
import { IssTrajectoryCollector, parseTrajectory } from './issTrajectory';

vi.mock('axios');

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = ISS_FILE_START + HOUR;
const MODIFIED = 'Fri, 18 Dec 2026 18:00:48 GMT';

const serve = (data: unknown, status = 200) =>
  vi
    .mocked(axios.get)
    .mockResolvedValue({ status, data, headers: { 'last-modified': MODIFIED } } as never);

describe('parseTrajectory', () => {
  it('reads the states and the date of the file as UTC', () => {
    const { states, publishedAt } = parseTrajectory(ISS_FILE);
    expect(publishedAt).toBe(Date.parse('2026-12-18T16:54:39.482Z'));
    expect(states[0][0]).toBe(ISS_FILE_START);
    expect(states[1][0] - states[0][0]).toBe(4 * MINUTE);
    expect(states.every((state) => state.length === 7)).toBe(true);
  });

  it('reads Windows line ends, which NASA uses', () => {
    expect(parseTrajectory(ISS_FILE.replace(/\n/g, '\r\n'))).toEqual(parseTrajectory(ISS_FILE));
  });

  it.each([
    ['another frame', ISS_FILE.replace('EME2000', 'ITRF2000')],
    ['another time system', ISS_FILE.replace('= UTC', '= TAI')],
    ['another object', ISS_FILE.replace('1998-067-A', '2021-035-A')],
    ['no creation date', ISS_FILE.replace(/CREATION_DATE.*\n/, '')],
    ['no states', ISS_FILE.replace(/^2026-.*\n/gm, '')],
    ['a cut-off line', `${ISS_FILE}2026-12-24T15:32:00.000 -3372.1`],
    ['a position in metres', `${ISS_FILE}2026-12-24T15:32:00.000 6790000 0 0 0 7.6 0`],
    ['states out of order', `${ISS_FILE}2026-12-24T03:00:00.000 6790 0 0 0 7.6 0`],
  ])('rejects a file with %s', (_name, text) => {
    expect(() => parseTrajectory(text)).toThrow();
  });

  it('keeps the later of two states for the same moment', () => {
    const [last] = ISS_FILE.trimEnd().split('\n').slice(-1);
    const [time] = last.split(' ');
    const { states } = parseTrajectory(`${ISS_FILE}${time} 6790 0 0 0 7.6 0`);
    expect(states[states.length - 1].slice(1)).toEqual([6790, 0, 0, 0, 7.6, 0]);
    expect(states[states.length - 2][0]).toBeLessThan(states[states.length - 1][0]);
  });
});

describe('IssTrajectoryCollector', () => {
  let sent: IssTrajectory[];
  let collector: IssTrajectoryCollector;

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.mocked(axios.get).mockReset();
    sent = [];
    collector = new IssTrajectoryCollector((trajectory) => sent.push(trajectory));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('sends the states from just before now, and no events', async () => {
    serve(ISS_FILE);
    expect(await collector.fetch()).toEqual([]);
    expect(sent).toHaveLength(1);
    expect(sent[0].states[0][0]).toBe(NOW - 8 * MINUTE);
  });

  it('sends no more than 48 hours', async () => {
    const [state] = ISS_FILE.split('\n').filter((line) => line.startsWith('2026-12-24T02:00'));
    const more = Array.from({ length: 80 }, (_, i) => {
      const time = new Date(ISS_FILE_START + (14 + i) * HOUR).toISOString().slice(0, 23);
      return state.replace(/^\S+/, time);
    });
    serve(`${ISS_FILE}${more.join('\n')}`);
    await collector.fetch();
    expect(sent[0].states[sent[0].states.length - 1][0]).toBe(NOW + 48 * HOUR);
  });

  it('downloads the file only when it changed, and moves the window along', async () => {
    serve(ISS_FILE);
    await collector.fetch();
    vi.setSystemTime(NOW + 6 * HOUR);
    serve('', 304);
    await collector.fetch();
    expect(vi.mocked(axios.get).mock.calls[1][1]?.headers).toEqual({
      'If-Modified-Since': MODIFIED,
    });
    expect(sent[1].states[0][0]).toBe(NOW + 6 * HOUR - 8 * MINUTE);
  });

  it('asks for the whole file again after an unusable one', async () => {
    serve(ISS_FILE.replace('EME2000', 'ITRF2000'));
    await expect(collector.fetch()).rejects.toThrow('REF_FRAME');
    serve(ISS_FILE);
    await collector.fetch();
    expect(vi.mocked(axios.get).mock.calls[1][1]?.headers).toEqual({});
    expect(sent).toHaveLength(1);
  });

  it('keeps sending from the last file while NASA is down, at the normal pace', async () => {
    serve(ISS_FILE);
    await collector.fetch();
    vi.mocked(axios.get).mockRejectedValue(new Error('503'));
    vi.setSystemTime(NOW + 10 * MINUTE);
    await expect(collector.fetch()).rejects.toThrow('503');
    expect(sent).toHaveLength(1);
    vi.setSystemTime(NOW + 6 * HOUR);
    await expect(collector.fetch()).rejects.toThrow('503');
    expect(sent).toHaveLength(2);
  });

  it('fails, so that the source shows it, once the file has run out', async () => {
    serve(ISS_FILE);
    vi.setSystemTime(NOW + 24 * HOUR);
    await expect(collector.fetch()).rejects.toThrow('run out');
    expect(sent).toHaveLength(0);
  });

  it('has the name that the source list looks for', () => {
    expect(SOURCE_CATALOG.map((source) => source.collectorName)).toContain(collector.name);
  });
});
