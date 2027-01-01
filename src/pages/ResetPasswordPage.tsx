import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { RECOVERING, report, supabase, useAuth } from '../lib/supabase';

// The link in the "reset your password" email opens here, already signed in for this one change.
export default function ResetPasswordPage() {
  const { loading, user } = useAuth();
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const data = new FormData(event.currentTarget);
    const password = String(data.get('password'));
    if (password !== data.get('again')) return void toast.error('The two passwords are not the same.');
    setBusy(true);
    const ok = report(await supabase.auth.updateUser({ password }), 'New password saved. You are logged in.');
    setBusy(false);
    if (!ok) return;
    localStorage.removeItem(RECOVERING);
    navigate('/', { replace: true });
  }

  return (
    <section className="section auth">
      <div className="container">
        <div className="card auth-card">
          {loading ? <p>Checking your link…</p> : !user ? (
            <>
              <h1>This link has expired</h1>
              <p className="muted">Reset links work once, for 15 minutes. Ask for a new one.</p>
              <p className="auth-links"><Link className="btn btn-primary" to="/forgot-password">Send a new link</Link></p>
            </>
          ) : (
            <>
              <h1>Set a new password</h1>
              <p className="muted">For {user.email}. Your BOSS GRID password, never a game password.</p>
              <form className="form" onSubmit={save}>
                <label className="field"><span className="req">New password</span><input className="input" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} /></label>
                <label className="field"><span className="req">Repeat new password</span><input className="input" name="again" type="password" autoComplete="new-password" required minLength={8} maxLength={72} /></label>
                <button className="btn btn-primary" type="submit" disabled={busy}>Save new password</button>
              </form>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
