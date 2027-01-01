import { CircleCheck, CircleDashed, FileSearch, KeyRound, UserCheck } from 'lucide-react';
import type { Profile } from '../../lib/catalogue';

// Three separate checks, never one "verified" badge.
export default function Checks({ checks }: { checks: Profile['checks'] }) {
  const rows = [
    ['Seller', 'Seller registration', checks.sellerRegistration, UserCheck],
    ['Evidence', 'Evidence review', checks.evidenceReview, FileSearch],
    ['Owner', 'Ownership verification', checks.ownership, KeyRound],
  ] as const;
  return (
    <ul className="check-icons">
      {rows.map(([short, label, done, Icon]) => {
        const text = `${label}: ${done ? 'confirmed' : 'not confirmed'}`;
        const Mark = done ? CircleCheck : CircleDashed;
        return (
          <li key={label} className={done ? 'done' : ''} title={text}>
            <Icon aria-hidden="true" />
            <span aria-hidden="true">{short}</span>
            <Mark aria-hidden="true" />
            <span className="sr-only">{text}</span>
          </li>
        );
      })}
    </ul>
  );
}
