import { Camera, Landmark, Shield, Users } from 'lucide-react';
import { useCardOpen } from '../../lib/cardClick';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router';
import { CLAN_SORTS, filterClans, sorted } from '../../lib/filters';
import { ClanFilters } from './Filters';
import { clanKey, clanPath, useClans } from '../../lib/catalogue';
import type { Clan } from '../../lib/catalogue';
import { smallPhoto } from '../../lib/photos';
import { useAuth } from '../../lib/supabase';
import type { Auth } from '../../lib/supabase';
import CartButton from '../cart/CartButton';
import WishButton from '../cart/WishButton';
import ClanShield from './ClanShield';
import Price from './Price';
import ShareButton from './ShareButton';
import { SkeletonBrowse } from '../layout/Skeleton';

// The same card as an account.
export function ClanCard({ c, auth }: { c: Clan; auth: Auth }) {
  const link = clanPath(c);
  const open = useCardOpen(link);
  const shot = c.screenshots?.[0];
  return (
    <article className="card hall-card acc-card clickable" onClick={open}>
      <WishButton id={clanKey(c)} name={c.name} />
      <Link className="hall-stage" to={link} tabIndex={-1} aria-hidden="true">
        {shot ? <img className="banner" src={smallPhoto(shot)} alt="" loading="lazy" /> : <ClanShield level={c.level} league={c.league} />}
        <span className="th-badge">Level {c.level}</span>
        {shot && <span className="shot-count"><Camera size={14} /> {c.screenshots!.length}</span>}
      </Link>
      <div className="hall-body">
        <h3>{c.name}</h3>
        {/* a team-added clan's price is private, so it has none to show */}
        {c.token && <Price price={c.price ?? null} auth={auth} />}
        <p className="muted">{c.league || 'League not listed'}{c.token && ` · ${c.available ? 'Available' : 'Availability not confirmed'}`}</p>
        <dl className="stat-tiles">
          <div><dt><Shield aria-hidden="true" /> Level</dt><dd>{c.level}</dd></div>
          <div><dt><Users aria-hidden="true" /> Members</dt><dd>{c.members}/50</dd></div>
          <div><dt><Landmark aria-hidden="true" /> Capital</dt><dd>{c.items?.length ?? '—'}</dd></div>
        </dl>
        <div className="hall-actions mt-auto">
          <Link className="btn btn-ghost btn-sm" to={link} aria-label={`View ${c.name}`}>View</Link>
          <ShareButton path={link} name={c.name} />
          <CartButton id={clanKey(c)} name={c.name} />
        </div>
      </div>
    </article>
  );
}

// page: on its own address, not as one part of the home page
export default function ClanList({ page = false }: { page?: boolean }) {
  const { data, failed } = useClans();
  const auth = useAuth();
  const { hash } = useLocation();
  const [params] = useSearchParams();
  const shown = data ? sorted(filterClans(data, params), CLAN_SORTS, params) : [];
  // links shared before each clan had its own page look like /clans#TOKEN
  if (hash.length > 1) return <Navigate to={`/clans/${hash.slice(1)}`} replace />;
  return (
    <section id="clans" className="section">
      <div className="container">
        <div className="section-head browse-head">
          {page ? <h1>Clash of Clans clans for sale</h1> : <h2>Clan listings</h2>}
          <p>Chat with the seller or the BOSS GRID team.</p>
        </div>
        {failed && <p role="alert">Could not load clan listings.</p>}
        {!data && !failed && <SkeletonBrowse />}
        {data && (
          <div className="browse">
            <ClanFilters signedIn={!!auth.user} count={shown.length} />
            <div>
              {shown.length === 0 && <p className="muted">{data.length ? 'No clan matches these filters.' : 'No clan listings are published yet.'}</p>}
              <div className="hall-grid acc-grid">
                {shown.map((c) => <ClanCard key={clanKey(c)} c={c} auth={auth} />)}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
