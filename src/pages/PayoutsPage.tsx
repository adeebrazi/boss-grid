import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import RequireUser from '../components/auth/RequireUser';
import { SkeletonRows } from '../components/layout/Skeleton';
import { rupees, share, STEPS, stepOf } from '../lib/orders';
import type { Order } from '../lib/orders';
import { report, supabase } from '../lib/supabase';

type Details = { upi: string | null; account: string | null; ifsc: string | null; holder: string | null };

function PayoutDetails({ userId }: { userId: string }) {
  const [details, setDetails] = useState<Details | null | undefined>();
  const [bank, setBank] = useState(false);
  const load = useCallback(async () => {
    if (!supabase) return;
    const r = await supabase.from('payout_details').select('upi,account,ifsc,holder').eq('seller_id', userId).maybeSingle();
    if (report(r)) { setDetails(r.data as Details | null); setBank(!!r.data?.account); }
  }, [userId]);
  useEffect(() => { void Promise.resolve().then(load); }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const get = (k: string) => (bank === (k !== 'upi') ? String(f.get(k) ?? '') : null);
    if (supabase && report(await supabase.rpc('set_payout_details', { p_upi: get('upi'), p_account: get('account'), p_ifsc: get('ifsc'), p_holder: get('holder') }), 'Payout details saved.')) void load();
  }

  if (details === undefined) return <SkeletonRows />;
  return (
    <form className="card form mb-4" onSubmit={save}>
      <h2>Where we pay you</h2>
      {!details && <p className="notice">Add your payout details so we can pay you.</p>}
      <p className="muted">Only you and the BOSS GRID super admins can see these.</p>
      <div className="actions" role="radiogroup" aria-label="How to pay you">
        <label><input type="radio" name="how" checked={!bank} onChange={() => setBank(false)} /> UPI</label>
        <label><input type="radio" name="how" checked={bank} onChange={() => setBank(true)} /> Bank account</label>
      </div>
      {bank ? (
        <>
          <label className="field">Account holder name<input className="input exact" name="holder" required minLength={2} maxLength={80} defaultValue={details?.holder ?? ''} /></label>
          <label className="field">Account number<input className="input exact" name="account" required inputMode="numeric" pattern="[0-9]{9,18}" defaultValue={details?.account ?? ''} /></label>
          <label className="field">IFSC<input className="input exact" name="ifsc" required pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}" defaultValue={details?.ifsc ?? ''} /></label>
        </>
      ) : (
        <label className="field">UPI ID<input className="input exact" name="upi" required placeholder="name@bank" defaultValue={details?.upi ?? ''} /></label>
      )}
      <button className="btn btn-primary" type="submit">Save payout details</button>
    </form>
  );
}

function Sales({ userId }: { userId: string }) {
  const [sales, setSales] = useState<Order[] | null>(null);
  useEffect(() => {
    if (!supabase) return;
    void supabase.from('orders').select('*').eq('seller_id', userId).neq('status', 'cancelled').order('id', { ascending: false })
      .then((r) => { if (report(r)) setSales((r.data ?? []) as Order[]); });
  }, [userId]);
  if (!sales) return <SkeletonRows />;
  if (sales.length === 0) return <p className="muted">No sales yet. When a buyer pays for one of your accounts, it shows here.</p>;
  return (
    <>
      {sales.map((o) => (
        <article key={o.id} className="card form mb-4">
          <h3>Order #{o.id} · {o.token}</h3>
          <p>Buyer paid {rupees(o.amount)} · BOSS GRID 30% (includes payment fees) −{rupees(share(o))} · <strong>Your payout {rupees(o.payout)}</strong></p>
          <p className="muted">{STEPS[stepOf(o)][1]}{o.payout_ref ? ` · reference ${o.payout_ref}` : o.status === 'completed' ? ' · payout pending' : ''}</p>
        </article>
      ))}
    </>
  );
}

export default function PayoutsPage() {
  return (
    <RequireUser>
      {({ user }) => (
        <section className="section legal">
          <div className="container">
            <h1>Your payouts</h1>
            <p>You get your own price. The buyer pays it plus 30%, which covers the BOSS GRID commission and the payment fees. We pay you once the account is handed over.</p>
            <PayoutDetails userId={user.id} />
            <h2>Your sales</h2>
            <Sales userId={user.id} />
          </div>
        </section>
      )}
    </RequireUser>
  );
}
