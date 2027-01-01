import { BadgeCheck, MessageCircleQuestion, Package, ShoppingBag, Store } from 'lucide-react';
import { Link } from 'react-router';
import { sellerLabel } from '../../lib/catalogue';
import { avatarUrl } from '../../lib/photos';
import type { Seller } from '../../lib/catalogue';
import Stars from './Stars';

// What a buyer may know about a seller: a code, their record and their rating. Never a name or contact.
// page: this card heads the seller's own page.
export default function SellerCard({ s, page = false }: { s: Seller; page?: boolean }) {
  return (
    <article className="card seller-card">
      <div className="seller-top">
        <span className="seller-avatar" aria-hidden="true">{s.avatar ? <img src={avatarUrl(s.avatar)} alt="" loading="lazy" /> : <Store />}</span>
        <div>
          {page ? <h1>{sellerLabel(s)}</h1> : <h3><Link to={`/sellers/${s.code}`}>{sellerLabel(s)}</Link></h3>}
          <p className="muted">
            {s.registered && <><BadgeCheck className="inline" size={14} aria-hidden="true" /> Registered seller · </>}
            {s.since ? `Listing since ${new Date(s.since).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}` : 'New seller'}
          </p>
        </div>
      </div>
      <Stars rating={s.rating === null ? null : Number(s.rating)} count={s.ratings} />
      <dl className="stat-tiles">
        <div><dt><Package aria-hidden="true" /> Listed</dt><dd>{s.listed}</dd></div>
        <div><dt><Store aria-hidden="true" /> Live now</dt><dd>{s.live}</dd></div>
        <div><dt><ShoppingBag aria-hidden="true" /> Sold here</dt><dd>{s.sold}</dd></div>
      </dl>
      {s.live > 0 && <Link className="btn btn-ghost btn-sm seller-ask" to={`/chat?seller=${encodeURIComponent(s.code)}`}><MessageCircleQuestion size={16} aria-hidden="true" /> Ask a question</Link>}
    </article>
  );
}
