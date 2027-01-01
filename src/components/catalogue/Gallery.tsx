import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { smallPhoto } from '../../lib/photos';

// One picture at a time: swipe or use the arrows. Full screen opens over the same page.
// `below` adds controls for the picture on show.
export default function Gallery({ shots, name, below }: { shots: string[]; name: string; below?: (index: number) => React.ReactNode }) {
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const from = useRef<number | null>(null);
  const swiped = useRef(false);
  const index = Math.min(at, shots.length - 1); // a picture may have been deleted
  const step = (by: number) => setAt((index + by + shots.length) % shots.length);
  const many = shots.length > 1;
  const swipe = {
    onPointerDown: (e: React.PointerEvent) => { from.current = e.clientX; swiped.current = false; },
    onPointerUp: (e: React.PointerEvent) => {
      const moved = from.current === null ? 0 : e.clientX - from.current;
      from.current = null;
      if (!many || Math.abs(moved) < 40) return;
      swiped.current = true; // so the lift of the finger does not also count as a tap
      step(moved < 0 ? 1 : -1);
    },
  };
  const arrows = many && (
    <>
      <button className="gallery-arrow prev" type="button" aria-label="Previous screenshot" onClick={() => step(-1)}><ChevronLeft aria-hidden="true" /></button>
      <button className="gallery-arrow next" type="button" aria-label="Next screenshot" onClick={() => step(1)}><ChevronRight aria-hidden="true" /></button>
    </>
  );
  return (
    <div className="gallery">
      <div className="gallery-stage" {...swipe}>
        <button className="gallery-main" type="button" aria-label="Enlarge screenshot" onClick={() => !swiped.current && setOpen(true)}>
          <img src={shots[index]} alt={`Screenshot ${index + 1} of ${name}`} draggable={false} />
        </button>
        {arrows}
        <button className="gallery-full" type="button" onClick={() => setOpen(true)}><Maximize2 size={16} aria-hidden="true" /> Full screen</button>
        <span className="shot-count">{index + 1} / {shots.length}</span>
      </div>
      {below?.(index)}
      {many && (
        <div className="gallery-strip">
          {shots.map((src, i) => (
            <button key={src} type="button" aria-label={`Show screenshot ${i + 1}`} aria-current={i === index} onClick={() => setAt(i)}>
              <img src={smallPhoto(src)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      {open && (
        <dialog className="lightbox" aria-label="Screenshot preview" ref={(d) => { if (d && !d.open) d.showModal?.(); }}
          onClose={() => setOpen(false)}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); }}>
          <div className="gallery-stage" {...swipe}>
            <img src={shots[index]} alt={`Screenshot ${index + 1} of ${name}, enlarged`} draggable={false} />
            {arrows}
            <button className="gallery-full" type="button" aria-label="Close preview" onClick={() => setOpen(false)}><X aria-hidden="true" /> Close</button>
            <span className="shot-count">{index + 1} / {shots.length}</span>
          </div>
        </dialog>
      )}
    </div>
  );
}
