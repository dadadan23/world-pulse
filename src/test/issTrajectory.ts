import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { IssTrajectory } from '@shared/types';
import { parseTrajectory } from '../server/collectors/issTrajectory';

/** Lines of NASA's file of 2026-12-18 for 24 December, 02:00 to 15:28 UTC, with its header. */
export const ISS_FILE = readFileSync(
  path.join(process.cwd(), 'src/test/fixtures/iss-oem-2026-12-24.txt'),
  'utf8'
);
export const ISS_FILE_START = Date.UTC(2026, 11, 24, 2, 0);

export const issTrajectory = (): IssTrajectory => parseTrajectory(ISS_FILE);
