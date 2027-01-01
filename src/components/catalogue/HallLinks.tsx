import { Link } from 'react-router';
import { hallCounts, hallPath } from '../../lib/halls';

// Links to each Town Hall's own page (Hall.tsx).
export default function HallLinks({ accounts, except }: { accounts: { townHall: number }[]; except?: number }) {
  const halls = hallCounts(accounts).filter(({ th }) => th !== except);
  if (!halls.length) return null;
  return (
    <nav className="hall-links" aria-label="Accounts by Town Hall">
      <h2>Accounts by Town Hall</h2>
      <ul>{halls.map(({ th, count }) => <li key={th}><Link to={hallPath(th)}>Town Hall {th} ({count})</Link></li>)}</ul>
    </nav>
  );
}
