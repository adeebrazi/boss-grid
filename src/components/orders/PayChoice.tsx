import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { askToPay } from '../../lib/chatRules';
import { rupees } from '../../lib/orders';
import { payWays, payWith } from '../../lib/pay';
import type { Ways } from '../../lib/pay';
import { tellTeam } from '../../lib/tellTeam';

// The end of both payment pages: a button for each payment company that is open. When none is, the buyer asks for the payment details:
// the team sends them in the buyer's chat with it, and a super admin approves the payment by hand.
export default function PayChoice({ orders, total }: { orders: number[]; total: number }) {
  const [ways, setWays] = useState<Ways | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    payWays(total).then(setWays, () => setWays({ cashfree: false, paypal: null }));
  }, [total]);

  async function pay(via: 'cashfree' | 'paypal') {
    setBusy(true);
    try {
      await payWith(via, orders);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false); // also when it worked: the Back button can bring this page back as it was
    }
  }

  async function askTeam() {
    setBusy(true);
    if (await tellTeam([askToPay(orders)])) void navigate('/chat/team');
    setBusy(false);
  }

  if (ways === null) return <p className="muted" role="status">Checking how you can pay…</p>;
  if (!ways.cashfree && !ways.paypal) {
    return (
      <>
        <p>The BOSS GRID team sends you the details in your chat here: UPI or bank transfer in India, PayPal from abroad.</p>
        <button className="btn btn-primary" type="button" disabled={busy} onClick={askTeam}>Get the payment details</button>
        <p className="muted">Already asked? <Link to="/chat/team">Open your chat with the team</Link>. Never pay to details that anyone else gives you.</p>
        <p className="muted">Your order moves on once we see the money in our bank account. With PayPal that can take several days.</p>
        <p className="muted">By paying, you agree to our <Link to="/terms">terms</Link> and <Link to="/refund-policy">refund policy</Link>. Our <Link to="/privacy">privacy policy</Link> says what a payment shows us.</p>
      </>
    );
  }
  return (
    <>
      <p className="muted">
        By paying, you agree to our <Link to="/terms">terms</Link> and <Link to="/refund-policy">refund policy</Link>, and to us sharing your email address, phone number and order details with the payment company you pick, as our <Link to="/privacy">privacy policy</Link> explains.
      </p>
      {ways.cashfree && (
        <>
          <button className="btn btn-primary" type="button" disabled={busy} onClick={() => pay('cashfree')}>Pay {rupees(total)}</button>
          <p>In India: pay in rupees by UPI, card or net banking, through Cashfree. Nothing is added at checkout.</p>
        </>
      )}
      {ways.paypal && (
        <>
          <button className={ways.cashfree ? 'btn btn-ghost' : 'btn btn-primary'} type="button" disabled={busy} onClick={() => pay('paypal')}>Pay US${ways.paypal} with PayPal</button>
          <p>Outside India: pay in US dollars through PayPal. If your money is in another currency, PayPal or your bank converts it and may charge for that.</p>
        </>
      )}
    </>
  );
}
