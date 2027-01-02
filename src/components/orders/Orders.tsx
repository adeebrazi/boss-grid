import { Star } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { isOpen, rupees, STEPS, stepOf } from '../../lib/orders';
import type { Order } from '../../lib/orders';
import { report, supabase } from '../../lib/supabase';
import { dropFromCart } from '../../lib/cart';
import { ask, askText } from '../../lib/ask';
import { SkeletonRows } from '../layout/Skeleton';

type Payee = { seller_id: string; upi: string | null; account: string | null; ifsc: string | null; holder: string | null };
const payeeText = (p?: Payee) => (!p ? 'No payout details yet' : p.upi ? `UPI ${p.upi}` : `A/c ${p.account} · IFSC ${p.ifsc} · ${p.holder}`);
// what admins may move an order to next; the payment steps are for super admins (approve), or a payment company
const NEXT: Partial<Record<Order['status'], Order['status']>> = { payment_received: 'handover', handover: 'completed' };
// the steps as the team works through them, to narrow the list to one
const GROUPS: [string, (o: Order) => boolean][] = [
  ['all', () => true],
  ['waiting for payment', (o) => o.status === 'agreed'],
  ['on hold', (o) => o.status === 'paid'],
  ['payment received', (o) => o.status === 'payment_received'],
  ['account transferred', (o) => o.status === 'handover'],
  ['payout due', (o) => o.status === 'completed' && !o.paid_out_at],
  ['payout done', (o) => !!o.paid_out_at],
  ['cancelled', (o) => o.status === 'cancelled'],
];

