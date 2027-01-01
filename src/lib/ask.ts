// In-site replacements for the browser's confirm, prompt and alert. <DialogHost /> (in App) shows them.
export type Ask = {
  title: string;
  message?: string;
  confirm?: string; // the main button, such as "Delete listing"
  cancel?: string | null; // null: no cancel button (a plain notice)
  danger?: boolean; // red main button, for things that cannot be undone
  input?: { label: string; required?: boolean; value?: string }; // asks for a line of text
};
type Open = Ask & { done: (answer: string | boolean | null) => void };

let show: ((open: Open | null) => void) | null = null;
export const attach = (fn: typeof show) => { show = fn; };

function open(ask: Ask): Promise<string | boolean | null> {
  // shortcut: without the host (outside the app) nothing can be asked, so the answer is "no"
  if (!show) return Promise.resolve(ask.input ? null : false);
  return new Promise((done) => show!({ ...ask, done: (answer) => { show?.(null); done(answer); } }));
}

// true when they press the main button
export const ask = (q: Ask) => open(q).then((a) => a === true);
// the text they typed, or null when they cancel
export const askText = (q: Ask & { input: NonNullable<Ask['input']> }) => open(q).then((a) => (typeof a === 'string' ? a : null));
// a notice with one OK button
export const tell = (title: string, message?: string) => open({ title, message, confirm: 'OK', cancel: null }).then(() => undefined);
