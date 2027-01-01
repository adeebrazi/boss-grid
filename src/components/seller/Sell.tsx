import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { report, supabase } from '../../lib/supabase';
import { EMPTY_DRAFT, savedDraft } from '../../lib/draft';
import type { Draft } from '../../lib/draft';
import { deleteFiles, publicPhoto } from '../../lib/photos';
import { saleState } from '../../lib/saleState';
import { isOpen } from '../../lib/orders';
import type { Order } from '../../lib/orders';
import ListingWizard from './ListingWizard';
import { ListingCard, ListingDetail } from './MyListings';
import type { Listing, Photo } from './MyListings';
import { SORTS } from '../../lib/sortListings';
import { ask } from '../../lib/ask';
import { SkeletonRows } from '../layout/Skeleton';

type Application = { id: number; status: string; reason: string | null };

const PER_PAGE = 15; // 3 rows of 5 on a wide screen

const text = (n: number | null) => (n === null ? '' : String(n));

const toDraft = (l: Listing, private_note: string): Draft => ({
  kind: l.kind, name: l.name, town_hall: l.town_hall ?? 0, xp: text(l.xp), war_stars: text(l.war_stars),
  clan_level: text(l.clan_level), clan_league: l.clan_league || 'Unranked', clan_members: text(l.clan_members),
  notes: l.notes, expected_price: text(l.expected_price), items: l.items, private_note, hero_levels: l.hero_levels ?? {}, gems: text(l.gems), capital_hall: text(l.capital_hall), war_wins: text(l.war_wins),
});

