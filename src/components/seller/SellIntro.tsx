import { SignInOptions } from '../auth/RequireUser';

// What visitors, and search engines, read on /sell. Signed-in people get the seller form or their listings instead.
export default function SellIntro() {
  return (
    <section className="section legal">
      <div className="container">
        <h1>Sell your Clash of Clans account</h1>
        <p className="lead">List your COC ID or clan for buyers in India. You name the price you want to receive, and you chat with buyers here.</p>
        <ol className="sell-steps">
          <li><strong>Apply as a seller:</strong> sign in and send the short seller form. The team approves it before you can list.</li>
          <li><strong>List your account:</strong> add your Town Hall, hero levels, XP and screenshots. It goes live as soon as you publish it.</li>
          <li><strong>Set your price:</strong> you enter what you want to receive. Buyers pay that plus 30%, which covers our commission and the payment fees.</li>
          <li><strong>Hand over and get paid:</strong> BOSS GRID holds the buyer's money. Once the account is handed over, you are paid your price.</li>
        </ol>
        <div className="card auth-card sell-start">
          <h2>Start here</h2>
          <p className="muted">After signing in, open Sell in the menu. Only your name and email are received.</p>
          <SignInOptions />
        </div>
      </div>
    </section>
  );
}
