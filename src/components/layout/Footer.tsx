import { Mail, MessageCircle } from 'lucide-react';
import { Link } from 'react-router';
import { SUPPORT_EMAIL } from '../../lib/contact';
// import { SUPPORT_WHATSAPP } from '../../lib/contact'; // WhatsApp off
// import { WhatsApp } from './SupportButton'; // WhatsApp off

const COLUMNS = [
  ['Marketplace', [['/accounts', 'Accounts'], ['/clans', 'Clans'], ['/sellers', 'Sellers'], ['/sell', 'Sell'], ['/alerts', 'Email alerts'], ['/escrow', 'How escrow works']]],
  ['Help', [['/how-it-works', 'How it works'], ['/support', 'Support'], ['/about', 'About']]],
  ['Legal', [['/privacy', 'Privacy'], ['/terms', 'Terms'], ['/refund-policy', 'Refund policy'], ['/delivery-policy', 'Delivery policy']]],
] as const;

const ABOUT = 'Clash of Clans account profiles, organised by Town Hall. Pay safely: BOSS GRID holds your money until the account is handed over.';
const LEGAL = "Unofficial. Not affiliated with or endorsed by Supercell. Supercell's terms prohibit buying, selling and transferring accounts.";

function Columns() {
  return COLUMNS.map(([title, links]) => (
    <nav key={title} aria-label={title}>
      <h2>{title}</h2>
      <ul>{links.map(([to, label]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul>
    </nav>
  ));
}

function ContactIcons() {
  return (
    <div className="footer-social">
      {/* WhatsApp off
      <a className="wa" href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp us" title="WhatsApp us"><WhatsApp /></a>
      */}
      <a href={`mailto:${SUPPORT_EMAIL}`} aria-label={`Email ${SUPPORT_EMAIL}`} title={SUPPORT_EMAIL}><Mail size={18} aria-hidden="true" /></a>
      <Link to="/chat/team" aria-label="Chat with the team" title="Chat with the team"><MessageCircle size={18} aria-hidden="true" /></Link>
    </div>
  );
}

const Maker = () => <p>Made and Maintained by: Cybernetic Crusaders Labs</p>;

export default function Footer() {
  return (
    <footer className="footer">
      {/* Sample 15: giant wordmark, yellow. In use. */}
      <div className="container">
        <div className="footer-top">
          <div className="footer-about">
            <p>{ABOUT}</p>
            <ContactIcons />
          </div>
          <Columns />
        </div>
        <p className="footer-giant" aria-hidden="true">BOSS GRID</p>
        <p className="footer-legal">{LEGAL}</p>
        <p className="footer-legal footer-access">Everything stored on BOSS GRID, private details included, can be read by its super admins. <Link to="/privacy#super-admins">See who they are</Link>.</p>
        <div className="footer-bottom">
          <p>© 2026 Boss Grid</p>
          <Maker />
        </div>
      </div>

      {/* Sample 40: gold strip at the bottom. To use it, comment out the sample 15 block above and uncomment this one.
      <div className="container">
        <div className="footer-top">
          <div className="footer-about">
            <Link className="brand" to="/"><img className="brand-logo" src="/assets/logo-mark.png" alt="" />Boss Grid</Link>
            <p>{ABOUT}</p>
            <ContactIcons />
          </div>
          <Columns />
        </div>
        <p className="footer-legal">{LEGAL}</p>
      </div>
      <div className="footer-strip">
        <div className="container">
          <p>© 2026 Boss Grid</p>
          <Maker />
        </div>
      </div>
      */}
    </footer>
  );
}
