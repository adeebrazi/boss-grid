import SoldBy from '../sellers/SoldBy';
import SellerContact from '../sellers/SellerContact';
import { Copy, Gem, Shield, Star } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { useCatalogue } from '../../lib/catalogue';
import { hallPath } from '../../lib/halls';
import { useAuth } from '../../lib/supabase';
import { tier, townHallArt } from '../../lib/townhall';
import AlertBox from '../alerts/AlertBox';
import CartButton from '../cart/CartButton';
import { Collection } from '../items/Items';
import WishButton from '../cart/WishButton';
import Checks from './Checks';
import DeliveryTime from './DeliveryTime';
import Gallery from './Gallery';
import Price from './Price';
import ShareButton from './ShareButton';
import { SkeletonPage } from '../layout/Skeleton';

export default function Profile() {
  const { token } = useParams();
  const { data, failed } = useCatalogue();
  const auth = useAuth();
  const profile = data?.profiles.find((p) => p.token === token);

  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => toast.success('Token copied.'),
      () => toast.error('Could not copy. Select the token and copy it.'),
    );

  if (!profile && !data && !failed) return <SkeletonPage />;
  if (!profile)
    return (
      <section className="section legal">
        <div className="container">
          <h1>{failed ? 'Could not load the accounts' : 'Account not found'}</h1>
          {!failed && <p>It was sold or taken down, or the link is not complete.</p>}
          <p><Link to="/accounts">← Back to accounts</Link></p>
          {!failed && <AlertBox />}
        </div>
      </section>
    );

  const art = townHallArt(profile.townHall);

  return (
    <section className="section account">
      <div className="container">
        <p><Link to="/accounts">← Back to accounts</Link></p>
        <div className="account-head">
          <div>
            <h1>TH{profile.townHall} account {profile.name}</h1>
            <p className="muted">Reference {profile.reference} · <Link to={hallPath(profile.townHall)}>Town Hall {profile.townHall}</Link></p>
          </div>
          <div className="account-price">
            <Price price={profile.price} auth={auth} big />
            <ShareButton path={`/accounts/${encodeURIComponent(profile.token)}`} name={profile.name} />
            <WishButton id={`account:${profile.token}`} name={profile.name} />
            <DeliveryTime />
          </div>
        </div>
        <Gallery key={profile.token} shots={profile.screenshots} name={profile.name} />
        <div className="profile-layout">
          <aside className={`card hall-card tier-${tier(profile.townHall)}`}>
            <div className="hall-stage">
              {art && <img src={art} alt={`Town Hall ${profile.townHall}`} />}
              <span className="th-badge">TH{profile.townHall}</span>
            </div>
            <div className="hall-body">
              <p className="muted">{profile.available ? 'Confirmed available' : 'Availability not confirmed'}</p>
              {profile.seller && <SoldBy code={profile.seller} />}
              {profile.token && <SellerContact token={profile.token} />}
              <p>
                Token <code>{profile.token}</code>{' '}
                <button className="icon-btn copy-token" type="button" aria-label="Copy token" title="Copy token" onClick={() => copy(profile.token)}><Copy size={15} aria-hidden="true" /></button>
              </p>
              <div className="hall-actions">
                <CartButton id={`account:${profile.token}`} name={profile.name} />
                <Link className="btn btn-ghost btn-sm" to={`/chat?listing=${encodeURIComponent(profile.token)}`}>Contact Seller</Link>
                <Link className="btn btn-ghost btn-sm" to="/chat/team">Contact Support</Link>
              </div>
            </div>
          </aside>
          <div>
            <dl className="stat-tiles big">
              <div><dt><Shield aria-hidden="true" /> XP level</dt><dd>{profile.xp}</dd></div>
              <div><dt><Star aria-hidden="true" /> War stars</dt><dd>{profile.warStars ?? '—'}</dd></div>
              {profile.gems != null && <div><dt><Gem aria-hidden="true" /> Gems</dt><dd>{profile.gems.toLocaleString('en-IN')}</dd></div>}
            </dl>
            <Checks checks={profile.checks} />
            <h2>Collection</h2>
            <Collection ids={profile.items} levels={profile.heroLevels} />
          </div>
        </div>
      </div>
    </section>
  );
}
