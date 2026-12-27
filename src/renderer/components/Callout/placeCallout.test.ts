import { describe, expect, it } from 'vitest';
import { dockCallout, placeCallout, type Rect } from './placeCallout';

const size = { width: 208, height: 80 };
const view = { width: 1280, height: 720 };
const centre = { x: 640, y: 360 };

const overlaps = (a: Rect, b: Rect) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

describe('placeCallout', () => {
  it('puts the box up and to the right when there is room', () => {
    const placement = placeCallout(centre, size, view, [])!;
    expect(placement.box.left).toBeGreaterThan(centre.x);
    expect(placement.box.bottom).toBeLessThan(centre.y);
    expect(placement.line[0]).toEqual(centre);
    expect(placement.line[2].x).toBe(placement.box.left);
  });

  it.each([
    ['top right', { x: 1260, y: 20 }],
    ['top left', { x: 20, y: 20 }],
    ['bottom right', { x: 1260, y: 700 }],
    ['bottom left', { x: 20, y: 700 }],
  ])('stays on screen near the %s edge', (_, anchor) => {
    const { box } = placeCallout(anchor, size, view, [])!;
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(view.width);
    expect(box.bottom).toBeLessThanOrEqual(view.height);
  });

  it('moves away from a panel in the way', () => {
    const panel = { left: 660, top: 0, right: 1280, bottom: 360 };
    const placement = placeCallout(centre, size, view, [panel])!;
    expect(overlaps(placement.box, panel)).toBe(false);
  });

  it('finds room anywhere between two side columns', () => {
    const columns = [
      { left: 0, top: 0, right: 236, bottom: 720 },
      { left: 764, top: 0, right: 1024, bottom: 720 },
    ];
    for (let x = 240; x <= 760; x += 10) {
      const placement = placeCallout({ x, y: 360 }, size, { width: 1024, height: 720 }, columns);
      expect(placement, `anchor at x=${x}`).not.toBeNull();
      for (const column of columns) expect(overlaps(placement!.box, column)).toBe(false);
    }
  });

  it('keeps the current position while it still fits', () => {
    expect(placeCallout(centre, size, view, [], 2)!.slot).toBe(2);
  });

  it('fits a portrait screen', () => {
    const portrait = { width: 768, height: 1024 };
    const { box } = placeCallout({ x: 600, y: 500 }, size, portrait, [])!;
    expect(box.right).toBeLessThanOrEqual(portrait.width);
  });

  it('gives up when the event is off screen, covered, or nothing fits', () => {
    expect(placeCallout({ x: -5, y: 10 }, size, view, [])).toBeNull();
    const cover = { left: 600, top: 300, right: 700, bottom: 400 };
    expect(placeCallout(centre, size, view, [cover])).toBeNull();
    expect(placeCallout({ x: 50, y: 50 }, size, { width: 100, height: 100 }, [])).toBeNull();
  });
});

describe('dockCallout', () => {
  // 768x1024 with the header row, both widget bands, a two-row deck and the ticker.
  const portrait = { width: 768, height: 1024 };
  const panels = [
    { left: 20, top: 20, right: 290, bottom: 160 },
    { left: 508, top: 20, right: 748, bottom: 140 },
    { left: 0, top: 172, right: 768, bottom: 304 },
    { left: 20, top: 740, right: 748, bottom: 842 },
    { left: 0, top: 850, right: 768, bottom: 982 },
    { left: 0, top: 982, right: 768, bottom: 1024 },
  ];

  it.each([
    ['under the header band', { x: 384, y: 240 }],
    ['under the bottom band', { x: 384, y: 900 }],
    ['past the side of the screen', { x: 900, y: 500 }],
  ])('gives a free spot to an event %s', (_, anchor) => {
    expect(placeCallout(anchor, size, portrait, panels)).toBeNull();
    const box = dockCallout(size, portrait, panels)!;
    for (const panel of panels) expect(overlaps(box, panel)).toBe(false);
    expect(box.bottom).toBeLessThan(740);
    expect(box.left + size.width / 2).toBe(384);
  });

  it('still finds room with the baselines panel open', () => {
    const baselines = { left: 64, top: 600, right: 704, bottom: 724 };
    const box = dockCallout(size, portrait, [...panels, baselines])!;
    expect(box.top).toBeGreaterThan(304);
    expect(box.bottom).toBeLessThan(600);
  });

  it('gives up when the panels leave no room', () => {
    expect(dockCallout(size, portrait, [{ left: 0, top: 0, right: 768, bottom: 1024 }])).toBeNull();
    expect(dockCallout(size, { width: 200, height: 500 }, [])).toBeNull();
  });
});
