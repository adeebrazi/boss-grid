import { Link, useParams } from 'react-router';
import { clanKey, useCatalogue, useClans, useSellers } from '../../lib/catalogue';
import { useAuth } from '../../lib/supabase';
import { AccountCard } from '../catalogue/Catalogue';
import { ClanCard } from '../catalogue/ClanList';
import SellerCard from './SellerCard';
import { SkeletonCards, SkeletonPage } from '../layout/Skeleton';

export function SellerList() {
  const { data, failed } = useSellers();
  return (
    <section className="section">
      <div className="container">
        <div className="section-head"><h1>Clash of Clans sellers</h1><p>Everyone who lists here, with what they listed, what they sold on BOSS GRID and how buyers rated them.</p></div>
        {failed && <p role="alert">Could not load the sellers.</p>}
        {!data && !failed && <SkeletonCards count={6} className="seller-grid" />}
        {data?.length === 0 && <p className="muted">No sellers yet.</p>}
        <div className="seller-grid">{data?.map((s) => <SellerCard key={s.code} s={s} />)}</div>
      </div>
    </section>
  );
}

// One seller and the listings of theirs that are live now.
export function SellerPage() {
  const { code } = useParams();
  const sellers = useSellers();
  const accounts = useCatalogue();
  const clans = useClans();
  const auth = useAuth();
  const seller = sellers.data?.find((s) => s.code === code?.toUpperCase());
  if (!seller && !sellers.data && !sellers.failed) return <SkeletonPage />;
  if (!seller)
    return (
      <section className="section legal">
        <div className="container">
          <h1>{sellers.failed ? 'Could not load the sellers' : 'Seller not found'}</h1>
          <p><Link to="/sellers">Back to sellers</Link></p>
        </div>
      </section>
    );
  const theirs = (accounts.data?.profiles ?? []).filter((p) => p.seller === seller.code);
  const theirClans = (clans.data ?? []).filter((c) => c.seller === seller.code);
  return (
    <section className="section">
      <div className="container">
        <p><Link to="/sellers">← Back to sellers</Link></p>
        <SellerCard s={seller} page />
        <h2 className="mt-8">Live listings</h2>
        {theirs.length + theirClans.length === 0 && <p className="muted">Nothing live right now.</p>}
        <div className="hall-grid acc-grid">
          {theirs.map((p) => <AccountCard key={p.token} p={p} auth={auth} />)}
          {theirClans.map((c) => <ClanCard key={clanKey(c)} c={c} auth={auth} />)}
        </div>
      </div>
    </section>
  );
}
