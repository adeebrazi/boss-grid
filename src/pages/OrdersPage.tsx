import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import RequireUser from '../components/auth/RequireUser';
import { SkeletonRows } from '../components/layout/Skeleton';
import Orders from '../components/orders/Orders';
import { checkPayment } from '../lib/pay';

const RESULT = {
  paid: 'Your payment arrived, and the BOSS GRID team guides the handover. If an order below is cancelled, you get its money back.',
  waiting: 'PayPal is still checking your payment. Do not pay again: your order updates by itself.',
  unpaid: 'No payment has arrived yet. If money has left your account, do not pay again: your order updates by itself. Otherwise, you can still pay below.',
};

export default function OrdersPage() {
  const [params] = useSearchParams();
  const ref = params.get('ref') ?? params.get('token'); // back from Cashfree or PayPal, also when the buyer cancelled there
  const [result, setResult] = useState<keyof typeof RESULT | null>(null);
  useEffect(() => {
    if (ref) void checkPayment(ref).catch(() => 'unpaid' as const).then(setResult);
  }, [ref]);
  return (
    <RequireUser>
      {({ user }) => (
        <section className="section legal">
          <div className="container">
            <h1>Your orders</h1>
            {ref && <p className="notice" role="status">{result ? RESULT[result] : 'Checking your payment…'}</p>}
            {ref && !result ? <SkeletonRows /> : <Orders userId={user.id} mine />}
          </div>
        </section>
      )}
    </RequireUser>
  );
}
