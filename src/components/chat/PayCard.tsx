import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { rupees } from '../../lib/orders';
import { report, supabase } from '../../lib/supabase';
import CopyIcon from '../sellers/CopyIcon';

export type Way = 'upi' | 'bank' | 'paypal' | 'custom';
export type ApprovedPayOption = {
  id: string;
  kind: Way;
  label: string;
  upi?: string;
  holder?: string;
  account?: string;
  ifsc?: string;
  branch?: string;
  handle?: string;
  instructions?: string;
  has_qr?: boolean;
};
// What chat_payment answers: the orders still unpaid in a chat, and approved payment options.
// A super admin manages those options in /admin/orders. Null when nothing is left to pay, and for the seller.
export type Payment = {
  orders: { id: number; token: string; amount: number }[];
  options?: ApprovedPayOption[];
  upi?: string; bank?: { account: string; ifsc: string; holder: string; branch?: string }; paypal?: true;
};
const NAMES: Record<Way, string> = { upi: 'UPI', bank: 'Bank transfer', paypal: 'PayPal', custom: 'Payment' };
const HOW: Record<Way, string> = { upi: 'by UPI', bank: 'by bank transfer', paypal: 'with PayPal', custom: 'with the instructions below' };

function PayQrCode({ chat, optionId, label }: { chat: number; optionId?: string | null; label: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const args = optionId ? { p_id: chat, p_option_id: optionId } : { p_id: chat };
    void supabase?.rpc('pay_qr', args).then((r) => { if (report(r)) setSrc(r.data as string | null); });
  }, [chat, optionId]);
  return src ? <img className="pay-qr" src={src} alt={label} /> : <span className="sk pay-qr" role="status" aria-label={`Loading ${label}`} />;
}

// The payment details the team sent. The message says only which way/option and for which orders; the details come from chat_payment.
// `payer`: the buyer, or an admin, who sees what the buyer sees. `payment` is undefined until the database has answered.
export function PayCard({
  chat, via, orders, payment, payer, optionId, optionLabel,
}: {
  chat: number; via: Way; orders: number[]; payment: Payment | null | undefined; payer: boolean; optionId?: string | null; optionLabel?: string | null;
}) {
  if (!payer) return <span className="bubble-body">BOSS GRID sent the buyer the details to pay {optionLabel ? `via ${optionLabel}` : HOW[via]}.</span>;
  if (payment === undefined) return <span className="bubble-body" role="status">Loading the payment details…</span>;
  const due = payment?.orders.filter((o) => orders.includes(o.id)) ?? [];
  if (!payment || !due.length) return <span className="bubble-body">Payment details {HOW[via]}. Nothing left to pay here.</span>;

  const opt = optionId ? payment.options?.find((o) => o.id === optionId) : undefined;
  const hasLegacy = via !== 'custom' && Boolean(payment[via]);
  if (!opt && !hasLegacy) return <span className="bubble-body">These payment details are no longer in use. Ask the team here for the new ones.</span>;

  const { upi, bank } = payment;
  const lines: [string, string | undefined][] = opt
    ? opt.kind === 'upi'
      ? [['UPI ID', opt.upi]]
      : opt.kind === 'bank'
        ? [['Account holder', opt.holder], ['Account number', opt.account], ['IFSC', opt.ifsc], ['Branch', opt.branch]]
        : opt.kind === 'paypal'
          ? [['PayPal', opt.handle]]
          : []
    : via === 'upi'
      ? [['UPI ID', upi]]
      : via === 'bank'
        ? [['Account holder', bank?.holder], ['Account number', bank?.account], ['IFSC', bank?.ifsc], ['Branch', bank?.branch]]
        : [];
  const showQr = opt ? Boolean(opt.has_qr) : via === 'paypal';
  const qrAlt = opt ? `${opt.label} QR code` : 'PayPal QR code';

  return (
    <div className="pay-details">
      <b>{opt ? `Pay via ${opt.label}` : `Pay ${HOW[via]}`}</b>
      <ul className="pay-list">
        {due.map((o) => <li key={o.id}><span>Order #{o.id} · {o.token}</span> <strong>{rupees(o.amount)}</strong></li>)}
        {due.length > 1 && <li><span>Total to pay</span> <strong>{rupees(due.reduce((sum, o) => sum + o.amount, 0))}</strong></li>}
      </ul>
      {showQr && <PayQrCode chat={chat} optionId={opt?.id} label={qrAlt} />}
      {via === 'paypal' && !opt?.instructions && <p>Scan it with the PayPal app. The team tells you the amount in US dollars in this chat.</p>}
      {opt?.instructions && <p>{opt.instructions}</p>}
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

// For the team, above the message box: sends the buyer an approved payment card for the orders they asked about.
export function SharePay({ chat, payment, onSent }: { chat: number; payment: Payment; onSent: () => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const { orders } = payment;
  const chosen = orders.length === 1 ? [orders[0].id] : picked.filter((id) => orders.some((o) => o.id === id));
  const dynamicOptions = Array.isArray(payment.options) && payment.options.length > 0 ? payment.options : null;
  const legacyWays = (['upi', 'bank', 'paypal'] as const).filter((way) => payment[way]);

  async function sendLegacy(via: Way) {
    if (supabase && report(await supabase.rpc('share_payment', { p_id: chat, p_via: via, p_orders: chosen }), 'Payment details sent.')) {
      setPicked([]);
      onSent();
    }
  }

  async function sendOption(opt: ApprovedPayOption) {
    if (supabase && report(await supabase.rpc('share_payment', { p_id: chat, p_via: opt.kind, p_orders: chosen, p_option_id: opt.id }), 'Payment details sent.')) {
      setPicked([]);
      onSent();
    }
  }

  if (!dynamicOptions && !legacyWays.length) {
    return <small className="muted">The buyer has something to pay, but no payment details are saved yet. A super admin adds them on the <Link className="underline" to="/admin/orders">Orders tab</Link>, then you can send them here.</small>;
  }
  return (
    <div className="chat-share" role="group" aria-label="Send payment details">
      <small>Send payment details for {orders.length === 1 ? `order #${orders[0].id} (${rupees(orders[0].amount)}):` : 'these orders:'}</small>
      {orders.length > 1 && orders.map((o) => (
        <label key={o.id} className="chat-chip">
          <input type="checkbox" checked={chosen.includes(o.id)} onChange={(e) => setPicked(e.target.checked ? [...chosen, o.id] : chosen.filter((id) => id !== o.id))} /> #{o.id} · {rupees(o.amount)}
        </label>
      ))}
      {dynamicOptions
        ? dynamicOptions.map((opt) => (
          <button key={opt.id} className="btn btn-ghost btn-sm" type="button" disabled={!chosen.length} onClick={() => sendOption(opt)}>{opt.label}</button>
        ))
        : legacyWays.map((way) => (
          <button key={way} className="btn btn-ghost btn-sm" type="button" disabled={!chosen.length} onClick={() => sendLegacy(way)}>{NAMES[way]}</button>
        ))}
    </div>
  );
}
