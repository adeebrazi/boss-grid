import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ArrowLeft, ExternalLink, Headset, ImagePlus, IndianRupee, /* Mail, WhatsApp off */ MoreVertical, Send, ShieldCheck, Store, X } from 'lucide-react';
// import { SUPPORT_EMAIL } from '../../lib/contact'; // WhatsApp off
import { clanPath, useCatalogue, useClans } from '../../lib/catalogue';
import { report, supabase } from '../../lib/supabase';
import { ask } from '../../lib/ask';
import { canWrite as mayWrite, PAUSE } from '../../lib/chatRules';
import { payoutOf, rupees } from '../../lib/orders';
import { toJpeg, uploadChatPhoto } from '../../lib/photos';
import { SkeletonRows } from '../layout/Skeleton';
import ChatPhoto from './ChatPhoto';
import { PayCard, SharePay } from './PayCard';
import type { Payment, Way } from './PayCard';

type Conversation = {
  id: number; user_id: string; listing_id: number | null; status: string; flagged: boolean; closed_at: string | null;
  user_unread: number; staff_unread: number; seller_unread: number; updated_at: string; team_invited: boolean;
  mediator_id?: string | null; mediator_name?: string | null;
};
type Message = {
  id: number; conversation_id: number; sender_id: string; from_staff: boolean; body: string; created_at: string;
  offer_amount?: number | null; offer_status?: 'pending' | 'accepted' | 'declined' | 'replaced' | null; image?: string | null;
  pay_via?: Way | null; pay_option_id?: string | null; pay_option_label?: string | null; pay_orders?: number[] | null;
};
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
// today: the time; otherwise the date
const when = (iso: string) => (sameDay(new Date(iso), new Date()) ? clock(iso) : new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }));
const day = (iso: string) => {
  const d = new Date(iso), y = new Date(Date.now() - 864e5);
  return sameDay(d, new Date()) ? 'Today' : sameDay(d, y) ? 'Yesterday' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
};
// WhatsApp off: what the team could drop into a chat with one tap. The chat now refuses contact details from everyone (supabase/052).
// const SHARE_WHATSAPP = 'WhatsApp the BOSS GRID team: +91 88895 55322 (https://wa.me/918889555322)';

const RULES = 'Keep it inside BOSS GRID: no phone numbers, email addresses, links, social handles, payment details, player tags, passwords or OTPs, in words or in pictures. Only the BOSS GRID team sends payment details. Direct deals are at your own risk.';
const TABS = ['all', 'buying', 'selling', 'support'] as const;
const FILTERS = ['open', 'unread', 'flagged'] as const; // staff press one to narrow a tab, and again to see all of it
type Filter = (typeof FILTERS)[number] | 'all';

