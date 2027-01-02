import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { ask, askText, tell } from '../../lib/ask';
import { isAdmin, report, supabase } from '../../lib/supabase';
import type { Role } from '../../lib/supabase';
import Orders from '../orders/Orders';
import { reference } from '../../lib/listing';
import { isOpen } from '../../lib/orders';
import type { Order } from '../../lib/orders';
import ListingReview from './ListingReview';
import type { Listing, Photo } from './ListingReview';
import PaymentSettings from './PaymentSettings';
import ReviewPhoto from './ReviewPhoto';
import Users from './Users';
import { deletePublic, publishWaiting } from '../../lib/photos';

type Row = Record<string, string | number | boolean | null>;
const HIDDEN = 'Super admin only'; // contact numbers are for super admins for now
type Data = { applications: Row[]; listings: Listing[]; users: Row[]; unread: number; openOrders: number };

const EMPTY: Data = { applications: [], listings: [], users: [], unread: 0, openOrders: 0 };
const NEXT: Record<string, string[]> = {
  listing_approved: ['availability_confirmed'],
  availability_confirmed: ['listing_approved'],
  withheld: ['submitted'],
};
const ADMIN_ONLY = ['listing_approved', 'availability_confirmed', 'rejected', 'withheld'];
const isLive = (l: Listing) => l.status === 'listing_approved' || l.status === 'availability_confirmed';
const GROUPS: Record<string, (l: Listing) => boolean> = {
  all: () => true,
  'to check': (l) => isLive(l) && !(l.evidence_ok && l.ownership_ok),
  live: isLive,
  'with seller': (l) => l.status === 'changes_requested',
  closed: (l) => ['rejected', 'withheld', 'withdrawn'].includes(l.status),
  'photos waiting': (l) => l.photos.some((p) => p.status === 'pending'),
};

