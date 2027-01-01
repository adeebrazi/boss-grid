// WhatsApp support is switched off for now (26 Dec 2026): people talk in the chat on this website. To bring it back,
// uncomment every line marked "WhatsApp off" (git grep "WhatsApp off"), put WhatsApp back into the sentences next to them,
// and add "telephone":"+91-8889555322" to contactPoint in index.html.

// Where the Open button on the seller's own contact details goes: a web link or an email.
export function contactLink(text: string): string | null {
  const web = text.match(/https?:\/\/\S+/i);
  if (web) return web[0];
  const email = text.match(/[^\s@,;:<>]+@[^\s@,;<>]+\.[a-z]{2,}/i);
  if (email) return `mailto:${email[0]}`;
  /* WhatsApp off: a phone number opened a WhatsApp chat
  for (const [found] of text.matchAll(/\+?\d[\d ()-]{8,}\d/g)) {
    const digits = found.replace(/\D/g, '');
    // a plain 10-digit number is taken to be Indian
    if (digits.length >= 10 && digits.length <= 15) return `https://wa.me/${digits.length === 10 ? '91' : ''}${digits}`;
  }
  */
  return null;
}

// The BOSS GRID support desk, shown in the floating Help button and on the Support page.
export const SUPPORT_EMAIL = 'support@bossgrid.in';
// WhatsApp off
// export const SUPPORT_WHATSAPP = `https://wa.me/918889555322?text=${encodeURIComponent('Hi BOSS GRID, I need help.')}`;
