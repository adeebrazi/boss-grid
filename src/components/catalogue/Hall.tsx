import { Link } from 'react-router';
import { useCatalogue } from '../../lib/catalogue';
import { ACCOUNT_SORTS, sorted } from '../../lib/filters';
import { hallHeroes, hallIntro } from '../../lib/halls';
import { useAuth } from '../../lib/supabase';
import AlertBox from '../alerts/AlertBox';
import { SkeletonCards } from '../layout/Skeleton';
import { AccountCard } from './Catalogue';
import HallLinks from './HallLinks';

// One Town Hall's own page (/accounts/th17), for people who search for exactly that. worker/site.ts writes the same facts.
export default function Hall({ th }: { th: number }) {
  const { data, failed } = useCatalogue();
  const auth = useAuth();
  const here = sorted(data?.profiles.filter((p) => p.townHall === th) ?? [], ACCOUNT_SORTS, new URLSearchParams());
  return (
    <section className="section hall">
      <div className="container">
        <p><Link to="/accounts">← Back to accounts</Link></p>
        <h1>Town Hall {th} accounts</h1>
        {failed && <p role="alert">Could not load the accounts. Please try again.</p>}
        {!data && !failed && <SkeletonCards />}
        {data && (
          <>
            <p className="lead">{hallIntro(th, here)}</p>
            <div className="hall-grid acc-grid">{here.map((p) => <AccountCard key={p.reference} p={p} auth={auth} />)}</div>
            <AlertBox hall={th} price={null} />
            <div className="hall-links">
              <h2>Highest hero levels at Town Hall {th}</h2>
              <ul className="facts">{hallHeroes(th).map((hero) => <li key={hero}>{hero}</li>)}</ul>
            </div>
            <HallLinks accounts={data.profiles} except={th} />
          </>
        )}
      </div>
    </section>
  );
}
