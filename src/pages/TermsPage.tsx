import { Link } from 'react-router';

export default function TermsPage() {
  return (
    <section className="section legal">
      <div className="container">
        <h1>Terms of service</h1>
        <h2>Supercell</h2>
        <p>BOSS GRID is not affiliated with Supercell. Supercell's terms prohibit buying, selling and transferring accounts.</p>
        <h2>Payments and escrow</h2>
        <p>Buyers in India pay in rupees by UPI or bank transfer. Buyers abroad pay in US dollars through PayPal; the BOSS GRID team tells them the dollar price in the chat before they pay. Payment details come only from the BOSS GRID team, in a chat on this website. An order moves on once we see the money in our bank account. BOSS GRID holds the payment until the account is handed over, then pays the seller their own price. The 30% on top of the seller's price is BOSS GRID's commission and service fee, and it also covers the payment fees. See the <Link to="/refund-policy">refund policy</Link> and the <Link to="/delivery-policy">delivery policy</Link>.</p>
        <h2>Contact and deals</h2>
        <p>Deals happen only through BOSS GRID. Direct deals are at your own risk.</p>
        <h2>Credentials</h2>
        <p>Never share passwords, OTPs or recovery codes with anyone, including us.</p>
      </div>
    </section>
  );
}
