/** Unix ms of a NOAA time tag, or NaN. They are UTC, but not every product says so. */
export function parseNoaaTime(tag: unknown): number {
  if (typeof tag !== 'string') return NaN;
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(tag);
  return Date.parse(hasZone ? tag : `${tag.replace(' ', 'T')}Z`);
}
