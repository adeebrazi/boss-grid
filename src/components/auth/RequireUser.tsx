import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { useBack } from '../../lib/back';
import { mayBeSignedIn, signInWithGoogle, useAuth } from '../../lib/supabase';
import type { Auth } from '../../lib/supabase';

export function GoogleButton() {
  const back = useBack();
  return (
    <button className="btn btn-primary" type="button" onClick={async () => { const error = await signInWithGoogle(back); if (error) toast.error(error); }}>
      Sign in with Google
    </button>
  );
}

// Every way in, for pages that need a signed-in person. Where signing in lands: src/lib/back.ts.
export function SignInOptions() {
  const state = { back: useBack() };
  return (
    <>
      <GoogleButton />
      <p className="auth-links"><Link to="/login" state={state}>Log in with email</Link><Link to="/register" state={state}>Register</Link></p>
    </>
  );
}

// Shows the page to signed-in people; others are asked to sign in, or read the intro when the page has one.
// This is only for convenience: the database checks every read and write itself.
export default function RequireUser({ children, intro }: { children: (auth: Auth & { user: NonNullable<Auth['user']> }) => ReactNode; intro?: ReactNode }) {
  const auth = useAuth();
  if (auth.loading && (!intro || mayBeSignedIn())) return <p className="auth-wait">Checking your session…</p>;
  if (!auth.user)
    return intro ?? (
      <section className="section auth">
        <div className="container">
          <div className="card auth-card">
            <h1>Sign in to continue</h1>
            <p className="muted">Only your name and email are received.</p>
            <SignInOptions />
          </div>
        </div>
      </section>
    );
  return children({ ...auth, user: auth.user });
}
