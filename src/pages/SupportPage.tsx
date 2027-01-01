import { Link } from 'react-router';
import { SUPPORT_EMAIL } from '../lib/contact';
// import { SUPPORT_WHATSAPP } from '../lib/contact'; // WhatsApp off

export default function SupportPage() {
  return (
    <section className="section legal">
      <div className="container">
        <h1>Support</h1>
        <p>BOSS GRID is run by Aayush Agrawal. Talk to the team in any of these ways:</p>
        <ul>
          <li><Link to="/chat/team">Chat with the team</Link> on this website (log in first).</li>
          {/* WhatsApp off
          <li>WhatsApp: <a href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer">+91 88895 55322</a></li>
          */}
          <li>Email: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></li>
        </ul>
        <h2>Complaints</h2>
        <p>Aayush Agrawal handles complaints about orders, payments and refunds. Send yours in the chat or by email with your order number. We confirm your complaint within 48 hours, reply within 5 business days and settle it within one month.</p>
        <h2>Stay safe</h2>
        <ul>
          <li>BOSS GRID never asks for passwords, OTPs or recovery codes.</li>
          <li>Deals happen only through BOSS GRID. Direct deals are at your own risk.</li>
        </ul>
      </div>
    </section>
  );
}
