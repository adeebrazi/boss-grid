import { Headset, Mail, MessageCircle, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { SUPPORT_EMAIL } from '../../lib/contact';
// import { SUPPORT_WHATSAPP } from '../../lib/contact'; // WhatsApp off

/* WhatsApp off
// WhatsApp's mark is not in lucide; a plain inline copy keeps it recognisable.
export const WhatsApp = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4a.5.5 0 0 0 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3Z" /></svg>
);
*/

// Floating contact button on every page: the headset opens chat and email.
export default function SupportButton() {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', away);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', away); };
  }, [open]);
  // the chats there have their own send button where these would sit
  if (/^\/(chat|admin)/.test(pathname)) return null;
  const close = () => setOpen(false);
  return (
    <div className="support-fab" ref={box}>
      {open && (
        <div className="support-panel" role="menu" aria-label="Contact us">
          <Link className="support-icon" to="/chat/team" onClick={close} role="menuitem" aria-label="Chat with the team" title="Chat with the team"><MessageCircle size={22} aria-hidden="true" /></Link>
          <a className="support-icon" href={`mailto:${SUPPORT_EMAIL}`} onClick={close} role="menuitem" aria-label={`Email ${SUPPORT_EMAIL}`} title={SUPPORT_EMAIL}><Mail size={22} aria-hidden="true" /></a>
        </div>
      )}
      {/* WhatsApp off
      <a className="support-icon support-wa" href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp us" title="WhatsApp us"><WhatsApp /></a>
      */}
      <button className="support-icon support-toggle" type="button" aria-expanded={open} aria-label={open ? 'Close contact options' : 'Contact us'} title="Contact us" onClick={() => setOpen((o) => !o)}>
        {open ? <X size={22} aria-hidden="true" /> : <Headset size={22} aria-hidden="true" />}
      </button>
    </div>
  );
}
