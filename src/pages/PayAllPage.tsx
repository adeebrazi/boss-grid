import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';
import RequireUser from '../components/auth/RequireUser';
import { SkeletonPage } from '../components/layout/Skeleton';
import PayChoice from '../components/orders/PayChoice';
import { rupees } from '../lib/orders';
import { report, supabase } from '../lib/supabase';

type Info = { id: number; token: string; amount: number; status: string };

// "7,8,9" is the orders of Buy all. Anything but 1 to 10 different whole numbers is not a list of orders.
function parseIds(param = ''): number[] | null {
  const ids = param.split(',').map(Number);
  return ids.length <= 10 && ids.every((n) => Number.isInteger(n) && n > 0) && new Set(ids).size === ids.length ? ids : null;
}

function PayAll({ ids }: { ids: number[] | null }) {
  const [rows, setRows] = useState<Info[] | undefined>();
  useEffect(() => {
    if (!supabase || !ids) return;
    void supabase.rpc('pay_orders_info', { p_ids: ids }).then((r) => { if (report(r)) setRows((r.data ?? []) as Info[]); });
  }, [ids]);

  const orders = ids && rows?.length === ids.length ? rows : null; // the buyer's own, every one of them
  const total = (orders ?? []).reduce((sum, order) => sum + order.amount, 0);

  if (ids && rows === undefined) return <SkeletonPage />;
  return (
    <section className="section legal">
      <div className="container">
        <h1>Pay for your cart</h1>
        {!orders ? (
          <p>These orders were not found. See <Link to="/orders">your orders</Link>.</p>
        ) : orders.some((order) => order.status !== 'agreed') ? (
          <p>Some of these orders are already paid or were cancelled. See <Link to="/orders">your orders</Link>, then buy the rest again from your cart.</p>
        ) : (
          <article className="card form pay-card">
            <ul className="pay-list">
              {orders.map((order) => (
                <li key={order.id}><span>Order #{order.id} · account {order.token}</span> <strong>{rupees(order.amount)}</strong></li>
              ))}
            </ul>
            <p className="pay-total">Total to pay: <strong>{rupees(total)}</strong></p>
            <p className="notice">Your money is held by BOSS GRID until each account is handed over to you. If an account is not handed over, you get its money back.</p>
            <PayChoice orders={orders.map((order) => order.id)} total={total} />
          </article>
        )}
      </div>
    </section>
  );
}

export default function PayAllPage() {
  const param = useParams().ids;
  const ids = useMemo(() => parseIds(param), [param]);
  return <RequireUser>{() => <PayAll ids={ids} />}</RequireUser>;
}
