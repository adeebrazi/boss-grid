// Square crop maths for the profile picture editor. The picture always covers the square view:
// zoom 1 fits its short side, and the offset (in view pixels, from the centre) is held inside the picture.
export type Crop = { zoom: number; x: number; y: number };

export const scaleFor = (w: number, h: number, view: number, zoom: number) => (view / Math.min(w, h)) * zoom;

export function clampCrop(w: number, h: number, view: number, c: Crop): Crop {
  const zoom = Math.min(4, Math.max(1, c.zoom));
  const s = scaleFor(w, h, view, zoom);
  const mx = (w * s - view) / 2, my = (h * s - view) / 2;
  return { zoom, x: Math.min(mx, Math.max(-mx, c.x)), y: Math.min(my, Math.max(-my, c.y)) };
}

// The part of the original picture inside the view, in picture pixels.
export function cropArea(w: number, h: number, view: number, c: Crop) {
  const s = scaleFor(w, h, view, c.zoom);
  const size = view / s;
  return { sx: (w * s / 2 - view / 2 - c.x) / s, sy: (h * s / 2 - view / 2 - c.y) / s, size };
}
