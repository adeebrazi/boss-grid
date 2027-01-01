import SoldBy from '../sellers/SoldBy';
import SellerContact from '../sellers/SellerContact';
import { Copy, Landmark, Shield, Swords, Users } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { clanKey, clanPath, useClans } from '../../lib/catalogue';
import { useAuth } from '../../lib/supabase';
import CartButton from '../cart/CartButton';
import { Collection } from '../items/Items';
import WishButton from '../cart/WishButton';
import Checks from './Checks';
import DeliveryTime from './DeliveryTime';
import ClanShield from './ClanShield';
import Gallery from './Gallery';
import Price from './Price';
import ShareButton from './ShareButton';
import { SkeletonPage } from '../layout/Skeleton';

// One clan, laid out like an account page.
export default function ClanProfile() {
  const { key } = useParams();
  const { data, failed } = useClans();
  const auth = useAuth();
  const c = data?.find((x) => clanPath(x) === `/clans/${encodeURIComponent(key ?? '')}`);

  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast.success('Token copied.'),
      () => toast.error('Could not copy. Select the token and copy it.'),
    );

  if (!c && !data && !failed) return <SkeletonPage />;
  if (!c)
    return (
      <section className="section legal">
        <div className="container">
          <h1>{failed ? 'Could not load the clans' : 'Clan not found'}</h1>
          <p><Link to="/clans">Back to clans</Link></p>
        </div>
      </section>
    );

  return (
    <section className="section account">
      <div className="container">
        <p><Link to="/clans">← Back to clans</Link></p>
        <div className="account-head">
          <div>
            <h1>{c.token && `Level ${c.level} clan `}{c.name}</h1>
            <p className="muted">{c.token && `Reference BG-${String(c.id).padStart(4, '0')} · `}Clan level {c.level} · {c.league || 'League not listed'}</p>
          </div>
          <div className="account-price">
            {c.token && <Price price={c.price ?? null} auth={auth} big />}
            <ShareButton path={clanPath(c)} name={c.name} />
            <WishButton id={clanKey(c)} name={c.name} />
            <DeliveryTime />
          </div>
        </div>
        {!!c.screenshots?.length && <Gallery key={clanKey(c)} shots={c.screenshots} name={c.name} />}
        <div className="profile-layout">
          <aside className="card hall-card">
            <ClanShield level={c.level} league={c.league} />
            <div className="hall-body">
              {c.token && (
                <>
                  <p className="muted">{c.available ? 'Confirmed available' : 'Availability not confirmed'}</p>
                  {c.seller && <SoldBy code={c.seller} />}
                  {c.token && <SellerContact token={c.token} />}
                  <p>
                    Token <code>{c.token}</code>{' '}
                    <button className="icon-btn copy-token" type="button" aria-label="Copy token" title="Copy token" onClick={() => copy(c.token!)}><Copy size={15} aria-hidden="true" /></button>
                  </p>
                </>
              )}
              <div className="hall-actions">
                <CartButton id={clanKey(c)} name={c.name} />
                {c.token && <Link className="btn btn-ghost btn-sm" to={`/chat?listing=${encodeURIComponent(c.token)}`}>Contact Seller</Link>}
                <Link className="btn btn-ghost btn-sm" to="/chat/team">Contact Support</Link>
              </div>
            </div>
          </aside>
          <div>
            <dl className="stat-tiles big">
              <div><dt><Shield aria-hidden="true" /> Clan level</dt><dd>{c.level}</dd></div>
              <div><dt><Users aria-hidden="true" /> Members</dt><dd>{c.members}/50</dd></div>
              {c.capitalHall != null && <div><dt><Landmark aria-hidden="true" /> Capital hall</dt><dd>{c.capitalHall}</dd></div>}
              {c.warWins != null && <div><dt><Swords aria-hidden="true" /> War wins</dt><dd>{c.warWins}</dd></div>}
            </dl>
            {c.checks && <Checks checks={c.checks} />}
            {c.note && <p>{c.note}</p>}
            {!!c.items?.length && (
              <>
                <h2>Clan Capital</h2>
                <Collection ids={c.items} />
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
