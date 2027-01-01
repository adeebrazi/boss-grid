import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { toggleCart, useCart } from '../../lib/cart';
import { clanKey, clanPath, priceText, useCatalogue, useClans } from '../../lib/catalogue';
import { rupees } from '../../lib/orders';
import { smallPhoto } from '../../lib/photos';
import { tellTeam } from '../../lib/tellTeam';
import { report, supabase, useAuth } from '../../lib/supabase';
import { townHallArt } from '../../lib/townhall';
import { SignInOptions } from '../auth/RequireUser';
import { SkeletonRows } from '../layout/Skeleton';

type Item = { id: string; name: string; detail: string; art: string | null; link: string; quote: string; buy?: string; price?: number };

const CHAT_LIMIT = 1000; // characters in one chat message
const MAX_TOGETHER = 10; // accounts in one payment (supabase/045)

// One line per item, so every token shows. A long cart goes as several messages, because the chat refuses anything over its limit.
function enquiryMessages(quotes: string[]) {
  const messages: string[] = [];
  let text = `I am interested in ${quotes.length} item(s):`;
  for (const quote of quotes) {
    if (text.length + 1 + quote.length > CHAT_LIMIT) {
      messages.push(text);
      text = 'More items:';
    }
    text += `\n${quote}`;
  }
  return [...messages, text];
}

export default function Cart() {
  const ids = useCart();
  const { user } = useAuth();
  const accounts = useCatalogue();
  const clans = useClans();
  const navigate = useNavigate();
  const [buyingAll, setBuyingAll] = useState(false);
  const loading = (!accounts.data && !accounts.failed) || (!clans.data && !clans.failed);

  const available: Item[] = [
    ...(accounts.data?.profiles ?? []).map((p) => ({
      id: `account:${p.token}`, name: p.name, detail: `Town Hall ${p.townHall} · ${user ? priceText(p.price) : 'Sign in to see the price'}`,
      art: p.screenshots[0] ? smallPhoto(p.screenshots[0]) : townHallArt(p.townHall), link: `/accounts/${encodeURIComponent(p.token)}`, quote: `account ${p.token}`,
      buy: user && p.price ? p.token : undefined, price: user && p.price ? p.price : undefined,
    })),
    ...(clans.data ?? []).map((c) => ({
      id: clanKey(c), name: c.name, detail: c.token ? `Clan level ${c.level} · ${user ? priceText(c.price ?? null) : 'Sign in to see the price'}` : `Clan level ${c.level}`,
      art: c.screenshots?.[0] ?? null, link: clanPath(c), quote: c.token ? `clan listing ${c.token}` : `clan ${c.name}`,
    })),
  ];
  const items = available.filter((item) => ids.includes(item.id));
  const gone = loading ? [] : ids.filter((id) => !available.some((item) => item.id === id));
  // what can be bought now: accounts with a price, for a signed-in person. Clans and quote-pending accounts are not in the total.
  const payable = items.filter((item) => item.price);
  const total = payable.reduce((sum, item) => sum + item.price!, 0);

  // Buy now: one account. It makes the order at the shown price, then the pay page takes the money.
  // A payment that was closed or failed leaves an unpaid order, so carry on with that one instead of making a second.
  async function buy(token: string) {
    if (!supabase || !user) return void toast.error('Payments are not set up on this build.');
    const unpaid = await supabase.from('orders').select('id').eq('token', token).eq('buyer_id', user.id).eq('status', 'agreed').limit(1);
    if (!report(unpaid)) return;
    let id = (unpaid.data as { id: number }[])[0]?.id;
    if (!id) {
      const order = await supabase.rpc('buy_listing', { p_token: token });
      if (!report(order)) return;
      id = order.data as number;
    }
    void navigate(`/pay/${id}`);
  }

  // Buy all: an order for every account with a price (an unpaid one is kept), then one payment for all of them.
  // If any account cannot be bought nothing is made and the database names it.
  async function buyAll() {
    if (!supabase || !user) return void toast.error('Payments are not set up on this build.');
    setBuyingAll(true);
    try {
      const made = await supabase.rpc('buy_cart', { p_tokens: payable.map((item) => item.buy!) });
      if (report(made)) void navigate(`/pay/cart/${(made.data as number[]).join(',')}`);
    } finally {
      setBuyingAll(false);
    }
  }

  // the cart becomes a message to the BOSS GRID team that names every item by its token
  async function enquire() {
    if (!(await tellTeam(enquiryMessages(items.map((i) => i.quote))))) return;
    toast.success('Sent to the BOSS GRID team.');
    void navigate('/chat/team');
  }

  return (
    <section className="section">
      <div className="container">
        <h1>Your cart</h1>
        <p className="notice">Buy now pays for one account. Buy all pays for up to {MAX_TOGETHER} accounts in one payment. BOSS GRID holds the money until each account is handed over.</p>
        {loading && <SkeletonRows />}
        {!loading && ids.length === 0 && <p>Your cart is empty. <Link to="/accounts">Browse accounts</Link> or <Link to="/clans">clans</Link>.</p>}
        {gone.length > 0 && (
          <p role="status">
            {gone.length} item(s) are no longer listed.{' '}
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => gone.forEach(toggleCart)}>Remove them</button>
          </p>
        )}
        {items.length > 0 && (
          <div className="cart-layout">
            <ul className="cart-list">
              {items.map((item) => (
                <li key={item.id} className="card cart-row">
                  {item.art ? <img src={item.art} alt="" width="72" height="72" /> : <span className="cart-clan" aria-hidden="true">⚔</span>}
                  <div>
                    <h3><Link to={item.link}>{item.name}</Link></h3>
                    <p className="muted">{item.detail}</p>
                  </div>
                  <div className="actions">
                    {item.buy && <button className="btn btn-primary btn-sm" type="button" onClick={() => buy(item.buy!)}>Buy now</button>}
                    <button className="btn btn-ghost btn-sm" type="button" aria-label={`Remove ${item.name} from cart`} onClick={() => toggleCart(item.id)}>
                      <Trash2 size={16} aria-hidden="true" /> Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <aside className="card cart-summary">
              <h2>Summary</h2>
              <p>{items.length} item(s)</p>
              {user ? payable.length > 0 && (
                <>
                  <p className="pay-total">Total: <strong>{rupees(total)}</strong></p>
                  <p className="muted">{payable.length} account(s) with a price. Nothing is added at checkout.</p>
                </>
              ) : <p className="muted">Sign in to see the total.</p>}
              <p className="muted">Clans and accounts without a price: ask the team about price and availability.</p>
              {user && payable.length > 1 && (
                <>
                  <button className="btn btn-primary" type="button" disabled={buyingAll || payable.length > MAX_TOGETHER} onClick={buyAll}>
                    Buy all {payable.length} accounts · {rupees(total)}
                  </button>
                  {payable.length > MAX_TOGETHER && <p className="muted">Buy up to {MAX_TOGETHER} accounts in one payment. Remove {payable.length - MAX_TOGETHER} to continue.</p>}
                </>
              )}
              {user ? (
                <button className="btn btn-ghost" type="button" onClick={enquire}>Send enquiry to the team</button>
              ) : (
                <SignInOptions />
              )}
            </aside>
          </div>
        )}
      </div>
    </section>
  );
}
