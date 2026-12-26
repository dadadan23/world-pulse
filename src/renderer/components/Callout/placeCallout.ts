/** Where the callout box goes, given the event's screen position and what it must not cover. */

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Placement {
  /** Which candidate was used; pass it back so the box does not jump between equals. */
  slot: number;
  box: Rect;
  /** Leader line from the event: anchor, elbow, then the near edge of the box. */
  line: [Point, Point, Point];
}

const EDGE_MARGIN = 8;
/** Horizontal run of the leader line between the elbow and the box. */
const SHELF = 20;
const REACH = [56, 96, 140];

/** [horizontal, vertical] direction from the event, in order of preference. */
const DIRECTIONS: [1 | -1, 1 | -1][] = [
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1],
];

const DIAGONAL_SLOTS = REACH.length * DIRECTIONS.length;
/** Straight above or below, for when there is no room to either side. */
const VERTICAL_SLOTS = REACH.length * 2;

function overlaps(a: Rect, b: Rect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function candidate(
  slot: number,
  anchor: Point,
  size: { width: number; height: number }
): Placement {
  if (slot >= DIAGONAL_SLOTS) return verticalCandidate(slot, anchor, size);
  const [dx, dy] = DIRECTIONS[slot % DIRECTIONS.length];
  const reach = REACH[Math.floor(slot / DIRECTIONS.length)];
  const elbow = { x: anchor.x + dx * reach, y: anchor.y + dy * reach };
  const end = { x: elbow.x + dx * SHELF, y: elbow.y };
  const left = dx > 0 ? end.x : end.x - size.width;
  const top = end.y - size.height / 2;
  return {
    slot,
    box: { left, top, right: left + size.width, bottom: top + size.height },
    line: [anchor, elbow, end],
  };
}

function verticalCandidate(
  slot: number,
  anchor: Point,
  size: { width: number; height: number }
): Placement {
  const index = slot - DIAGONAL_SLOTS;
  const dy = index % 2 === 0 ? -1 : 1;
  const end = { x: anchor.x, y: anchor.y + dy * REACH[Math.floor(index / 2)] };
  const left = anchor.x - size.width / 2;
  const top = dy < 0 ? end.y - size.height : end.y;
  return {
    slot,
    box: { left, top, right: left + size.width, bottom: top + size.height },
    line: [anchor, end, end],
  };
}

/**
 * The first position that stays on screen and clear of every obstacle, preferring the one in
 * use. Null when the event is off screen or covered, or nothing fits.
 */
export function placeCallout(
  anchor: Point,
  size: { width: number; height: number },
  view: { width: number; height: number },
  obstacles: readonly Rect[],
  previousSlot?: number
): Placement | null {
  const point = { left: anchor.x, top: anchor.y, right: anchor.x, bottom: anchor.y };
  if (anchor.x < 0 || anchor.y < 0 || anchor.x > view.width || anchor.y > view.height) return null;
  if (obstacles.some((o) => overlaps(point, o))) return null;

  const fits = ({ box }: Placement) =>
    box.left >= EDGE_MARGIN &&
    box.top >= EDGE_MARGIN &&
    box.right <= view.width - EDGE_MARGIN &&
    box.bottom <= view.height - EDGE_MARGIN &&
    !obstacles.some((o) => overlaps(box, o));

  const slots = Array.from({ length: DIAGONAL_SLOTS + VERTICAL_SLOTS }, (_, i) => i);
  if (previousSlot !== undefined) slots.unshift(previousSlot);
  for (const slot of slots) {
    const placement = candidate(slot, anchor, size);
    if (fits(placement)) return placement;
  }
  return null;
}
