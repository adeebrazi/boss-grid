import { lazy } from 'react';
import { useSearchParams } from 'react-router';
import RequireUser from '../components/auth/RequireUser';
import SellIntro from '../components/seller/SellIntro';
import { EMPTY_DRAFT } from '../lib/draft';
import { isAdmin } from '../lib/supabase';

const Sell = lazy(() => import('../components/seller/Sell'));
const ListingWizard = lazy(() => import('../components/seller/ListingWizard'));

export default function SellPage() {
  const [params, setParams] = useSearchParams();
  // /sell?practice: the listing steps with no sign-in and nothing sent. On in development, and in a build only with VITE_PRACTICE=on.
  if ((import.meta.env.DEV || import.meta.env.VITE_PRACTICE === 'on') && params.has('practice'))
    return (
      <section className="section legal">
        <div className="container">
          <h1>Practice listing</h1>
          <p className="notice">Practice mode: no sign-in, and nothing is sent or saved to the database.</p>
          <ListingWizard userId="practice" start={EMPTY_DRAFT} editing={null} practice onClose={() => setParams({})} />
        </div>
      </section>
    );
  return (
    <RequireUser intro={<SellIntro />}>
      {({ user, role }) =>
        isAdmin(role) ? (
          <section className="section auth">
            <div className="container">
              <div className="card auth-card">
                <h1>Separate account required</h1>
                <p className="muted">
                  Admin accounts cannot buy or sell on Boss Grid. Please create or sign in with a separate buyer/seller account to list accounts or clans.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <Sell userId={user.id} verified={false} />
        )
      }
    </RequireUser>
  );
}