// `verified`: admins and super admins need no seller application.
// What is open is in the address: /sell/new, /sell/BG37DDE626 for one listing and /sell/BG37DDE626/edit to change it.
export default function Sell({ userId, verified = false }: { userId: string; verified?: boolean }) {
  const { token = '', step } = useParams();
  const navigate = useNavigate();
  const [application, setApplication] = useState<Application | null | undefined>(undefined);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loaded, setLoaded] = useState(false); // the listings with their orders and notes, too
  const [blank, setBlank] = useState(false); // a new listing starts empty, not with the saved draft
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('newest');
  const [orders, setOrders] = useState<Order[]>([]);
  const [notes, setNotes] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    if (!supabase) return;
    const apps = await supabase.from('seller_applications').select('id,status,reason').eq('user_id', userId).order('id', { ascending: false }).limit(1);
    if (!report(apps)) return setApplication(null);
    setApplication(apps.data?.[0] ?? null);
    const mine = await supabase.from('listings').select('*, photos(*)').eq('seller_id', userId).order('id', { ascending: false });
    if (report(mine)) setListings((mine.data ?? []) as Listing[]);
    const sales = await supabase.from('orders').select('*').eq('seller_id', userId);
    if (report(sales)) setOrders((sales.data ?? []) as Order[]);
    const own = await supabase.from('listing_notes').select('listing_id,note');
    if (report(own)) setNotes(Object.fromEntries((own.data ?? []).map((n) => [n.listing_id, n.note])));
    setLoaded(true);
  }, [userId]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  if (!supabase || application === undefined || (token && token !== 'new' && !loaded)) return <Shell><SkeletonRows count={2} /></Shell>;
  const db = supabase;

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const ok = report(
      await db.rpc('apply_seller', { p_display_name: f.get('name'), p_whatsapp: f.get('whatsapp'), p_country: f.get('country'), p_accept: true }),
      'Application sent.',
    );
    if (ok) void load();
  }

  async function removePhoto(photo: Photo) {
    if (!report(await db.rpc('delete_photo', { p_id: photo.id }), 'Photo deleted.')) return;
    if (await deleteFiles([photo])) toast.error('The photo is deleted, but its picture file could not be removed.');
    void load();
  }

  async function withdraw(id: number) {
    if (!(await ask({ title: 'Withdraw this listing?', message: 'It leaves the site but is not marked as sold. You can still delete it later.', confirm: 'Withdraw' }))) return;
    if (report(await db.rpc('withdraw_listing', { p_id: id }), 'Listing withdrawn.')) void load();
  }

  const show = (l: Listing) => navigate(`/sell/${l.token}`);
  const edit = (l: Listing) => navigate(`/sell/${l.token}/edit`);
  const create = (empty: boolean) => { setBlank(empty); void navigate('/sell/new'); };
  const stateOf = (l: Listing) => {
    const order = orders.find((o) => o.listing_id === l.id && o.status !== 'cancelled');
    return saleState(l, !!order && isOpen(order), order?.status === 'completed');
  };

  async function sold(id: number) {
    if (!(await ask({ title: 'Mark as sold?', message: 'The listing leaves the site. This cannot be undone.', confirm: 'Mark as sold' }))) return;
    if (report(await db.rpc('mark_sold', { p_id: id }), 'Marked as sold.')) void load();
  }

  async function remove(l: Listing) {
    if (!(await ask({ title: `Delete ${l.token}?`, message: 'The listing, its screenshots and its buyer chats are deleted for good. This cannot be undone.', confirm: 'Delete listing', danger: true }))) return;
    if (!report(await db.rpc('delete_listing', { p_id: l.id }), 'Listing deleted.')) return;
    void navigate('/sell', { replace: true });
    if (await deleteFiles(l.photos)) toast.error('The listing is deleted, but some picture files could not be removed.');
    void load();
  }

  async function setBanner(listing: number, photo: Photo) {
    if (report(await db.rpc('set_cover', { p_listing: listing, p_photo: photo.id }), 'Banner changed.')) void load();
  }

  async function addTag(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    const tag = new FormData(event.currentTarget).get('tag');
    if (report(await db.rpc('add_tag', { p_id: id, p_tag: tag }), 'Player tag saved. It stays hidden.')) void load();
  }

  async function saveNote(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    const note = new FormData(event.currentTarget).get('note');
    if (report(await db.rpc('set_note', { p_id: id, p_note: note }), 'Contact details saved.')) void load();
  }

  if (!verified && application?.status !== 'approved')
    return (
      <Shell narrow>
        {application?.status === 'pending' ? (
          <p className="notice">Your application is waiting for review.</p>
        ) : (
          <form className="card form" onSubmit={apply}>
            {application?.status === 'rejected' && <p className="notice">Your last application was rejected: {application.reason}. You may apply again.</p>}
            <label className="field"><span className="req">Display name</span><input className="input" name="name" required minLength={2} maxLength={40} /></label>
            <label className="field"><span className="req">Contact number (private, stored encrypted)</span><input className="input" name="whatsapp" type="tel" required /></label>
            <label className="field"><span className="req">Country</span><input className="input" name="country" required minLength={2} maxLength={60} /></label>
            <label className="check"><input type="checkbox" required /><span className="req">I accept the BOSS GRID rules.</span></label>
            <label className="check"><input type="checkbox" required /><span className="req">I understand Supercell's terms prohibit buying, selling and transferring accounts.</span></label>
            <label className="check"><input type="checkbox" required /><span className="req">I will never share passwords, OTPs or recovery codes.</span></label>
            <button className="btn btn-primary" type="submit">Apply to sell</button>
          </form>
        )}
      </Shell>
    );

  const draft = savedDraft();
  const selected = listings.find((l) => l.token === token);
  const editing = step === 'edit' && selected && stateOf(selected).sale === 'open' ? selected : null;
  if (token === 'new' || editing)
    return (
      <Shell narrow>
        <ListingWizard key={token} userId={userId} start={editing ? toDraft(editing, notes[editing.id] ?? '') : (!blank && draft) || EMPTY_DRAFT}
          editing={editing && { id: editing.id, photos: editing.photos.filter((p) => p.status !== 'rejected').map((p) => ({ id: p.id, category: p.category, url: p.public_path && publicPhoto(p.public_path) })) }}
          onClose={(changed) => { void navigate(editing ? `/sell/${token}` : '/sell', { replace: true }); if (changed) void load(); }} />
      </Shell>
    );

  if (selected)
    return (
      <Shell>
        <ListingDetail l={selected} {...stateOf(selected)} note={notes[selected.id] ?? ''} onBack={() => navigate('/sell')} onEdit={() => edit(selected)}
          onSold={() => sold(selected.id)} onWithdraw={() => withdraw(selected.id)} onDeletePhoto={removePhoto} onDelete={() => remove(selected)}
          onBanner={(p) => setBanner(selected.id, p)}
          onAddTag={(e) => addTag(e, selected.id)} onSaveNote={(e) => saveNote(e, selected.id)} />
      </Shell>
    );

  const pages = Math.ceil(listings.length / PER_PAGE);
  const current = Math.min(page, Math.max(pages, 1));
  const turn = (n: number) => { setPage(n); window.scrollTo(0, 0); };
  return (
    <Shell>
      <p className="notice">You are a verified seller. Messages from buyers are in <Link to="/chat">Chat</Link>, and agreed sales in <Link to="/orders">Orders</Link>.</p>
      <div className="actions flex-wrap">
        <button className="btn btn-primary" type="button" onClick={() => create(true)}>List an account or clan</button>
        {draft && (draft.name || draft.town_hall || draft.clan_level) && <button className="btn btn-ghost" type="button" onClick={() => create(false)}>Continue your draft</button>}
      </div>

      <div className="my-list-head">
        <h2>Your listings <small className="muted">{listings.length}</small></h2>
        {listings.length > 1 && (
          <label className="sort-by">Sort by
            <select className="input" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
              {Object.entries(SORTS).map(([key, s]) => <option key={key} value={key}>{s.label}</option>)}
            </select>
          </label>
        )}
      </div>
      {listings.length === 0 && <p className="muted">Nothing listed yet.</p>}
      <div className="my-grid">
        {[...listings].sort(SORTS[sort].by).slice((current - 1) * PER_PAGE, current * PER_PAGE).map((l) => (
          <ListingCard key={l.id} l={l} {...stateOf(l)} onOpen={() => show(l)} onEdit={() => edit(l)} onSold={() => sold(l.id)} onDelete={() => remove(l)} />
        ))}
      </div>
      {pages > 1 && (
        <nav className="pager" aria-label="Pages of your listings">
          <button className="btn btn-ghost btn-sm" type="button" disabled={current === 1} onClick={() => turn(current - 1)}>Previous</button>
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <button key={n} className={`btn btn-sm ${n === current ? 'btn-primary' : 'btn-ghost'}`} type="button" aria-current={n === current ? 'page' : undefined} onClick={() => turn(n)}>{n}</button>
          ))}
          <button className="btn btn-ghost btn-sm" type="button" disabled={current === pages} onClick={() => turn(current + 1)}>Next</button>
        </nav>
      )}
    </Shell>
  );
}

function Shell({ children, narrow }: { children: ReactNode; narrow?: boolean }) {
  return (
    <section className={narrow ? 'section sell narrow' : 'section sell'}>
      <div className="container">
        <h1>Sell an account or clan</h1>
        {children}
      </div>
    </section>
  );
}