// Row-level security gives a person their own orders, and staff every order. `manage` adds the admin's buttons and `people` (their names),
// `superAdmin` the approval of payments.
export default function Orders({ userId, manage = false, superAdmin = false, people = [], mine = false }: { userId: string; manage?: boolean; superAdmin?: boolean; people?: Record<string, unknown>[]; mine?: boolean }) {
  const [group, setGroup] = useState(GROUPS[0]);
  const [last, setLast] = useState({ buyer: '', ref: '' }); // one payment can cover several orders, so its reference is offered for that buyer's next one
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [stars, setStars] = useState<Record<number, number>>({}); // the buyer's own ratings, by order
  const [payees, setPayees] = useState<Record<string, Payee>>({}); // super admins only (row-level security)
  const load = useCallback(async () => {
    if (!supabase) return;
    let query = supabase.from('orders').select('*').order('id', { ascending: false });
    if (mine) query = query.or(`buyer_id.eq.${userId},seller_id.eq.${userId}`);
    const result = await query;
    if (report(result)) {
      const rows = (result.data ?? []) as Order[];
      setOrders(rows);
      // what this buyer has paid for leaves their cart; an unpaid or cancelled order leaves it there
      for (const o of rows) if (o.buyer_id === userId && o.status !== 'agreed' && o.status !== 'cancelled') ['account', 'clan'].forEach((kind) => dropFromCart(`${kind}:${o.token}`));
    }
    const mineRated = await supabase.from('ratings').select('order_id,stars').eq('buyer_id', userId);
    if (!mineRated.error) setStars(Object.fromEntries((mineRated.data ?? []).map((r) => [r.order_id, r.stars])));
    if (manage) {
      const details = await supabase.from('payout_details').select('seller_id,upi,account,ifsc,holder');
      if (!details.error) setPayees(Object.fromEntries((details.data as Payee[]).map((p) => [p.seller_id, p])));
    }
  }, [manage, mine, userId]);
  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function rate(id: number, n: number) {
    if (supabase && report(await supabase.rpc('rate_seller', { p_order: id, p_stars: n }), 'Thanks, your rating is saved.')) setStars((s) => ({ ...s, [id]: n }));
  }

  // Super admins only. `hold`: PayPal has the money, but it is not in the bank yet.
  async function approve(o: Order, hold = false) {
    const what = `order #${o.id} (${rupees(o.amount)})`;
    let ref: string | null = null;
    if (o.status === 'paid') {
      if (!(await ask({ title: 'Is the PayPal money in our bank?', message: `Approve ${what} only after you see the money in the bank account yourself.`, confirm: 'Approve payment' }))) return;
    } else {
      const value = last.buyer === o.buyer_id ? last.ref : undefined;
      ref = await askText(hold
        ? { title: 'Put this order on hold?', message: `Do this when PayPal has the money for ${what}, but it is not in our bank yet. The buyer and the seller are told to wait.`, input: { label: 'PayPal transaction ID', required: true, value }, confirm: 'Put on hold' }
        : { title: 'Is the money in our bank?', message: `Approve ${what} only after you see the money in the bank account yourself. A screenshot can be faked.`, input: { label: 'Payment reference (UTR)', required: true, value }, confirm: 'Approve payment' });
      if (ref === null) return;
      setLast({ buyer: o.buyer_id, ref });
    }
    if (supabase && report(await supabase.rpc('confirm_payment', { p_id: o.id, p_ref: ref, p_hold: hold }), hold ? 'Order put on hold.' : 'Payment approved.')) void load();
  }

  async function move({ id, status: from }: Order, status: Order['status']) {
    const cancelled = status === 'cancelled';
    const note = await askText(cancelled
      ? { title: 'Cancel this order?', message: `${from === 'agreed' ? '' : 'Send the buyer their money back first. '}The buyer and seller see the reason.`, input: { label: 'Why is it cancelled?', required: true }, confirm: 'Cancel order', cancel: 'Keep order', danger: true }
      : { title: 'Update this order?', message: 'The buyer and seller see the note.', input: { label: 'Note (optional)' }, confirm: 'Update order' });
    if (note === null) return; // pressed Cancel
    if (supabase && report(await supabase.rpc('set_order_status', { p_id: id, p_status: status, p_note: note }), 'Order updated.')) void load();
  }

  async function markPaymentSent(o: Order) {
    const note = await askText({
      title: 'Mark payment sent?',
      message: `Share your payment reference or UTR for order #${o.id} (${rupees(o.amount)}). A super admin will verify the money in our bank before handover.`,
      input: { label: 'Payment reference (optional)' },
      confirm: 'Mark payment sent',
    });
    if (note === null) return;
    if (supabase && report(await supabase.rpc('mark_payment_sent', { p_id: o.id, p_note: note }), 'Payment sent for review.')) void load();
  }

  async function confirmDelivery(o: Order) {
    if (!(await ask({ title: 'Confirm delivery?', message: `Confirm that you received the account for order #${o.id} (${o.token}). After this, a super admin reviews the seller settlement.`, confirm: 'Confirm delivery' }))) return;
    if (supabase && report(await supabase.rpc('confirm_delivery', { p_id: o.id }), 'Delivery confirmed.')) void load();
  }

  async function approveSettlement(o: Order) {
    if (!(await ask({ title: 'Approve settlement review?', message: `Approve settlement for order #${o.id} (seller payout ${rupees(o.payout)}). The assigned mediator can then mark this deal closed.`, confirm: 'Approve settlement' }))) return;
    if (supabase && report(await supabase.rpc('approve_settlement', { p_id: o.id }), 'Settlement review approved.')) void load();
  }

  async function paidOut(o: Order) {
    const ref = await askText({ title: 'Record the payout?', message: `Pay the seller ${rupees(o.payout)} first, by UPI or bank transfer. The seller sees the reference.`,
      input: { label: 'Payout reference (UTR or UPI ref)', required: true }, confirm: 'Record payout' });
    if (ref === null) return;
    if (supabase && report(await supabase.rpc('record_payout', { p_id: o.id, p_ref: ref }), 'Payout recorded.')) void load();
  }

  if (!orders) return <SkeletonRows />;
  if (orders.length === 0) return <p className="muted">No orders yet. An order starts when a buyer presses Buy now, or when a price offer is accepted in a listing chat.</p>;
  const person = (id: string) => {
    const p = people.find((u) => u.id === id);
    return p ? `${p.name} (${p.email})` : 'unknown';
  };
  const date = (iso: string) => new Date(iso).toLocaleDateString('en-IN');
  const shown = orders.filter(group[1]);
  return (
    <>
      {manage && (
        <div className="actions flex-wrap mb-4">
          {GROUPS.map((g) => (
            <button key={g[0]} type="button" className={`btn btn-sm ${group === g ? 'btn-primary' : 'btn-ghost'}`} aria-pressed={group === g} onClick={() => setGroup(g)}>{g[0]} ({orders.filter(g[1]).length})</button>
          ))}
        </div>
      )}
      {shown.length === 0 && <p className="muted">No orders here.</p>}
      {shown.map((o) => {
        const at = stepOf(o);
        const next = NEXT[o.status];
        return (
          <article key={o.id} className="card form mb-4">
            <h3>Order #{o.id} · {o.token} · {rupees(o.amount)}</h3>
            {manage && <p>Buyer: {person(o.buyer_id)}<br />Seller: {person(o.seller_id)}</p>}
            <p className="muted">
              {o.buyer_id === userId ? 'You are the buyer' : o.seller_id === userId ? 'You are the seller' : `Listing BG-${String(o.listing_id).padStart(4, '0')}`}
              {manage && ` · placed ${date(o.created_at)}`} · updated {date(o.updated_at)}{manage && o.conversation_id && <> · <Link className="underline" to={`/admin/chats/${o.conversation_id}`}>chat #{o.conversation_id}</Link></>}
            </p>
            {o.status === 'cancelled' ? (
              <p><strong>Cancelled</strong></p>
            ) : (
              <ol className="order-steps">
                {STEPS.map(([s, name], i) => <li key={s} className={i <= at ? 'done' : ''} aria-current={i === at ? 'step' : undefined}>{name}</li>)}
              </ol>
            )}
            {o.mediator_name && <p className="muted">Assigned mediator: <strong>{o.mediator_name}</strong></p>}
            {o.note && <p className="notice">{o.note}</p>}
            {o.status === 'paid' && <p className="notice">The PayPal payment is on hold until the money is in our bank. Please wait with the handover.</p>}
            {o.status === 'agreed' && o.seller_id === userId && <p className="muted">Waiting for the buyer's payment. Do not hand over the account until this order says Payment received.</p>}
            {o.payout_ref && (o.seller_id === userId || manage) && <p className="muted">Paid out {rupees(o.payout)} · reference <span className="exact">{o.payout_ref}</span></p>}
            {manage && o.rzp_payment_id && <p className="muted">Payment: <span className="exact">{o.rzp_payment_id}</span></p>}
            {manage && (o.mediator_name || o.payment_reviewed_by || o.delivery_confirmed_by || o.settlement_reviewed_by) && (
              <small className="muted">
                Payment review: <strong>{o.payment_reviewed_by ?? 'Pending'}</strong> ·{' '}
                Delivery confirmed: <strong>{o.delivery_confirmed_by ?? 'Pending'}</strong> ·{' '}
                Settlement review: <strong>{o.settlement_reviewed_by ?? 'Pending'}</strong> ·{' '}
                Closed by: <strong>{o.closed_by ?? 'Pending'}</strong>
              </small>
            )}
            {manage && o.status === 'completed' && !o.paid_out_at && <p className="muted">Pay the seller {rupees(o.payout)} · <span className="exact">{payeeText(payees[o.seller_id])}</span></p>}
            {o.buyer_id === userId && o.status === 'agreed' && (
              <div className="actions flex-wrap">
                <Link className="btn btn-primary btn-sm" to={`/pay/${o.id}`}>Pay {rupees(o.amount)}</Link>
                <button className="btn btn-ghost btn-sm" type="button" onClick={() => markPaymentSent(o)}>I have sent payment</button>
              </div>
            )}
            {o.buyer_id === userId && (o.status === 'payment_received' || o.status === 'handover') && !o.delivery_confirmed_at && (
              <div className="actions flex-wrap">
                <button className="btn btn-primary btn-sm" type="button" onClick={() => confirmDelivery(o)}>Confirm delivery</button>
              </div>
            )}
            {o.buyer_id === userId && o.status === 'completed' && (
              <div className="rate" role="group" aria-label="Rate the seller">
                <span>{stars[o.id] ? 'Your rating of the seller:' : 'How was the seller?'}</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" className={n <= (stars[o.id] ?? 0) ? 'on' : undefined} aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={stars[o.id] === n} onClick={() => rate(o.id, n)}>
                    <Star aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}
            {manage && (isOpen(o) || (o.status === 'completed' && !o.paid_out_at)) && (
              <div className="actions flex-wrap">
                {superAdmin && o.status === 'agreed' && <button className="btn btn-primary btn-sm" type="button" onClick={() => approve(o)}>Payment received</button>}
                {superAdmin && o.status === 'agreed' && <button className="btn btn-ghost btn-sm" type="button" onClick={() => approve(o, true)}>PayPal: put on hold</button>}
                {superAdmin && o.status === 'paid' && <button className="btn btn-primary btn-sm" type="button" onClick={() => approve(o)}>The money is in our bank</button>}
                {superAdmin && o.payment_reviewed_at && o.delivery_confirmed_at && !o.settlement_reviewed_at && isOpen(o) && (
                  <button className="btn btn-primary btn-sm" type="button" onClick={() => approveSettlement(o)}>Approve settlement review</button>
                )}
                {next && <button className="btn btn-primary btn-sm" type="button" onClick={() => move(o, next)}>Mark: {STEPS.find(([s]) => s === next)![1]}</button>}
                {o.status === 'completed' && <button className="btn btn-primary btn-sm" type="button" onClick={() => paidOut(o)}>Mark: Payout done</button>}
                {isOpen(o) && <button className="btn btn-ghost btn-sm" type="button" onClick={() => move(o, 'cancelled')}>Cancel order</button>}
              </div>
            )}
            {Array.isArray(o.history) && o.history.length > 0 && (
              <details>
                <summary><small className="muted">Order history ({o.history.length})</small></summary>
                <ol style={{ listStyle: 'none', padding: 0, margin: '0.4rem 0 0', display: 'grid', gap: '0.3rem' }}>
                  {o.history.map((h) => (
                    <li key={h.id} className="card" style={{ padding: '0.35rem 0.65rem' }}>
                      <small><strong>{h.event}</strong> · {h.actorLabel}{h.note ? ` — ${h.note}` : ''}</small>
                    </li>
                  ))}
                </ol>
              </details>
            )}
            {!manage && isOpen(o) && o.status !== 'agreed' && o.status !== 'paid' && <p className="muted">BOSS GRID holds the payment until the account is handed over. Need help? Invite the team in the <Link className="underline" to={o.conversation_id ? `/chat/${o.conversation_id}` : '/chat'}>listing chat</Link>.</p>}
          </article>
        );
      })}
    </>
  );
}
