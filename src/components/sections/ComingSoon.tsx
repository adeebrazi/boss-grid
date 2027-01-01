import { useAutoScroll } from '../../lib/autoScroll';

const GAMES = [
  ['Clash Royale', 'clash-royale'],
  ['Brawl Stars', 'brawl-stars'],
  ['PUBG Mobile', 'pubg-mobile'],
  ['BGMI', 'bgmi'],
  ['Free Fire', 'free-fire'],
  ['Hay Day', 'hay-day'],
  ['Pokémon GO', 'pokemon-go'],
];

export default function ComingSoon() {
  const row = useAutoScroll<HTMLDivElement>(30);
  return (
    <section id="more-games" className="section">
      <div className="container">
        <h2>More games</h2>
        <p className="muted">Accounts for these games are not listed yet.</p>
        {/* two copies side by side, so the moving row has no gap when it starts again; it can be scrolled by hand too */}
        <div className="games" ref={row}>
          <ul>
            {[...GAMES, ...GAMES].map(([name, file], i) => (
              <li className="card" key={i} aria-hidden={i >= GAMES.length || undefined}>
                <img src={`/games/${file}.webp`} alt="" width="96" height="96" draggable={false} />
                <h3>{name}</h3>
                <span className="badge">Coming soon</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="muted"><small>Game names and icons belong to their owners. BOSS GRID is not affiliated with them.</small></p>
      </div>
    </section>
  );
}
