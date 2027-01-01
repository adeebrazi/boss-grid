// Banner colour by the first word of the league.
const HUES: Record<string, number> = { champion: 350, titan: 45, legend: 280, master: 220, crystal: 190, gold: 45, silver: 210 };
const hue = (league: string) => ({ '--hue': HUES[league.split(' ')[0].toLowerCase()] ?? 160 }) as React.CSSProperties;

// Original shield art, not a game badge. For clans without a screenshot, and beside a clan's details.
export default function ClanShield({ level, league }: { level: number; league: string }) {
  return (
    <div className="clan-banner" style={hue(league)}>
      <svg viewBox="0 0 100 116" role="img" aria-label={`Clan level ${level}`}>
        <path d="M50 3 96 20v42c0 27-22 43-46 51C26 105 4 89 4 62V20z" />
        <text x="50" y="52">LEVEL</text>
        <text x="50" y="86" className="num">{level}</text>
      </svg>
    </div>
  );
}
