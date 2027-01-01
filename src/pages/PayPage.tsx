import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import RequireUser from '../components/auth/RequireUser';
import { SkeletonPage } from '../components/layout/Skeleton';
import PayChoice from '../components/orders/PayChoice';
import { report, supabase } from '../lib/supabase';

type Info = { id: number; token: string; amount: number; status: string };

function Pay({ id }: { id: number }) {
  const [info, setInfo] = useState<Info | null | undefined>();
  useEffect(() => {
    if (!supabase) return;
    void supabase.rpc('pay_order_info', { p_id: id }).then((r) => { if (report(r)) setInfo(((r.data ?? []) as Info[])[0] ?? null); });
  }, [id]);

  if (info === undefined) return <SkeletonPage />;
  return (
    <section className="section legal">
      <div className="container">
        <h1>Pay for your order</h1>
        {!info ? (
          <p>This order was not found. See <Link to="/orders">your orders</Link>.</p>
        ) : info.status !== 'agreed' ? (
          <p>Order #{info.id} is already paid. Follow it in <Link to="/orders">your orders</Link>.</p>
        ) : (
          <article className="card form pay-card">
            <p className="muted">Order #{info.id} · account {info.token}</p>
            <p className="pay-total">Total to pay: <strong>₹{info.amount.toLocaleString('en-IN')}</strong></p>
            <p className="notice">Your money is held by BOSS GRID until the account is handed over to you. If it is not handed over, you get it all back.</p>
            <PayChoice orders={[info.id]} total={info.amount} />
          </article>
        )}
      </div>
    </section>
  );
}

export default function PayPage() {
  const { id } = useParams();
  return <RequireUser>{() => <Pay id={Number(id)} />}</RequireUser>;
}
