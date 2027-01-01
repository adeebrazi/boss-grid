import { Link } from 'react-router';

export default function EscrowPage() {
  return (
    <section className="section legal">
      <div className="container">
        <h1>How escrow works</h1>
        <p>BOSS GRID holds the buyer's money until the account is handed over. The seller is paid only after that.</p>
        <ol>
          <li><strong>Price agreed:</strong> the buyer presses Buy now on a listed price, or the buyer and seller agree a price in the listing chat.</li>
          <li><strong>Invite the team:</strong> either of you can invite the BOSS GRID team into the chat. The team reads it and guides you both.</li>
          <li><strong>Payment sent:</strong> the BOSS GRID team sends the payment details in the chat, and the buyer pays by UPI or bank transfer in India, or with PayPal from abroad.</li>
          <li><strong>Payment received:</strong> we see the money in our bank account and approve the payment. A PayPal payment waits until it has reached our bank. The money stays with BOSS GRID.</li>
          <li><strong>Account transferred:</strong> the seller hands over the account, with the team guiding.</li>
          <li><strong>Payout done:</strong> BOSS GRID pays the seller their own price and shows them the reference.</li>
        </ol>
        <p>Follow each step in <Link to="/orders">your orders</Link>. Sellers see what they are paid in <Link to="/payouts">their payouts</Link>.</p>
      </div>
    </section>
  );
}
