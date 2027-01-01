import { SUPPORT_EMAIL } from '../lib/contact';

export default function RefundPage() {
  return (
    <section className="section legal">
      <div className="container">
        <h1>Refund and cancellation policy</h1>
        <h2>Before you pay</h2>
        <p>An order can be cancelled at any time before payment. Ask the BOSS GRID team in the listing chat.</p>
        <h2>If the account is not handed over</h2>
        <p>BOSS GRID holds your payment until the account is handed over. If the seller cannot hand it over, the order is cancelled and you get the full amount back. BOSS GRID pays the payment fees.</p>
        <h2>After the handover</h2>
        <p>Once the account is handed over and the order is completed, the payment cannot be refunded.</p>
        <h2>Disputes</h2>
        <p>Invite the BOSS GRID team into the listing chat, or write to <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. The team looks at the chat and decides.</p>
        <h2>How refunds are paid</h2>
        <p>We start your refund within 5 working days of cancelling the order. The money goes back the way you paid: to your UPI account, card, bank or PayPal. Banks usually take 5 to 7 working days to show it.</p>
      </div>
    </section>
  );
}
