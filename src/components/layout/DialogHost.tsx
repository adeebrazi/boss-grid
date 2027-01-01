import { AlertTriangle, HelpCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { attach } from '../../lib/ask';
import type { Ask } from '../../lib/ask';

type Open = Ask & { done: (answer: string | boolean | null) => void };

// The one place in-site confirmations appear (see lib/ask.ts). Escape or a click outside cancels.
export default function DialogHost() {
  const [open, setOpen] = useState<Open | null>(null);
  const [text, setText] = useState('');
  const main = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    attach((next) => { setText(next?.input?.value ?? ''); setOpen(next); });
    return () => attach(null);
  }, []);
  useEffect(() => {
    if (!open) return;
    const back = document.activeElement as HTMLElement | null;
    setTimeout(() => (open.input ? field.current : main.current)?.focus());
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') open.done(open.input ? null : false); };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); back?.focus?.(); };
  }, [open]);
  if (!open) return null;

  const cancel = () => open.done(open.input ? null : false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (open.input?.required && !text.trim()) return field.current?.focus();
    open.done(open.input ? text.trim() : true);
  };
  const Icon = open.danger ? AlertTriangle : HelpCircle;
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && open.cancel !== null) cancel(); }}>
      <form className={`card dialog${open.danger ? ' danger' : ''}`} role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" aria-describedby={open.message ? 'dialog-text' : undefined} onSubmit={submit}>
        <h2 id="dialog-title"><Icon aria-hidden="true" /> {open.title}</h2>
        {open.message && <p id="dialog-text">{open.message}</p>}
        {open.input && (
          <label className="field">
            <span className={open.input.required ? 'req' : undefined}>{open.input.label}</span>
            <input ref={field} className="input" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
          </label>
        )}
        <div className="dialog-actions">
          {open.cancel !== null && <button className="btn btn-ghost" type="button" onClick={cancel}>{open.cancel ?? 'Cancel'}</button>}
          <button ref={main} className={`btn ${open.danger ? 'btn-danger' : 'btn-primary'}`} type="submit" disabled={!!open.input?.required && !text.trim()}>{open.confirm ?? 'Yes'}</button>
        </div>
      </form>
    </div>
  );
}
