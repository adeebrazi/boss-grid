import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { rupees } from '../../lib/orders';
import { report, supabase } from '../../lib/supabase';
import CopyIcon from '../sellers/CopyIcon';

export type Way = 'upi' | 'bank' | 'paypal';
// What chat_payment answers (supabase/053): the orders still unpaid in a chat, and where they can be paid. A super admin saves those details.
// Null when nothing is left to pay, and for the seller, who never sees the details.
export type Payment = {
  orders: { id: number; token: string; amount: number }[];
  upi?: string; bank?: { account: string; ifsc: string; holder: string; branch?: string }; paypal?: true;
};
const NAMES: Record<Way, string> = { upi: 'UPI', bank: 'Bank transfer', paypal: 'PayPal' };
const HOW: Record<Way, string> = { upi: 'by UPI', bank: 'by bank transfer', paypal: 'with PayPal' };

function PayPalCode({ chat }: { chat: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    void supabase?.rpc('pay_qr', { p_id: chat }).then((r) => { if (report(r)) setSrc(r.data as string | null); });
  }, [chat]);
  return src ? <img className="pay-qr" src={src} alt="PayPal QR code" /> : <span className="sk pay-qr" role="status" aria-label="Loading the PayPal QR code" />;
}

// The payment details the team sent. The message says only which way and for which orders; the details come from chat_payment.
// `payer`: the buyer, or an admin, who sees what the buyer sees. `payment` is undefined until the database has answered.
export function PayCard({ chat, via, orders, payment, payer }: { chat: number; via: Way; orders: number[]; payment: Payment | null | undefined; payer: boolean }) {
  if (!payer) return <span className="bubble-body">BOSS GRID sent the buyer the details to pay {HOW[via]}.</span>;
  if (payment === undefined) return <span className="bubble-body" role="status">Loading the payment details…</span>;
  const due = payment?.orders.filter((o) => orders.includes(o.id)) ?? [];
  if (!payment || !due.length) return <span className="bubble-body">Payment details {HOW[via]}. Nothing left to pay here.</span>;
  if (!payment[via]) return <span className="bubble-body">These payment details are no longer in use. Ask the team here for the new ones.</span>;

  const { upi, bank } = payment;
  const lines = via === 'upi' ? [['UPI ID', upi]] : via === 'bank' ? [['Account holder', bank?.holder], ['Account number', bank?.account], ['IFSC', bank?.ifsc], ['Branch', bank?.branch]] : [];
  return (
    <div className="pay-details">
      <b>Pay {HOW[via]}</b>
      <ul className="pay-list">
        {due.map((o) => <li key={o.id}><span>Order #{o.id} · {o.token}</span> <strong>{rupees(o.amount)}</strong></li>)}
        {due.length > 1 && <li><span>Total to pay</span> <strong>{rupees(due.reduce((sum, o) => sum + o.amount, 0))}</strong></li>}
      </ul>
      {via === 'paypal' && <><PayPalCode chat={chat} /><p>Scan it with the PayPal app. The team tells you the amount in US dollars in this chat.</p></>}
      {lines.length > 0 && (
        <dl>
          {lines.map(([name, value]) => name && value && (
            <div key={name}><dt>{name}</dt><dd><span className="exact">{value}</span>{name !== 'Branch' && <CopyIcon text={value} what={name} />}</dd></div>
          ))}
        </dl>
      )}
      <p>After you pay, send a screenshot of the payment here. The team checks that the money has arrived, then your order moves on.</p>
    </div>
  );
}

// For the team, above the message box: sends the buyer a payment card for the orders they asked about.
export function SharePay({ chat, payment, onSent }: { chat: number; payment: Payment; onSent: () => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const { orders } = payment;
  const chosen = orders.length === 1 ? [orders[0].id] : picked.filter((id) => orders.some((o) => o.id === id));
  const ways = (['upi', 'bank', 'paypal'] as const).filter((way) => payment[way]);

  async function send(via: Way) {
    if (supabase && report(await supabase.rpc('share_payment', { p_id: chat, p_via: via, p_orders: chosen }), 'Payment details sent.')) {
      setPicked([]);
      onSent();
    }
  }

  if (!ways.length) return <small className="muted">The buyer has something to pay, but no payment details are saved yet. A super admin adds them on the <Link className="underline" to="/admin/orders">Orders tab</Link>, then you can send them here.</small>;
  return (
    <div className="chat-share" role="group" aria-label="Send payment details">
      <small>Send payment details for {orders.length === 1 ? `order #${orders[0].id} (${rupees(orders[0].amount)}):` : 'these orders:'}</small>
      {orders.length > 1 && orders.map((o) => (
        <label key={o.id} className="chat-chip">
          <input type="checkbox" checked={chosen.includes(o.id)} onChange={(e) => setPicked(e.target.checked ? [...chosen, o.id] : chosen.filter((id) => id !== o.id))} /> #{o.id} · {rupees(o.amount)}
        </label>
      ))}
      {ways.map((way) => <button key={way} className="btn btn-ghost btn-sm" type="button" disabled={!chosen.length} onClick={() => send(way)}>{NAMES[way]}</button>)}
    </div>
  );
}
