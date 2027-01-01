import { Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { clampCrop, cropArea, scaleFor } from '../../lib/crop';
import type { Crop } from '../../lib/crop';

const VIEW = 280; // the square on screen, in CSS pixels
const OUT = 512; // the saved picture

// Move and zoom a picture inside a round frame, then save the square as a 512 px JPEG.
export default function AvatarCrop({ file, image, onCancel, onSave }: { file: File; image: ImageBitmap; onCancel: () => void; onSave: (jpeg: Blob) => void }) {
  const [crop, setCrop] = useState<Crop>({ zoom: 1, x: 0, y: 0 });
  const src = useMemo(() => URL.createObjectURL(file), [file]);
  const drag = useRef<{ x: number; y: number; from: Crop } | null>(null);
  const { width: w, height: h } = image;
  const set = (c: Crop) => setCrop(clampCrop(w, h, VIEW, c));

  useEffect(() => () => URL.revokeObjectURL(src), [src]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onCancel]);

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, from: crop };
  }
  function move(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (d) set({ ...d.from, x: d.from.x + e.clientX - d.x, y: d.from.y + e.clientY - d.y });
  }
  const zoomTo = (zoom: number) => set({ ...crop, zoom: Math.round(zoom * 100) / 100 });

  function save() {
    const { sx, sy, size } = cropArea(w, h, VIEW, crop);
    const canvas = document.createElement('canvas');
    canvas.width = OUT; canvas.height = OUT;
    canvas.getContext('2d')!.drawImage(image, sx, sy, size, size, 0, 0, OUT, OUT);
    canvas.toBlob((b) => b && onSave(b), 'image/jpeg', 0.9);
  }

  const s = scaleFor(w, h, VIEW, crop.zoom);
  return (
    <div className="dialog-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="card dialog crop-dialog" role="dialog" aria-modal="true" aria-label="Adjust your profile picture">
        <h2>Adjust your picture</h2>
        <p className="muted">Drag to move it. Zoom with the slider or your mouse wheel.</p>
        <div className="crop-view" style={{ width: VIEW, height: VIEW }} onPointerDown={down} onPointerMove={move} onPointerUp={() => (drag.current = null)}
          onWheel={(e) => zoomTo(crop.zoom - e.deltaY / 500)}>
          <img src={src} alt="" draggable={false} style={{ width: w * s, height: h * s, transform: `translate(calc(-50% + ${crop.x}px), calc(-50% + ${crop.y}px))` }} />
          <span className="crop-ring" aria-hidden="true" />
        </div>
        <div className="crop-zoom">
          <button className="icon-btn" type="button" aria-label="Zoom out" onClick={() => zoomTo(crop.zoom - 0.25)}><Minus size={16} aria-hidden="true" /></button>
          <input type="range" min={1} max={4} step={0.01} value={crop.zoom} aria-label="Zoom" onChange={(e) => zoomTo(Number(e.target.value))} />
          <button className="icon-btn" type="button" aria-label="Zoom in" onClick={() => zoomTo(crop.zoom + 0.25)}><Plus size={16} aria-hidden="true" /></button>
        </div>
        <div className="actions">
          <button className="btn btn-ghost" type="button" onClick={onCancel}>Cancel</button>
          <button className="btn btn-primary" type="button" onClick={save}>Save picture</button>
        </div>
      </div>
    </div>
  );
}
