import { useEffect, useRef, useState } from 'react';

// Cloudflare's human check. The token is verified by Supabase (Attack Protection), never by this page.
const KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;
export const CAPTCHA = !!KEY;

declare global {
  interface Window {
    turnstile?: { render: (el: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void };
  }
}

let script: Promise<void> | undefined;
const load = () =>
  (script ??= new Promise<void>((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    tag.onload = () => resolve();
    tag.onerror = () => { script = undefined; tag.remove(); reject(); };
    document.head.append(tag);
  }));

// A token works once, so the form remounts this (with a new `key`) after every attempt.
export default function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!KEY) return;
    let id: string | undefined;
    let gone = false;
    load().then(() => {
      if (gone || !box.current) return;
      id = window.turnstile?.render(box.current, {
        sitekey: KEY,
        theme: document.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
        size: 'flexible',
        callback: onToken,
        'expired-callback': () => onToken(''),
        'error-callback': () => onToken(''),
      });
    }, () => setFailed(true));
    return () => { gone = true; onToken(''); if (id) window.turnstile?.remove(id); };
  }, [onToken]);
  if (!KEY) return null;
  return failed ? <p className="muted">The human check could not load. Turn off blockers and reload the page.</p> : <div ref={box} />;
}
