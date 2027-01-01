import { Link } from 'react-router';

export default function AboutPage() {
  return (
    <section className="section legal">
      <div className="container">
        <h1>About and verification</h1>
        <p>BOSS GRID is a marketplace for Clash of Clans accounts. Buyers pay on the website and BOSS GRID holds the money until the account is handed over, then pays the seller. See <Link to="/escrow">how escrow works</Link>.</p>
        <h2>Three separate checks</h2>
        <p>Each profile shows these one by one. Passing one does not mean the others are done.</p>
        <ul>
          <li><strong>Seller registration:</strong> staff approved the seller's application.</li>
          <li><strong>Evidence review:</strong> staff reviewed the screenshots.</li>
          <li><strong>Ownership verification:</strong> staff checked that the seller owns the account.</li>
        </ul>
        <h2>Prices</h2>
        <p>An account shows the seller's price plus 30% (25% commission and 5% service, which also covers the payment fees), or "Quote pending". For a clan, ask the BOSS GRID team.</p>
      </div>
    </section>
  );
}
