import { Camera, Shield, Star, Swords } from 'lucide-react';
import { useCardOpen } from '../../lib/cardClick';
import { Link, useSearchParams } from 'react-router';
import { fromFilters } from '../../lib/alerts';
import { ACCOUNT_SORTS, filterAccounts, sorted, townHalls } from '../../lib/filters';
import { AccountFilters } from './Filters';
import { useCatalogue } from '../../lib/catalogue';
import type { Profile } from '../../lib/catalogue';
import { HEROES } from '../../lib/coc';
import { smallPhoto } from '../../lib/photos';
import { useAuth } from '../../lib/supabase';
import type { Auth } from '../../lib/supabase';
import { tier } from '../../lib/townhall';
import AlertBox from '../alerts/AlertBox';
import CartButton from '../cart/CartButton';
import WishButton from '../cart/WishButton';
import HallLinks from './HallLinks';
import Price from './Price';
import ShareButton from './ShareButton';
import { SkeletonBrowse } from '../layout/Skeleton';

export function AccountCard({ p, auth }: { p: Profile; auth: Auth }) {
  const link = `/accounts/${encodeURIComponent(p.token)}`;
  const open = useCardOpen(link);
  return (
    <article className={`card hall-card acc-card clickable tier-${tier(p.townHall)}`} onClick={open}>
      <WishButton id={`account:${p.token}`} name={p.name} />
      <Link className="hall-stage" to={link} tabIndex={-1} aria-hidden="true">
        <img className="banner" src={smallPhoto(p.screenshots[0])} alt="" loading="lazy" />
        <span className="th-badge">TH{p.townHall}</span>
        <span className="shot-count"><Camera size={14} /> {p.screenshots.length}</span>
      </Link>
      <div className="hall-body">
        <h3>{p.name}</h3>
        <Price price={p.price} auth={auth} />
        <p className="muted">Town Hall {p.townHall} · {p.available ? 'Available' : 'Availability not confirmed'}</p>
        <dl className="stat-tiles">
          <div><dt><Shield aria-hidden="true" /> XP</dt><dd>{p.xp}</dd></div>
          <div><dt><Star aria-hidden="true" /> War stars</dt><dd>{p.warStars ?? '—'}</dd></div>
          <div><dt><Swords aria-hidden="true" /> Heroes</dt><dd>{p.items.filter((id) => HEROES.some((h) => h.id === id)).length}</dd></div>
        </dl>
        <div className="hall-actions mt-auto">
          <Link className="btn btn-ghost btn-sm" to={link} aria-label={`View ${p.name}`}>View</Link>
          <ShareButton path={link} name={p.name} />
          <CartButton id={`account:${p.token}`} name={p.name} />
        </div>
      </div>
    </article>
  );
}

// page: on its own address, not as one part of the home page
export default function Catalogue({ page = false }: { page?: boolean }) {
  const { data, failed } = useCatalogue();
  const auth = useAuth();
  const [params] = useSearchParams();
  const th = townHalls(params);

  const halls = data ? [...new Set([...data.profiles.map((p) => p.townHall), ...Object.keys(data.waiting).map(Number)])].sort((a, b) => b - a)
    .map((hall) => ({ th: hall, listed: data.profiles.filter((p) => p.townHall === hall).length, waiting: data.waiting[hall] ?? 0 })) : [];
  const shown = data ? sorted(filterAccounts(data.profiles, params), ACCOUNT_SORTS, params) : [];

  return (
    <section id="accounts" className="section">
      <div className="container">
        <div className="section-head browse-head">
          {page ? <h1>Clash of Clans accounts for sale</h1> : <h2>Accounts</h2>}
        </div>
        {failed && <p role="alert">Could not load the accounts. Please try again.</p>}
        {!data && !failed && <SkeletonBrowse />}
        {data && (
          <div className="browse">
            <AccountFilters halls={halls} signedIn={!!auth.user} count={shown.length} />
            <div>
              {shown.length === 0 ? (
                <p className="muted">{th.length === 1 && params.size === 1 ? `Screenshots are pending for Town Hall ${th[0]}.` : data.profiles.length ? 'No account matches these filters.' : 'No accounts published yet. Screenshots are pending.'}</p>
              ) : (
                <div className="hall-grid acc-grid">
                  {shown.map((p) => <AccountCard key={p.reference} p={p} auth={auth} />)}
                </div>
              )}
              {(page || !shown.length) && <AlertBox key={params.toString()} {...fromFilters(params)} />}
              <HallLinks accounts={data.profiles} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
