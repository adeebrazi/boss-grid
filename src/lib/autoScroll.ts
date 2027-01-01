import { useEffect, useRef } from 'react';

// A row that moves sideways by itself but is a normal scroll box: swipe, wheel, scroll bar or mouse drag all work,
// and the row waits 3 s after the user lets go. The row holds two copies of its items, so half its width is one loop.
// It only moves while it is wider than its box (the phone layout of the collection is a grid on wide screens).
export function useAutoScroll<T extends HTMLElement>(secs: number, reverse = false) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let waitUntil = 0;
    let hover = false;
    let drag: { x: number; left: number } | null = null;
    let pos = el.scrollLeft;
    let last = performance.now();
    let frame = 0;
    const hold = () => { waitUntil = performance.now() + 3000; };
    const wrap = () => {
      const half = el.scrollWidth / 2;
      if (el.scrollLeft >= half) el.scrollLeft -= half;
      else if (el.scrollLeft <= 0) el.scrollLeft += half;
    };
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100) / 1000;
      last = now;
      const half = el.scrollWidth / 2;
      if (el.scrollWidth > el.clientWidth + 1 && !hover && !drag && now > waitUntil) {
        if (Math.abs(el.scrollLeft - pos) > 2) pos = el.scrollLeft; // the user moved it
        pos += (reverse ? -1 : 1) * (half / secs) * dt;
        if (pos >= half) pos -= half;
        if (pos <= 0) pos += half;
        el.scrollLeft = pos;
      }
      frame = requestAnimationFrame(tick);
    };
    const down = (e: PointerEvent) => {
      hold();
      if (e.pointerType !== 'mouse' || e.button !== 0) return; // fingers scroll the box natively
      drag = { x: e.clientX, left: el.scrollLeft };
      el.setPointerCapture(e.pointerId);
      el.classList.add('dragging');
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      el.scrollLeft = drag.left - (e.clientX - drag.x);
      if (el.scrollLeft >= el.scrollWidth / 2 || el.scrollLeft <= 0) { wrap(); drag = { x: e.clientX, left: el.scrollLeft }; }
    };
    const up = () => { if (drag) { drag = null; el.classList.remove('dragging'); } hold(); };
    const enter = (e: PointerEvent) => { if (e.pointerType === 'mouse') hover = true; };
    const leave = () => { hover = false; };
    const onScroll = () => { if (!drag) wrap(); };
    const on: [string, EventListener][] = [
      ['pointerdown', down as EventListener], ['pointermove', move as EventListener], ['pointerup', up], ['pointercancel', up],
      ['pointerenter', enter as EventListener], ['pointerleave', leave], ['wheel', hold], ['touchstart', hold], ['touchend', hold],
      ['focusin', hold], ['scroll', onScroll],
    ];
    on.forEach(([type, fn]) => el.addEventListener(type, fn, { passive: true }));
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      on.forEach(([type, fn]) => el.removeEventListener(type, fn));
    };
  }, [secs, reverse]);
  return ref;
}
