import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { askText } from '../../lib/ask';
import { useSellers } from '../../lib/catalogue';
import { ROLE_NAMES } from '../../lib/supabase';
import CopyIcon from '../sellers/CopyIcon';
import Stars from '../sellers/Stars';
import type { Listing } from './ListingReview';

type Row = Record<string, string | number | boolean | null>;
type Props = {
  users: Row[]; applications: Row[]; listings: Listing[]; owners: string[]; userId: string; superAdmin: boolean;
  phones?: Record<string, string>; // contact numbers by user id, for admins
  run: (fn: string, args: Record<string, unknown>) => void;
};
const GROUPS = ['all', 'super admins', 'admins', 'sellers', 'buyers', 'members', 'traders', 'flagged', 'restricted'] as const;
const LIVE = ['listing_approved', 'availability_confirmed'];

// Everyone with an account, split into the team (super admins, admins), sellers, buyers, members and traders (auto-assigned).
const Phone = ({ n }: { n?: string | null }) => (n ? <>{n} <CopyIcon text={n} what="Contact number" /></> : <>—</>);

export default function Users({ users, applications, listings, owners, superAdmin, run, phones = {} }: Props) {
  const [searchParams] = useSearchParams();
  const initialGroup = GROUPS.find((g) => g === searchParams.get('group')) ?? 'all';
  const [group, setGroup] = useState<(typeof GROUPS)[number]>(initialGroup);
  useEffect(() => {
    const param = GROUPS.find((g) => g === searchParams.get('group'));
    setGroup(param ?? 'all');
  }, [searchParams]);
  const [search, setSearch] = useState('');
  const sellers = useSellers();

  const app = (id: unknown) => applications.find((a) => a.user_id === id);
  const groupOf = (u: Row): (typeof GROUPS)[number] => {
    if (owners.includes(String(u.id))) return 'super admins';
    if (u.role === 'admin') return 'admins';
    if (u.role === 'trader') return 'traders';
    if (u.role === 'seller') return 'sellers';
    if (u.role === 'buyer') return 'buyers';
    return 'members';
  };
  const matchesGroup = (u: Row, g: (typeof GROUPS)[number]) => {
    if (g === 'all') return true;
    if (g === 'flagged') return Boolean(u.flagged);
    if (g === 'restricted') return Boolean(u.restricted || u.buyer_blocked);
    return groupOf(u) === g;
  };
  const count = (g: (typeof GROUPS)[number]) => users.filter((u) => matchesGroup(u, g)).length;
  const wanted = search.trim().toLowerCase();
  const shown = users.filter((u) => matchesGroup(u, group)
    && (!wanted || `${u.name} ${u.email} ${u.seller_code} ${app(u.id)?.display_name ?? ''}`.toLowerCase().includes(wanted)));
  const sellerView = group === 'sellers' || group === 'traders';
  const isStaffUser = (u: Row) => owners.includes(String(u.id)) || u.role === 'admin' || u.role === 'super_admin';

  // Member, Buyer, Seller and Trader are strictly system-assigned — admins cannot override them manually.
  function roleCell(u: Row) {
    if (owners.includes(String(u.id))) return <span className="role-badge">Super admin</span>;
    const role = String(u.role ?? 'member') as keyof typeof ROLE_NAMES;
    return <span className="role-badge">{ROLE_NAMES[role] ?? role}</span>;
  }

  async function toggleFlag(u: Row) {
    const next = !u.flagged;
    const reason = next
      ? await askText({ title: `Flag ${u.name || u.email}?`, message: 'Optional note visible to admins and super admins.', input: { label: 'Reason (optional)' }, confirm: 'Flag account' })
      : '';
    if (next && reason === null) return;
    run('set_user_flag', { p_user: u.id, p_flag: next, p_reason: reason || null });
  }

  async function toggleRestrict(u: Row) {
    const currently = Boolean(u.restricted || u.buyer_blocked);
    const next = !currently;
    const reason = next
      ? await askText({ title: `Restrict ${u.name || u.email}?`, message: 'They will be blocked from both buying and selling until unrestricted.', input: { label: 'Reason (optional)' }, confirm: 'Restrict account', danger: true })
      : '';
    if (next && reason === null) return;
    run('set_user_restricted', { p_user: u.id, p_restrict: next, p_reason: reason || null });
  }

  function statusCell(u: Row) {
    const isFlagged = Boolean(u.flagged);
    const isRestricted = Boolean(u.restricted || u.buyer_blocked);
    if (!isFlagged && !isRestricted) return <span className="muted">Active</span>;
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
        {isFlagged && <span className="role-badge" title={u.flag_reason ? String(u.flag_reason) : undefined}>Flagged</span>}
        {isRestricted && <span className="role-badge" style={{ background: 'rgba(220, 38, 38, 0.16)', color: 'var(--bad)' }} title={u.restrict_reason ? String(u.restrict_reason) : undefined}>Restricted</span>}
      </div>
    );
  }

  function actionsCell(u: Row) {
    if (isStaffUser(u)) return <span className="muted">—</span>;
    const isFlagged = Boolean(u.flagged);
    const isRestricted = Boolean(u.restricted || u.buyer_blocked);
    return (
      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'nowrap' }}>
        <button className="btn btn-ghost btn-sm" type="button" style={{ whiteSpace: 'nowrap' }} onClick={() => void toggleFlag(u)}>
          {isFlagged ? 'Unflag' : 'Flag'}
        </button>
        <button className="btn btn-ghost btn-sm" type="button" style={{ whiteSpace: 'nowrap', ...(isRestricted ? {} : { color: 'var(--bad)' }) }} onClick={() => void toggleRestrict(u)}>
          {isRestricted ? 'Unrestrict' : 'Restrict'}
        </button>
      </div>
    );
  }

  return (
    <div className="card form">
      <h2>Directory</h2>
      <div className="actions flex-wrap">
        {GROUPS.map((g) => (
          <button key={g} type="button" className={`btn btn-sm ${group === g ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={group === g} onClick={() => setGroup(g)}>
            {g} ({count(g)})
          </button>
        ))}
      </div>
      <input className="input" type="search" aria-label="Search people" placeholder="Search name, email or seller code" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              {(sellerView ? ['Name', 'Email', 'Seller', 'Contact number', 'Country', 'Listed', 'Live', 'Sold', 'Rating', 'Role', 'Status', 'Actions'] : ['Name', 'Email', 'Contact number', 'Group', 'Role', 'Status', 'Actions']).map((h) => <th key={h}>{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {shown.map((u) => {
              const a = app(u.id);
              const mine = listings.filter((l) => l.seller_id === u.id);
              const record = sellers.data?.find((s) => s.code === u.seller_code);
              return sellerView ? (
                <tr key={String(u.id)}>
                  <td>{u.name || a?.display_name}</td><td>{u.email} <CopyIcon text={String(u.email)} what="Email" /></td>
                  <td>{u.seller_code ? <Link to={`/sellers/${u.seller_code}`}>{u.seller_code}</Link> : '—'}{a && <small className="muted"> · {String(a.status)}</small>}</td>
                  <td>{superAdmin ? <Phone n={phones[String(u.id)] ?? a?.whatsapp} /> : 'Super admin only'}</td><td>{u.country ?? a?.country ?? '—'}</td>
                  <td>{mine.length}</td><td>{mine.filter((l) => LIVE.includes(l.status)).length}</td><td>{record?.sold ?? 0}</td>
                  <td><Stars rating={record?.rating == null ? null : Number(record.rating)} count={record?.ratings ?? 0} /></td>
                  <td>{roleCell(u)}</td>
                  <td>{statusCell(u)}</td>
                  <td>{actionsCell(u)}</td>
                </tr>
              ) : (
                <tr key={String(u.id)}>
                  <td>{u.name}</td><td>{u.email} <CopyIcon text={String(u.email)} what="Email" /></td><td>{superAdmin ? <Phone n={phones[String(u.id)]} /> : 'Super admin only'}{u.country ? <small className="muted"> · {u.country}</small> : null}</td><td className="capitalize">{groupOf(u).replace(/s$/, '')}</td>
                  <td>{roleCell(u)}</td>
                  <td>{statusCell(u)}</td>
                  <td>{actionsCell(u)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && <p className="muted">Nobody matches.</p>}
    </div>
  );
}
