import type { AuroraEvent, SpaceWeather } from '@shared/types';
import { formatAge } from '../../../utils/time';

/** NOAA measures every minute and the server asks every 5, so older than this is an outage. */
export const STALE_AFTER_MS = 30 * 60_000;

/** Southward field at or beyond this lets a lot of solar wind energy in. */
const STRONG_SOUTH_NT = -5;

export type SpaceTone = 'cyan' | 'amber' | 'danger' | 'stale';

export interface Reading {
  value: string;
  /** What the value means in words, or why it can't be trusted. */
  note: string;
  tone: SpaceTone;
}

const NO_DATA: Reading = { value: '--', note: 'NO DATA', tone: 'stale' };

/** Replaces the meaning of an old reading with its age, so it never reads as current. */
function unlessStale(time: number, now: number, reading: Reading): Reading {
  if (now - time <= STALE_AFTER_MS) return reading;
  return { ...reading, note: `STALE · ${formatAge(time, now).toUpperCase()} OLD`, tone: 'stale' };
}

/** NOAA geomagnetic storm scale, from Kp 5. */
const STORMS = ['G1 MINOR STORM', 'G2 MODERATE STORM', 'G3 STRONG STORM', 'G4 SEVERE STORM'];

export function describeKp(aurora: AuroraEvent | undefined, now: number): Reading {
  const kp = aurora?.data.kpIndex;
  if (!aurora || kp === undefined || !Number.isFinite(kp)) return NO_DATA;
  const level = Math.floor(kp);
  let note = level >= 4 ? 'UNSETTLED' : 'QUIET';
  if (level >= 5) note = STORMS[level - 5] ?? 'G5 EXTREME STORM';
  const tone = level >= 7 ? 'danger' : level >= 4 ? 'amber' : 'cyan';
  return unlessStale(aurora.timestamp, now, { value: `KP ${level}`, note, tone });
}

export function describeSolarWind(wind: SpaceWeather['solarWind'], now: number): Reading {
  if (!wind) return NO_DATA;
  const { speed, time } = wind;
  const [note, tone]: [string, SpaceTone] =
    speed >= 700 ? ['VERY FAST', 'amber'] : speed >= 500 ? ['FAST', 'amber'] : ['NORMAL', 'cyan'];
  return unlessStale(time, now, { value: `${Math.round(speed)} KM/S`, note, tone });
}

export function describeBz(field: SpaceWeather['magneticField'], now: number): Reading {
  if (!field) return NO_DATA;
  const bz = Math.round(field.bz);
  const value = `${bz < 0 ? '−' : ''}${Math.abs(bz)} NT`;
  const note = bz < 0 ? 'SOUTHWARD' : bz > 0 ? 'NORTHWARD' : 'NEUTRAL';
  return unlessStale(field.time, now, {
    value,
    note,
    tone: bz <= STRONG_SOUTH_NT ? 'amber' : 'cyan',
  });
}

/** In years with an active sun the level sits at C without any flare, so C is not called one. */
const FLARES: Record<string, [string, SpaceTone]> = {
  C: ['ELEVATED', 'cyan'],
  M: ['MEDIUM FLARE', 'amber'],
  X: ['LARGE FLARE', 'danger'],
};

export function describeXray(xray: SpaceWeather['xray'], now: number): Reading {
  if (!xray) return NO_DATA;
  const [note, tone] = FLARES[xray.fluxClass[0]] ?? ['QUIET', 'cyan'];
  return unlessStale(xray.time, now, { value: xray.fluxClass, note, tone });
}