// `staff` shows every chat, with moderation tools in those of other people; otherwise only chats the person takes part in.
// A chat about a listing is between one buyer and one seller; staff can read and close it, and a `superAdmin` can also reply in it.
// `archived` lists only the chats this person archived (their profile page); otherwise those are left out.
// Which chat is open is in the address, after `base`: its number, or "team" for this person's own chat with the BOSS GRID team.
export default function Chat({ userId, staff = false, superAdmin = false, listing, start: first = 'open', archived = false, base = '/chat' }: { userId: string; staff?: boolean; superAdmin?: boolean; listing?: string | null; start?: Filter; archived?: boolean; base?: string }) {
  const { id = '' } = useParams();
  const open = Number(id) || null;
  const team = id === 'team';
  const navigate = useNavigate();
  const [offering, setOffering] = useState(false);
  const [typed, setTyped] = useState(0); // the amount in the offer box
  // const draft = useRef<HTMLTextAreaElement>(null); // WhatsApp off
  const [wait, setWait] = useState(0); // seconds until the next message may go out; -1 while one is on its way
  const [photo, setPhoto] = useState<{ jpeg: Blob; url: string } | null>(null); // the picture that goes out with the next message
  const [stored, setStored] = useState<string | null>(null); // its name, once uploaded: a message sent again does not upload it again
  const [found, setFound] = useState<Conversation[] | null>(null); // null until they are loaded
  const chats = found ?? [];
  const [messages, setMessages] = useState<Message[]>([]);
  const [due, setDue] = useState<{ chat: number; payment: Payment | null } | null>(null); // what is left to pay in the open chat
  const [tab, setTab] = useState<(typeof TABS)[number]>('all');
  const [filter, setFilter] = useState<Filter>(first);
  const box = useRef<HTMLDivElement>(null);
  const [selling, setSelling] = useState<number[]>([]); // ids of this person's own listings
  const [kept, setKept] = useState<number[]>([]); // ids of chats this person archived
  const accounts = useCatalogue();
  const clans = useClans();
  // where the listing a chat is about can be opened; null once it is sold or taken down
  const listingLink = (id: number) => {
    const account = accounts.data?.profiles.find((p) => p.reference === `BG-${String(id).padStart(4, '0')}`);
    if (account) return { to: `/accounts/${account.token}`, label: `View account ${account.token}` };
    const clan = clans.data?.find((c) => c.id === id);
    return clan ? { to: clanPath(clan), label: `View clan ${clan.token ?? ''}`.trim() } : null;
  };

  const load = useCallback(async () => {
    if (!supabase) return;
    const [list, mine, archive] = await Promise.all([
      supabase.from('conversations').select('*').order('updated_at', { ascending: false }),
      supabase.from('listings').select('id').eq('seller_id', userId),
      supabase.from('chat_archive').select('conversation_id').eq('user_id', userId),
    ]);
    if (!report(list)) return;
    setKept(((archive.data ?? []) as { conversation_id: number }[]).map((a) => a.conversation_id));
    setSelling(((mine.data ?? []) as { id: number }[]).map((l) => l.id));
    setFound((list.data ?? []) as Conversation[]);
    if (open === null) return;
    const result = await supabase.from('messages').select('*').eq('conversation_id', open).order('id');
    if (!report(result)) return;
    const sent = (result.data ?? []) as Message[];
    setMessages(sent);
    if (staff || sent.some((m) => m.pay_via)) {
      const answer = await supabase.rpc('chat_payment', { p_id: open });
      if (!answer.error) setDue({ chat: open, payment: answer.data as Payment | null });
    }
    // whatever is on screen has been read, including replies that arrive while it is open
    await supabase.rpc('mark_read', { p_id: open });
  }, [open, userId, staff]);

  useEffect(() => {
    void Promise.resolve().then(load);
    // shortcut: polls every 5 s, switch to Supabase Realtime when chat gets busy.
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [load]);

  // a slow answer for the chat just left must not show under the one now open
  const shownMessages = messages.filter((m) => m.conversation_id === open);
  const payment = due?.chat === open ? due.payment : undefined;
  const list = useRef<HTMLOListElement>(null);
  const newest = shownMessages.at(-1)?.id;
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [newest, due?.chat]); // a payment card grows when its details arrive

  useEffect(() => {
    if (wait < 1) return;
    const tick = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(tick);
  }, [wait]);

  const preview = photo?.url;
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function choose(next: typeof photo) {
    setPhoto(next);
    setStored(null);
  }

  const [last, setLast] = useState(id);
  if (last !== id) { // another chat is open now: a picture or an offer for the last one must not go out in it
    setLast(id);
    choose(null);
    setOffering(false);
  }
  useEffect(() => {
    if (id) box.current?.scrollIntoView({ block: 'nearest' }); // the message box too, where the page has more above the chat
  }, [id]);

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      let jpeg = await toJpeg(file, 1600);
      if (jpeg.size > 1024 * 1024) jpeg = await toJpeg(file, 1000); // the store takes 1 MB at most
      choose({ jpeg, url: URL.createObjectURL(jpeg) });
    } catch {
      toast.error('Could not read that picture. Try a JPEG or PNG.');
    }
  }

  // this person's chat about a listing: the one they have open, or a new one
  async function askAbout(token: string) {
    const result = await supabase?.rpc('start_chat', { p_token: token });
    if (!result || !report(result)) return;
    await load(); // so that a new one is in the list
    void navigate(`${base}/${result.data as number}`);
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const form = event.currentTarget;
    setWait(-1);
    const image = photo && (stored ?? crypto.randomUUID());
    // shortcut: a picture uploaded for a message that is never sent stays in the store, where nobody can open it; clean up if that ever adds up.
    if (photo && !stored && !report(await uploadChatPhoto(image!, photo.jpeg))) return setWait(0);
    // without a number it goes to the team, and starts the chat with them (supabase/053)
    const result = await supabase.rpc('send_message', { p_id: open, p_body: new FormData(form).get('body'), ...(image && { p_image: image }) });
    const answered = report(result);
    setWait(answered ? PAUSE : 0); // a refused message counts in the database too; one that never got through does not
    if (answered && !result.data) {
      form.reset();
      choose(null);
    } else setStored(image);
    if (!answered) return;
    if (result.data) toast.error(`Not delivered. ${result.data as string}`);
    void load();
  }

  // Enter sends (nothing during the countdown), Shift+Enter starts a new line
  function enter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (!wait) event.currentTarget.form?.requestSubmit();
    }
  }

  /* WhatsApp off
  function share(text: string) {
    const box = draft.current;
    if (!box) return;
    box.value = box.value ? `${box.value}\n${text}` : text;
    box.focus();
  }
  */

  async function offer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || open === null) return;
    const form = event.currentTarget;
    const amount = Number(new FormData(form).get('amount'));
    if (!report(await supabase.rpc('make_offer', { p_id: open, p_amount: amount }), 'Offer sent.')) return;
    form.reset();
    setOffering(false);
    void load();
  }

  async function answer(message: number, accept: boolean) {
    if (supabase && report(await supabase.rpc('answer_offer', { p_message: message, p_accept: accept }))) void load();
  }

  async function moderate(close: boolean) {
    if (supabase && report(await supabase.rpc('moderate_chat', { p_id: open, p_close: close }))) void load();
  }

  async function invite() {
    if (!(await ask({ title: 'Invite the BOSS GRID team?', message: 'The team joins this chat, reads it and guides you both through payment and handover. You cannot remove them later.', confirm: 'Invite the team' }))) return;
    if (supabase && report(await supabase.rpc('invite_team', { p_id: open }), 'The BOSS GRID team is invited.')) void load();
  }

  async function close() {
    if (!(await ask({ title: 'Close this chat?', message: 'Nobody can write in it any more, unless the BOSS GRID team opens it again. It is deleted after 7 days unless you archive it or it has an order.', confirm: 'Close chat' }))) return;
    if (supabase && report(await supabase.rpc('close_chat', { p_id: open }), 'Chat closed.')) void load();
  }

  async function remove() {
    if (!(await ask({ title: 'Delete this chat now?', message: 'All its messages are gone for everyone in it. An order made from it stays. This cannot be undone.', confirm: 'Delete chat', danger: true }))) return;
    if (supabase && report(await supabase.rpc('delete_chat', { p_id: open }), 'Chat deleted.')) void navigate(base, { replace: true });
  }

  async function archive(on: boolean) {
    if (supabase && report(await supabase.rpc('archive_chat', { p_id: open, p_archive: on }), on ? 'Archived. Find it on your profile page.' : 'Moved back to your chats.')) void navigate(base);
  }

  const deletesOn = (c: Conversation) => c.closed_at && new Date(new Date(c.closed_at).getTime() + 7 * 864e5).toLocaleDateString('en-IN');
  // the same order as bg.in_chat: someone who takes part is the buyer or the seller there, and is the team only in other people's chats
  const takesPart = (c: Conversation) => c.user_id === userId || (c.listing_id !== null && selling.includes(c.listing_id));
  const asTeam = (c: Conversation) => staff && !takesPart(c);
  const unread = (c: Conversation) => (asTeam(c) ? c.staff_unread : c.user_id === userId ? c.user_unread : c.seller_unread);
  const shown = chats.filter((c) => {
    if (!staff) return takesPart(c) && kept.includes(c.id) === archived;
    return filter === 'all' || (filter === 'open' && c.status === 'open') || (filter === 'unread' && unread(c) > 0) || (filter === 'flagged' && c.flagged);
  });
  // Selling: about this person's own listing. Buying: about any other listing, so staff find other people's deals there. Support: with the team.
  const inTab = (c: Conversation, t: (typeof TABS)[number]) => t === 'all' || t === (!c.listing_id ? 'support' : c.user_id !== userId && selling.includes(c.listing_id) ? 'selling' : 'buying');
  const visible = shown.filter((c) => inTab(c, tab));
  // Their chat with the team moves to its own number as soon as there is one. Until then it is this blank one, which the first message makes real.
  const ticket = team ? chats.find((c) => c.user_id === userId && !c.listing_id && c.status === 'open') : undefined;
  const blank: Conversation = { id: 0, user_id: userId, listing_id: null, status: 'open', flagged: false, closed_at: null, user_unread: 0, staff_unread: 0, seller_unread: 0, updated_at: '', team_invited: false };
  const current = ticket ?? (team && found ? blank : chats.find((c) => c.id === open));
  const helping = !!current && asTeam(current);
  const canWrite = !!current && mayWrite(current, helping, superAdmin);
  const canOffer = canWrite && !helping && !!current.listing_id;
  const iSell = !helping && !!current?.listing_id && current.user_id !== userId;
  const sellerGets = (amount: number) => <small>The buyer pays this. You receive <strong>{rupees(payoutOf(amount))}</strong>.</small>;

  // what each chat is called in the list and its header
  const title = (c: Conversation) => {
    if (!c.listing_id) return asTeam(c) ? `Team chat #${c.id}` : 'BOSS GRID team';
    const found = listingLink(c.listing_id);
    return found ? found.label.replace(/^View account /, 'Account ').replace(/^View clan /, 'Clan ') : `Listing BG-${String(c.listing_id).padStart(4, '0')}`;
  };
  const role = (c: Conversation) => (!c.listing_id ? (asTeam(c) ? 'A member asked the team' : 'Help and questions') : asTeam(c) ? 'Buyer and seller' : c.user_id === userId ? 'You are buying' : 'You are selling');
  const avatar = (c: Conversation) => (
    <span className={`chat-avatar ${c.listing_id ? '' : 'team'}`} aria-hidden="true">{c.listing_id ? <Store size={18} /> : <Headset size={18} />}</span>
  );
  const link = current?.listing_id ? listingLink(current.listing_id) : null;

  return (
    <div className={`chat ${open || team ? 'is-open' : ''} ${archived ? 'archived' : ''}`} ref={box}>
      {ticket && <Navigate to={`${base}/${ticket.id}`} replace />}
      <aside className="chat-side">
        <div className="chat-tabs" role="group" aria-label="Kind of chat">
          {TABS.map((t) => {
            const fresh = t === 'all' ? 0 : shown.filter((c) => inTab(c, t) && unread(c) > 0).length; // chats with something new
            return (
              <button key={t} type="button" className={tab === t ? 'on' : undefined} aria-pressed={tab === t} onClick={() => setTab(t)}>
                {t}{fresh > 0 && <span className="chat-badge">{fresh}<span className="sr-only"> unread</span></span>}
              </button>
            );
          })}
        </div>
        {!archived && (
          <div className="chat-new">
            {staff && FILTERS.map((f) => (
              <button key={f} type="button" className={`chat-chip ${filter === f ? 'on' : ''}`} aria-pressed={filter === f} onClick={() => setFilter(filter === f ? 'all' : f)}>{f}</button>
            ))}
            {base === '/chat' && <Link className="btn btn-primary btn-sm" to="/chat/team"><Headset size={15} aria-hidden="true" /> Chat with the team</Link>}
            {listing && <button className="btn btn-ghost btn-sm" type="button" onClick={() => askAbout(listing)}>Ask about {listing}</button>}
          </div>
        )}
        <ul className="chat-list">
          {!found && <li><SkeletonRows /></li>}
          {found && visible.length === 0 && <li className="muted chat-empty">{archived ? 'No archived chats. Archive a chat to keep it here.' : 'No chats yet.'}</li>}
          {visible.map((c) => (
            <li key={c.id}>
              <Link to={`${base}/${c.id}`} className={`chat-item ${open === c.id ? 'on' : ''} ${unread(c) > 0 ? 'unread' : ''}`} aria-current={open === c.id ? 'page' : undefined}>
                {avatar(c)}
                <span className="chat-item-text">
                  <b>{title(c)}</b>
                  <small>{role(c)}{c.status === 'closed' ? ' · closed' : ''}{c.team_invited ? ' · team invited' : ''}{staff && c.flagged ? ' · flagged' : ''}</small>
                </span>
                <span className="chat-item-meta">
                  <small>{when(c.updated_at)}</small>
                  {unread(c) > 0 && <span className="chat-badge">{unread(c)}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>

      {!archived && <section className="chat-thread" aria-label="Messages">
        {!current ? (
          <div className="chat-blank">
            <Headset size={36} aria-hidden="true" />
            {!open && !team ? <p>Pick a chat{base === '/chat' && ', or start one with the team'}.</p>
              : !found ? <p role="status">Loading the chat…</p>
              : <><p>This chat was deleted, or it belongs to another account.</p><Link className="btn btn-ghost btn-sm" to={base}>See your chats</Link></>}
          </div>
        ) : (
          <>
            <header className="chat-head">
              <Link className="icon-btn chat-back" to={base} aria-label="Back to chats"><ArrowLeft size={18} /></Link>
              {avatar(current)}
              <div className="chat-head-text">
                <b>{title(current)}</b>
                <small>{role(current)}{current.id > 0 && !title(current).includes('#') && ` · chat\u00a0#${current.id}`}{current.status === 'closed' ? ' · closed' : ''}{current.team_invited ? (current.mediator_name ? ` · mediator: ${current.mediator_name}` : ' · team invited') : ''}</small>
              </div>
              {!helping && current.listing_id && current.status === 'open' && !current.team_invited && (
                <button className="btn btn-ghost btn-sm chat-invite" type="button" onClick={invite}><ShieldCheck aria-hidden="true" /> <span>Invite the BOSS GRID team</span></button>
              )}
              {link && <Link className="btn btn-ghost btn-sm chat-listing" to={link.to} target="_blank" rel="noopener" title="View listing"><ExternalLink aria-hidden="true" /> <span>View listing</span></Link>}
              {current.id > 0 && <details className="chat-menu">
                <summary className="icon-btn" aria-label="Chat options"><MoreVertical size={18} /></summary>
                <div className="chat-menu-list">
                  {!helping && current.status === 'open' && <button type="button" onClick={close}>Close chat</button>}
                  {!helping && <button type="button" onClick={() => archive(!kept.includes(current.id))}>{kept.includes(current.id) ? 'Unarchive' : 'Archive chat'}</button>}
                  {helping && <button type="button" onClick={() => moderate(true)}>Close chat</button>}
                  {staff && current.flagged && <button type="button" onClick={() => moderate(false)}>Clear flag</button>}
                  <button type="button" className="danger" onClick={remove}>Delete now</button>
                </div>
              </details>}
            </header>
            {current.listing_id !== null && !link && <p className="chat-note">Listing BG-{String(current.listing_id).padStart(4, '0')} is no longer on sale, so its page is closed.</p>}

            <ol className="bubbles" aria-live="polite" ref={list}>
              <li className="chat-rules"><ShieldCheck size={14} aria-hidden="true" /> {RULES}</li>
              {!current.id && <li className="chat-hint">Write your question below. The team answers here, and we email you if you miss it.</li>}
              {shownMessages.map((m, i) => {
                const prev = shownMessages[i - 1];
                const mine = m.sender_id === userId;
                const who = mine ? 'You' : m.from_staff ? 'BOSS GRID team' : !current.listing_id ? 'Member' : current.user_id === m.sender_id ? 'Buyer' : 'Seller';
                const newDay = !prev || !sameDay(new Date(prev.created_at), new Date(m.created_at));
                const sameSender = !newDay && prev?.sender_id === m.sender_id;
                return [
                  newDay && <li key={`d${m.id}`} className="chat-day"><span>{day(m.created_at)}</span></li>,
                  <li key={m.id} className={`bubble ${mine ? 'mine' : ''} ${m.from_staff && !mine ? 'staff' : ''} ${sameSender ? 'cont' : ''}`}>
                    {!sameSender && !mine && <small className="bubble-who">{who}</small>}
                    {m.offer_amount ? (
                      <span className="offer">
                        <small>Price offer</small>
                        <b>{rupees(m.offer_amount)}</b>
                        {iSell && (m.offer_status === 'pending' || m.offer_status === 'accepted') && sellerGets(m.offer_amount)}
                        <span className={`offer-status ${m.offer_status ?? ''}`}>{m.offer_status}</span>
                        {canOffer && m.offer_status === 'pending' && !mine && (
                          <span className="actions mt-2">
                            <button className="btn btn-primary btn-sm" type="button" onClick={() => answer(m.id, true)}>Accept</button>
                            <button className="btn btn-ghost btn-sm" type="button" onClick={() => answer(m.id, false)}>Decline</button>
                          </span>
                        )}
                      </span>
                    ) : m.pay_via ? (
                      <PayCard chat={current.id} via={m.pay_via} orders={m.pay_orders ?? []} payment={payment} payer={staff || current.user_id === userId} optionId={m.pay_option_id} optionLabel={m.pay_option_label} />
                    ) : (
                      <>
                        {m.image && <ChatPhoto name={m.image} />}
                        {m.image && !mine && !m.from_staff && !helping && <small className="photo-warning">Not from BOSS GRID. Never pay to a number or QR code in a picture.</small>}
                        {m.body && <span className="bubble-body">{m.body}</span>}
                      </>
                    )}
                    <time dateTime={m.created_at}>{clock(m.created_at)}</time>
                  </li>,
                ];
              })}
            </ol>

            {shownMessages.some((m) => m.offer_status === 'accepted') && (
              <p className="chat-note ok">Price agreed. The buyer pays for it in <Link to="/orders">your orders</Link>. BOSS GRID holds the money until the account is handed over.</p>
            )}

            {!canWrite ? (
              <p className="chat-note">{current.status === 'closed' ? `This chat is closed.${!helping && !kept.includes(current.id) && deletesOn(current) ? ` It will be deleted on ${deletesOn(current)} unless you archive it or it has an order.` : ''}` : 'A private chat between the buyer and the seller. You can read and close it.'}</p>
            ) : (
              <div className="chat-compose" key={helping || current.listing_id ? current.id : 'team'}> {/* what is typed stays with its chat */}
                {current.status === 'closed' && <small className="muted">This chat is closed. Your reply opens it again.</small>}
                {helping && payment && <SharePay chat={current.id} payment={payment} onSent={load} />}
                {/* WhatsApp off
                {helping && (
                  <div className="chat-share">
                    <button type="button" className="chat-chip" onClick={() => share(SHARE_WHATSAPP)}>+ WhatsApp number</button>
                    <button type="button" className="chat-chip" onClick={() => share(`Email us: ${SUPPORT_EMAIL}`)}><Mail size={13} aria-hidden="true" /> Email</button>
                  </div>
                )}
                */}
                {canOffer && offering && (
                  <form className="chat-offer" onSubmit={offer}>
                    <IndianRupee size={16} aria-hidden="true" />
                    <input className="input" name="amount" type="number" min={1} max={9999999} required autoFocus aria-label="Offer amount in rupees" placeholder="Your price offer" onChange={(e) => setTyped(Number(e.target.value))} />
                    <button className="btn btn-primary btn-sm" type="submit">Send offer</button>
                    <button className="btn btn-ghost btn-sm" type="button" onClick={() => setOffering(false)}>Cancel</button>
                  </form>
                )}
                {iSell && offering && <div role="status">{typed > 0 && sellerGets(typed)}</div>}
                {photo && (
                  <div className="chat-draft">
                    <img src={photo.url} alt="Picture to send" />
                    <button className="icon-btn" type="button" aria-label="Remove the picture" title="Remove the picture" onClick={() => choose(null)}><X size={16} aria-hidden="true" /></button>
                  </div>
                )}
                <form className="chat-send" onSubmit={send}>
                  {canOffer && !offering && (
                    <button className="icon-btn" type="button" aria-label="Make a price offer" title="Make a price offer" onClick={() => { setTyped(0); setOffering(true); }}><IndianRupee size={18} /></button>
                  )}
                  <label className="icon-btn" title="Add a picture">
                    <ImagePlus size={18} aria-hidden="true" /><span className="sr-only">Add a picture</span>
                    <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={pick} />
                  </label>
                  <textarea /* ref={draft} WhatsApp off */ className="input" name="body" aria-label="Message" placeholder="Write a message…" required={!photo} maxLength={1000} rows={1} onKeyDown={enter} />
                  <button className="chat-send-btn" type="submit" disabled={wait !== 0} aria-label={wait > 0 ? `Wait ${wait} s` : 'Send'}>{wait > 0 ? wait : <Send size={18} />}</button>
                </form>
              </div>
            )}
          </>
        )}
      </section>}
    </div>
  );
}
