import { Link } from 'react-router';
import { clanKey, useCatalogue, useClans } from '../../lib/catalogue';
import { useWishlist } from '../../lib/cart';
import { useAuth } from '../../lib/supabase';
import { AccountCard } from '../catalogue/Catalogue';
import { ClanCard } from '../catalogue/ClanList';
import { SkeletonCards } from '../layout/Skeleton';

// Saved listings that are still published. A saved one that was sold or taken down simply drops out.
export default function Wishlist() {
  const ids = useWishlist();
  const accounts = useCatalogue();
  const clans = useClans();
  const auth = useAuth();
  const loading = (!accounts.data && !accounts.failed) || (!clans.data && !clans.failed);
  const savedAccounts = (accounts.data?.profiles ?? []).filter((p) => ids.includes(`account:${p.token}`));
  const savedClans = (clans.data ?? []).filter((c) => ids.includes(clanKey(c)));
  return (
    <section className="section">
      <div className="container">
        <div className="section-head"><h2>Wishlist</h2><p>Listings you saved with the heart, on this device.</p></div>
        {loading && <SkeletonCards count={4} />}
        {!loading && savedAccounts.length + savedClans.length === 0 && (
          <p>Nothing saved yet. Tap the heart on an <Link to="/accounts">account</Link> or a <Link to="/clans">clan</Link>.</p>
        )}
        <div className="hall-grid acc-grid">
          {savedAccounts.map((p) => <AccountCard key={p.token} p={p} auth={auth} />)}
          {savedClans.map((c) => <ClanCard key={clanKey(c)} c={c} auth={auth} />)}
        </div>
      </div>
    </section>
  );
}
