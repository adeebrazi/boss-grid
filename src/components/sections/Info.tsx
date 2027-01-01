import { MessageSquare, Search, ShieldCheck, Trophy } from 'lucide-react';

const STEPS = [
  [Search, 'Scout', 'Filter by Town Hall and open a profile. No sign-in needed.'],
  [ShieldCheck, 'Inspect', 'See screenshots and each check on its own.'],
  [MessageSquare, 'Enquire', 'Register and chat inside BOSS GRID.'],
  [Trophy, 'Sell', 'Apply as a seller, list your account and it goes live.'],
] as const;

const FAQ = [
  ['Can I buy and pay on this website?', 'Yes. Press Buy now, and the BOSS GRID team sends you the payment details in your chat here: UPI or bank transfer in India, PayPal from abroad. Paying by card on this website is coming soon. Never pay a seller directly: BOSS GRID cannot hold or refund that money. Once we see your money in our bank account, we hold it until the account is handed over, then pay the seller. If the account is not handed over, you get it all back.'],
  ['How do I sell my Clash of Clans account in India?', 'Open Sell and apply as a seller. Once approved, add your screenshots, hero levels and the price you want to receive. Your COC ID is listed as soon as you publish it, and buyers write to you in chat.'],
  ['The account I want is not listed. What now?', 'Set an alert: pick a Town Hall and your budget, and we email you when an account that fits is listed. It is free, and every email has a link that stops it.'],
  ['Is this connected to Supercell?', "No. BOSS GRID is not affiliated with Supercell, and Supercell's terms prohibit buying, selling and transferring accounts."],
  ['How is the price worked out?', "Signed-in members see the price on each account: the seller's price plus 30% (25% commission and 5% service, which also covers the payment fees). \"Quote pending\" means no price yet: ask the team."],
  ['Will you ever ask for my password or OTP?', 'Never. Do not share passwords, OTPs or recovery codes with anyone.'],
];

export function Steps() {
  return (
    <section className="section" aria-labelledby="steps-title">
      <div className="container">
        <div className="section-head"><h2 id="steps-title">Your quest</h2></div>
        <ol className="quest">
          {STEPS.map(([Icon, title, text], i) => (
            <li key={title} className="card">
              <span className="quest-icon"><Icon aria-hidden="true" /></span>
              <small>Stage {i + 1}</small>
              <h3>{title}</h3>
              <p className="muted">{text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section className="section faq" aria-labelledby="faq-title">
      <div className="container">
        <div className="section-head"><h2 id="faq-title">Questions</h2></div>
        <div className="faq-list">
          {FAQ.map(([q, a]) => (
            <details key={q} className="card faq-item">
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
