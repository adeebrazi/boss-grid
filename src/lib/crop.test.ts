import { describe, expect, it } from 'vitest';
import { clampCrop, cropArea } from './crop';

describe('profile picture crop', () => {
  it('takes the centre square at zoom 1', () => {
    expect(cropArea(1000, 500, 250, { zoom: 1, x: 0, y: 0 })).toEqual({ sx: 250, sy: 0, size: 500 });
  });
  it('takes a smaller square when zoomed in, and follows the drag', () => {
    const a = cropArea(1000, 1000, 250, { zoom: 2, x: 50, y: -25 });
    expect(a.size).toBe(500);
    expect(a.sx).toBe(150); // dragged right: more of the left side shows
    expect(a.sy).toBe(300);
  });
  it('never lets the picture leave the square, and keeps zoom between 1 and 4', () => {
    expect(clampCrop(1000, 500, 250, { zoom: 1, x: 999, y: 50 })).toEqual({ zoom: 1, x: 125, y: 0 });
    expect(clampCrop(800, 800, 250, { zoom: 9, x: 0, y: 0 }).zoom).toBe(4);
    const edge = clampCrop(1000, 500, 250, { zoom: 1, x: 999, y: 0 });
    expect(cropArea(1000, 500, 250, edge).sx).toBe(0);
  });
});
