/** Reads docs/measures/results.json: outcomes that only people or real hardware can produce. */
import { readFileSync } from 'node:fs';

export const RECORDED_MEASURES = [
  'first-impression',
  'glance',
  'frame-rate',
  'unattended-run',
  'alert-load',
] as const;
export type RecordedMeasure = (typeof RECORDED_MEASURES)[number];

export interface RecordedResult {
  measure: RecordedMeasure;
  /** The app version that was tested, e.g. `0.4.0`. */
  version: string;
  /** `YYYY-MM-DD` */
  date: string;
  passed: boolean;
  /** What was done and seen: people, device, distance, duration. */
  note: string;
}

export function parseResults(json: string): RecordedResult[] {
  const entries: unknown = JSON.parse(json);
  if (!Array.isArray(entries)) throw new Error('results.json must be a list');
  return entries.map((entry: Partial<Record<keyof RecordedResult, unknown>> | null, i) => {
    const valid =
      entry !== null &&
      RECORDED_MEASURES.includes(entry.measure as RecordedMeasure) &&
      typeof entry.version === 'string' &&
      /^\d+\.\d+\.\d+/.test(entry.version) &&
      typeof entry.date === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
      typeof entry.passed === 'boolean' &&
      typeof entry.note === 'string' &&
      entry.note.trim() !== '';
    if (!valid) throw new Error(`Entry ${i + 1} of results.json is not a valid result`);
    return entry as unknown as RecordedResult;
  });
}

export const readResults = (file: string) => parseResults(readFileSync(file, 'utf8'));
