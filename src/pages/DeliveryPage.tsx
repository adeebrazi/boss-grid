import { SUPPORT_EMAIL } from '../lib/contact';

export default function DeliveryPage() {
  return (
    <section className="section legal">
      <div className="container">
        <h1>Delivery policy</h1>
        <h2>Nothing is shipped</h2>
        <p>BOSS GRID deals in Clash of Clans accounts. Nothing physical is sent: the account is handed over online.</p>
        <h2>How the account is handed over</h2>
        <p>Once your payment is received, the seller hands the account over in the listing chat, guided by the BOSS GRID team. Change the account's email and password straight away.</p>
        <h2>How long it takes</h2>
        <p>We aim to complete the handover 12 to 24 hours after we receive your payment. If it is not handed over, you get a full refund (see the refund policy).</p>
        <h2>Questions</h2>
        <p>Write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
      </div>
    </section>
  );
}
