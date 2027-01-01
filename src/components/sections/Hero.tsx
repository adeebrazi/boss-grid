import { Link } from 'react-router';

export default function Hero() {
  return (
    <section className="hero arena">
      <div className="container hero-inner">
        <div className="hero-copy">
          <h1>Enter The Grid</h1>
          <p className="lead">Buy and sell Clash of Clans accounts in India, organised by Town Hall. Pay safely: BOSS GRID holds your money until the account is handed over.</p>
          <div className="actions">
            <Link className="btn btn-primary" to="/accounts">Buy</Link>
            <Link className="btn btn-ghost" to="/sell">Sell</Link>
          </div>
        </div>
        <div className="hero-visual"><img className="hero-logo" src="/assets/logo.webp" alt="BOSS GRID logo" width="800" height="800" fetchPriority="high" /></div>
      </div>
    </section>
  );
}
