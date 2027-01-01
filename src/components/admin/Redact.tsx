import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { detectPrivate } from '../../lib/redact';

let lastClan = ''; // remembered while the page is open, never saved

type Props = { source: Blob; name: string; saveLabel: string; onSave: (hidden: Blob) => Promise<void> | void; onCancel: () => void };

// Hides names and tags automatically, lets the person drag extra black boxes, and hands back only the flattened copy.
export default function Redact({ source, name, saveLabel, onSave, onCancel }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const run = useRef(0);
  const [clan, setClan] = useState(lastClan);
  const [status, setStatus] = useState('Looking for names and tags…');
  const [busy, setBusy] = useState(true);

  const hide = useCallback(async (clanName: string) => {
    const mine = ++run.current;
    setBusy(true);
    setStatus('Looking for names and tags…');
    const image = await createImageBitmap(source);
    const el = canvas.current;
    if (!el || mine !== run.current) return;
    el.width = image.width;
    el.height = image.height;
    const ctx = el.getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    try {
      const boxes = await detectPrivate(source, [name, clanName]);
      if (mine !== run.current) return;
      boxes.forEach((b) => ctx.fillRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0));
      setStatus(boxes.length ? 'Hidden automatically. Check the picture and drag over anything missed.' : 'Nothing was found automatically. Drag over every name and tag yourself.');
    } catch {
      if (mine !== run.current) return;
      setStatus('Automatic hiding failed. Drag over every name and tag yourself.');
    }
    setBusy(false);
  }, [source, name]);

  useEffect(() => {
    const runs = run;
    void Promise.resolve().then(() => hide(lastClan));
    return () => {
      runs.current++;
    };
  }, [hide]);

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const el = e.currentTarget;
    const box = el.getBoundingClientRect();
    return { x: ((e.clientX - box.left) * el.width) / box.width, y: ((e.clientY - box.top) * el.height) / box.height };
  };

  function finish(e: PointerEvent<HTMLCanvasElement>) {
    if (!start.current) return;
    const to = point(e);
    e.currentTarget.getContext('2d')?.fillRect(start.current.x, start.current.y, to.x - start.current.x, to.y - start.current.y);
    start.current = null;
  }

  function save() {
    setBusy(true);
    canvas.current?.toBlob(async (blob) => {
      if (blob) await onSave(blob);
      setBusy(false);
    }, 'image/jpeg', 0.9);
  }

  return (
    <div className="card form redact">
      <p className="notice" role="status">{status}</p>
      <div className="inline-form">
        <input className="input" aria-label="Clan name to hide" placeholder="Clan name to hide (not saved)" value={clan} onChange={(e) => { setClan(e.target.value); lastClan = e.target.value; }} />
        <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => hide(clan)}>Hide again</button>
      </div>
      <canvas ref={canvas} className="w-full touch-none cursor-crosshair" onPointerDown={(e) => { start.current = point(e); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={finish} />
      <div className="actions">
        <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={save}>{saveLabel}</button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