export default function Admin({ userId, role }: { userId: string; role: Role }) {
  const admin = isAdmin(role);
  // Directory keeps only overview, approvals, and users. Listings, Orders & Chat live in the navbar.
  const directoryTabs = ['overview', ...(admin ? ['approvals', 'users'] : [])];
  const { tab: at = '' } = useParams();
  const isListingsPage = at === 'listings';
  const isOrdersPage = at === 'orders';
  const isDirectory = !isListingsPage && !isOrdersPage;
  const tab = directoryTabs.includes(at) ? at : 'overview';
  const pathOf = (t: string) => (t === 'overview' ? '/admin' : `/admin/${t}`);
  const navigate = useNavigate();
  const [data, setData] = useState<Data>(EMPTY);
  const [owners, setOwners] = useState<string[]>([]);
  const [phones, setPhones] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<number, string>>({});
  const superAdmin = role === 'super_admin';
  const [group, setGroup] = useState('all');
  const [search, setSearch] = useState('');
  const [redacting, setRedacting] = useState<(Photo & { name: string }) | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const results = await Promise.all([
      admin ? supabase.rpc('staff_applications') : Promise.resolve({ data: [], error: null }),
      supabase.from('listings').select('*, photos(*)').order('id', { ascending: false }),
      supabase.from('profiles').select('*').order('email'),
      supabase.from('conversations').select('staff_unread'),
      supabase.from('orders').select('status'),
    ]);
    results.forEach((r) => report(r));
    const supers = await supabase.rpc('super_admin_ids');
    if (!supers.error) setOwners((supers.data ?? []) as string[]);
    if (superAdmin) {
      const contacts = await supabase.rpc('staff_contacts');
      if (!contacts.error) setPhones(Object.fromEntries(((contacts.data ?? []) as { id: string; phone: string }[]).map((c) => [c.id, c.phone])));
      const own = await supabase.from('listing_notes').select('listing_id,note');
      if (!own.error) setNotes(Object.fromEntries(own.data.map((n) => [n.listing_id, n.note])));
    }
    const [applications, listings, users, chats, orders] = results.map((r) => (r.data ?? []) as never[]);
    setData({ applications, listings, users, unread: (chats as { staff_unread: number }[]).reduce((n, c) => n + c.staff_unread, 0), openOrders: (orders as Order[]).filter(isOpen).length });
  }, [admin, superAdmin]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load, at]);

  async function run(fn: string, args: Record<string, unknown>, done = 'Done.') {
    if (supabase && report(await supabase.rpc(fn, args), done)) void load();
  }

  async function rejectPhoto(photo: Photo) {
    if (!supabase || !report(await supabase.rpc('review_photo', { p_id: photo.id, p_approve: false }), 'Photo rejected.')) return;
    if (photo.public_path) report(await deletePublic(photo.public_path));
    void load();
  }

  async function setStatus(id: number, status: string) {
    const needsNote = ['changes_requested', 'rejected', 'withheld'].includes(status);
    const note = needsNote ? await askText({ title: 'Note for the seller', message: 'The seller sees this note on their listing, so they know what to fix.', input: { label: 'Note', required: true }, confirm: 'Send' }) : null;
    if (needsNote && !note) return;
    await run('set_listing_status', { p_id: id, p_status: status, p_note: note });
  }

  async function showTag(id: number) {
    const result = await supabase?.rpc('listing_tag', { p_id: id });
    if (result && report(result)) await tell(result.data ? `Player tag: #${result.data as string}` : 'No player tag', result.data ? 'Private. Use it only to check the account; never share it.' : 'The seller did not give a player tag for this listing.');
  }

  const waiting = data.applications.filter((a) => a.status === 'pending').length;
  const unpublished = data.listings.flatMap((l) => l.photos).filter((p) => p.status === 'pending');
  const pendingPhotos = unpublished.length;

  async function publishAll() {
    if (!(await ask({ title: `Publish ${pendingPhotos} photos?`, message: 'All waiting photos go public at once, without checking them one by one.', confirm: 'Publish all' }))) return;
    toast.info('Publishing photos…');
    const failed = await publishWaiting(unpublished);
    if (failed) toast.error(`${failed} photo(s) could not be published.`);
    else toast.success('Photos published.');
    void load();
  }

  const wanted = search.trim().toLowerCase();
  const listed = data.listings.filter((l) => GROUPS[group](l) && (!wanted || `${reference(l.id)} ${l.token} ${l.name}`.toLowerCase().includes(wanted)));

  // a dashboard card leads to exactly what it counts
  function openCard(to: string, show?: string) {
    setSearch('');
    if (to === 'listings' && show) setGroup(show);
    void navigate(to === 'chats' ? '/chat' : pathOf(to));
  }

  return (
    <section className="section admin">
      <div className="container">
        {isDirectory && (
          <div className="actions flex-wrap mb-6">
            {directoryTabs.map((t) => (
              <Link key={t} to={pathOf(t)} className={`btn btn-sm ${tab === t ? 'btn-primary' : 'btn-ghost'}`} aria-current={tab === t ? 'page' : undefined}>{t}{t === 'approvals' && waiting > 0 && ` (${waiting})`}</Link>
            ))}
          </div>
        )}

        {isDirectory && tab === 'overview' && (
          <div className="grid">
            {([
              ['Approvals waiting', waiting, 'approvals'],
              ['Listings to check', data.listings.filter(GROUPS['to check']).length, 'listings', 'to check'],
              ['Photos waiting', pendingPhotos, 'listings', 'photos waiting'],
              ['Orders in progress', data.openOrders, 'orders'],
              ['Unread chat messages', data.unread, 'chats', 'unread'],
            ] as const).map(([name, n, to, show]) => (
              <button key={name} type="button" className="card feature stat-card" onClick={() => openCard(to, show)}><b>{n}</b><span>{name}</span><small>Open →</small></button>
            ))}
            <p className="muted">Not connected yet: Google Sheet and Drive sync, and the assistant.</p>
          </div>
        )}

        {isDirectory && tab === 'approvals' && (
          <>
            <h2>Seller applications</h2>
            {data.applications.length === 0 && <p className="muted">No one has applied to sell yet.</p>}
          <Table head={['Name', 'Contact number', 'Country', 'Status', '']}>
            {data.applications.map((a) => (
              <tr key={String(a.id)}>
                <td>{a.display_name}</td><td>{superAdmin ? phones[String(a.user_id)] ?? a.whatsapp : HIDDEN}</td><td>{a.country}</td><td>{a.status}{a.reason && `: ${a.reason}`}</td>
                <td>
                  {a.status === 'pending' && (
                    <div className="actions">
                      <button className="btn btn-primary btn-sm" type="button" onClick={() => run('review_seller', { p_id: a.id, p_approve: true })}>Approve</button>
                      <button className="btn btn-ghost btn-sm" type="button" onClick={async () => {
                        const reason = await askText({ title: `Reject ${a.display_name}?`, message: 'They see the reason and can apply again.', input: { label: 'Reason', required: true }, confirm: 'Reject', danger: true });
                        if (reason) void run('review_seller', { p_id: a.id, p_approve: false, p_reason: reason });
                      }}>Reject</button>
                    </div>
                  )}
                  {admin && a.status === 'approved' && (
                    <button className="btn btn-ghost btn-sm" type="button" onClick={async () => {
                      const reason = await askText({ title: `Remove ${a.display_name} as a seller?`, message: 'All their listings are taken off the site. They see the reason.', input: { label: 'Reason', required: true }, confirm: 'Remove seller', danger: true });
                      if (reason) void run('review_seller', { p_id: a.id, p_approve: false, p_reason: reason });
                    }}>Revoke</button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          </>
        )}

        {isListingsPage && (
          <>
            <h1 className="mb-4">Listings</h1>
            {redacting && <ReviewPhoto key={redacting.id} photo={redacting} name={redacting.name} onDone={() => { setRedacting(null); void load(); }} />}
            {pendingPhotos > 0 && <button className="btn btn-primary mb-4" type="button" onClick={publishAll}>Publish all {pendingPhotos} waiting photos</button>}
            <div className="actions flex-wrap mb-4">
              {Object.entries(GROUPS).map(([name, match]) => (
                <button key={name} type="button" className={`btn btn-sm ${group === name ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setGroup(name)}>
                  {name} ({data.listings.filter(match).length})
                </button>
              ))}
            </div>
            <input className="input mb-4" type="search" aria-label="Search listings" placeholder="Search by reference, token or name" value={search} onChange={(e) => setSearch(e.target.value)} />
            {listed.map((l) => (
              <ListingReview key={l.id} l={l} seller={String(data.users.find((u) => u.id === l.seller_id)?.email ?? 'Seller hidden')}
                moves={l.status === 'withdrawn' ? [] : [...(NEXT[l.status] ?? []), 'changes_requested', 'rejected', 'withheld'].filter((s) => s !== l.status && (admin || !ADMIN_ONLY.includes(s)))}
                onStatus={(s) => setStatus(l.id, s)} onCheck={(check, done) => run('set_check', { p_id: l.id, p_check: check, p_done: done })}
                onHide={(p) => { setRedacting({ ...p, name: String(l.name) }); window.scrollTo(0, 0); }} onReject={rejectPhoto} onTag={admin ? () => showTag(l.id) : undefined} privateNote={notes[l.id]} />
            ))}
            {listed.length === 0 && <p className="muted">No listings here.</p>}
          </>
        )}

        {isOrdersPage && (
          <>
            <h1 className="mb-4">Orders</h1>
            {superAdmin && <PaymentSettings />}
            <Orders userId={userId} manage={admin} superAdmin={superAdmin} people={data.users} />
          </>
        )}

        {isDirectory && tab === 'users' && (
          <Users users={data.users} applications={data.applications} listings={data.listings} owners={owners} userId={userId} superAdmin={superAdmin} run={run} phones={phones} />
        )}
      </div>
    </section>
  );
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="table-wrap">
      <table className="admin-table">
        <thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
