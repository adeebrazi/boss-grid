import { Ban, CheckCircle2, Flag, Package, ShoppingBag, User } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { askText } from '../lib/ask';
import { avatarUrl } from '../lib/photos';
import { isStaff, report, supabase, useAuth } from '../lib/supabase';
import CopyIcon from '../components/sellers/CopyIcon';
import { SkeletonCards } from '../components/layout/Skeleton';

type Buyer = {
  id: string;
  name: string;
  email: string;
  role: string;
  display_name: string | null;
  country: string | null;
  buyer_verified_at: string | null;
  buyer_blocked: boolean;
  flagged?: boolean;
  flag_reason?: string | null;
  restricted?: boolean;
  restrict_reason?: string | null;
  seller_code: string | null;
  avatar: string | null;
};

type OrderRow = { buyer_id: string; status: string };
type Filter = 'all' | 'flagged' | 'restricted';

// Staff-only card grid mirroring /sellers, showing every registered buyer (excluding staff/seller/trader accounts).
export default function BuyersPage() {
  const { loading, user, role } = useAuth();
  const staff = isStaff(role);

  const [buyers, setBuyers] = useState<Buyer[] | null>(null);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    if (!staff) return;
    setFailed(false);
    const [profilesRes, ordersRes, ownersRes] = await Promise.all([
      supabase.from('profiles').select('*').order('email'),
      supabase.from('orders').select('buyer_id,status'),
      supabase.rpc<string[]>('super_admin_ids'),
    ]);
    if (profilesRes.error) {
      setFailed(true);
      report(profilesRes);
      return;
    }
    const owners = new Set(ownersRes.error ? [] : (ownersRes.data ?? []).map(String));
    // Shows users with the system-assigned Buyer or Member role (completed purchase = Buyer; logged in with no purchase = Member).
    const rows = ((profilesRes.data ?? []) as Buyer[]).filter(
      (u) => (u.role === 'buyer' || u.role === 'member') && !owners.has(String(u.id)),
    );
    setBuyers(rows);
    setOrders(ordersRes.error ? [] : ((ordersRes.data ?? []) as OrderRow[]));
  }, [staff]);

  useEffect(() => {
    if (staff) void Promise.resolve().then(load);
  }, [staff, load]);

  async function run(fn: string, args: Record<string, unknown>, done: string) {
    if (report(await supabase.rpc(fn, args), done)) void load();
  }

  if (loading) return <p className="auth-wait">Loading…</p>;
  if (!user || !staff) {
    return (
      <section className="section auth">
        <div className="container">
          <div className="card auth-card">
            <h1>Management access required</h1>
            <p className="muted">Only verified Boss Grid management accounts can view registered buyers.</p>
            <Link className="btn btn-primary" to="/admin">Open Management Portal</Link>
          </div>
        </div>
      </section>
    );
  }

  const all = buyers ?? [];
  const isRestricted = (b: Buyer) => Boolean(b.restricted || b.buyer_blocked);
  const counts: Record<Filter, number> = {
    all: all.length,
    flagged: all.filter((b) => Boolean(b.flagged)).length,
    restricted: all.filter(isRestricted).length,
  };
  const q = search.trim().toLowerCase();
  const shown = all.filter((b) => {
    if (filter === 'flagged' && !b.flagged) return false;
    if (filter === 'restricted' && !isRestricted(b)) return false;
    if (!q) return true;
    return `${b.name} ${b.display_name ?? ''} ${b.email} ${b.country ?? ''}`.toLowerCase().includes(q);
  });

  async function toggleFlag(b: Buyer) {
    const next = !b.flagged;
    const reason = next
      ? await askText({ title: `Flag ${b.name || b.email}?`, message: 'Optional note visible to admins and super admins.', input: { label: 'Reason (optional)' }, confirm: 'Flag account' })
      : '';
    if (next && reason === null) return;
    await run('set_user_flag', { p_user: b.id, p_flag: next, p_reason: reason || null }, next ? 'Account flagged.' : 'Flag removed.');
  }

  async function toggleRestrict(b: Buyer) {
    const next = !isRestricted(b);
    const reason = next
      ? await askText({ title: `Restrict ${b.name || b.email}?`, message: 'They will be blocked from both buying and selling until unrestricted.', input: { label: 'Reason (optional)' }, confirm: 'Restrict account', danger: true })
      : '';
    if (next && reason === null) return;
    await run('set_user_restricted', { p_user: b.id, p_restrict: next, p_reason: reason || null }, next ? 'Account restricted.' : 'Restriction removed.');
  }

  return (
    <section className="section">
      <div className="container">
        <div className="section-head">
          <h1>Registered buyers</h1>
          <p>Everyone registered to buy on BOSS GRID, with verification status, order activity and quick controls.</p>
        </div>

        <div className="form" style={{ marginBottom: '1.25rem' }}>
          <div className="actions flex-wrap">
            {(['all', 'flagged', 'restricted'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`btn btn-sm ${filter === f ? 'btn-primary' : 'btn-ghost'}`}
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
              >
                {f} ({counts[f]})
              </button>
            ))}
          </div>
          <input
            className="input"
            type="search"
            aria-label="Search buyers"
            placeholder="Search name, email or country"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ maxWidth: '420px' }}
          />
        </div>

        {failed && <p role="alert">Could not load the buyers.</p>}
        {!buyers && !failed && <SkeletonCards count={6} className="seller-grid" />}
        {buyers && shown.length === 0 && <p className="muted">No buyers match.</p>}

        <div className="seller-grid">
          {shown.map((b) => {
            const mine = orders.filter((o) => o.buyer_id === b.id);
            const completed = mine.filter((o) => o.status === 'completed').length;
            const title = b.name || b.display_name || 'Buyer';
            return (
              <article className="card seller-card" key={b.id}>
                <div className="seller-top">
                  <span className="seller-avatar" aria-hidden="true">
                    {b.avatar ? <img src={avatarUrl(b.avatar)} alt="" loading="lazy" /> : <User />}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <h3>{title}</h3>
                    <p className="muted" style={{ overflowWrap: 'anywhere' }}>
                      {b.email} <CopyIcon text={b.email} what="Email" />
                    </p>
                  </div>
                </div>

                <p className="muted" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', margin: 0, flexWrap: 'wrap' }}>
                  <span className="role-badge">{b.role === 'buyer' ? 'Buyer' : 'Member'}</span>
                  {b.flagged && <span className="role-badge" title={b.flag_reason ?? undefined}>Flagged</span>}
                  {isRestricted(b) && <span className="role-badge" style={{ background: 'rgba(220, 38, 38, 0.16)', color: 'var(--bad)' }} title={b.restrict_reason ?? undefined}>Restricted</span>}
                  {b.country ? <> · {b.country}</> : null}
                </p>

                <dl className="stat-tiles">
                  <div><dt><Package aria-hidden="true" /> Orders</dt><dd>{mine.length}</dd></div>
                  <div><dt><ShoppingBag aria-hidden="true" /> Done</dt><dd>{completed}</dd></div>
                  <div>
                    <dt>{isRestricted(b) ? <Ban aria-hidden="true" /> : <CheckCircle2 aria-hidden="true" />} Status</dt>
                    <dd style={{ fontSize: '0.95rem' }}>{isRestricted(b) ? 'Restricted' : 'Active'}</dd>
                  </div>
                </dl>

                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    style={{ flex: 1, whiteSpace: 'nowrap' }}
                    onClick={() => void toggleFlag(b)}
                  >
                    <Flag size={15} aria-hidden="true" /> {b.flagged ? 'Unflag' : 'Flag'}
                  </button>
                  <button
                    className="btn btn-ghost btn-sm"
                    type="button"
                    style={{ flex: 1, whiteSpace: 'nowrap', ...(isRestricted(b) ? {} : { color: 'var(--bad)' }) }}
                    onClick={() => void toggleRestrict(b)}
                  >
                    {isRestricted(b) ? <><CheckCircle2 size={15} aria-hidden="true" /> Unrestrict</> : <><Ban size={15} aria-hidden="true" /> Restrict</>}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
