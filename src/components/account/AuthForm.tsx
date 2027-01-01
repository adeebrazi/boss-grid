import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useLocation } from 'react-router';
import { toast } from 'sonner';
import { firebaseEnabled, firebaseRegisterWithEmail, firebaseResetPassword, firebaseSignInWithEmail } from '../../lib/firebase';
import { GoogleButton } from '../auth/RequireUser';
import Turnstile, { CAPTCHA } from '../auth/Turnstile';

// Register and log in with email and password, or with Google. Where signing in lands: src/lib/back.ts.
// `forgot` emails a link to /reset-password (sent by Supabase Auth through the Zoho SMTP account).
export default function AuthForm({ mode }: { mode: 'login' | 'register' | 'forgot' }) {
  const register = mode === 'register';
  const forgot = mode === 'forgot';
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const { state } = useLocation(); // the page to go on to, handed from one form to the next

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email')).trim();
    const password = String(form.get('password'));
    if (!firebaseEnabled) return void toast.error('Sign-in is not set up on this build.');
    setBusy(true);
    if (forgot) {
      const err = await firebaseResetPassword(email);
      setBusy(false);
      return err ? void toast.error(err) : setSent(true);
    }
    if (register) {
      const { error, needsVerification } = await firebaseRegisterWithEmail(String(form.get('name')).trim(), email, password);
      setBusy(false);
      if (error) toast.error(error);
      else if (needsVerification) setSent(true);
      return;
    }
    const { error } = await firebaseSignInWithEmail(email, password);
    setBusy(false);
    if (error) toast.error(error);
  }

  if (sent && forgot)
    return (
      <>
        <h1>Check your email</h1>
        <p className="muted">If this email has a BOSS GRID account, a link to set a new password is on its way. It works for 15 minutes. Check your spam folder too.</p>
        <p className="muted">Signed up with Google? You have no BOSS GRID password: use Continue with Google.</p>
        <p className="auth-links"><Link className="btn btn-primary" to="/login" state={state}>Back to log in</Link></p>
      </>
    );

  if (sent)
    return (
      <>
        <h1>Check your email</h1>
        {/* Email confirmation is on: Supabase gives no session until the link is clicked, for new and existing emails alike. */}
        <p className="muted">We sent a link to confirm this email. It works for 15 minutes. Check your spam folder too.</p>
        <p className="muted">Already have an account? Log in instead. Signed up with Google? Use Continue with Google.</p>
        <p className="auth-links"><Link className="btn btn-primary" to="/login" state={state}>Log in</Link></p>
      </>
    );

  return (
    <>
      <h1>{register ? 'Register' : forgot ? 'Forgot your password?' : 'Log in'}</h1>
      <p className="muted">{register ? 'Needed to enquire or sell.' : forgot ? 'Enter the email you registered with and we will send you a link to set a new password.' : 'Use the email you registered with.'}</p>
      <form className="form" onSubmit={submit}>
        {register && <div className="field"><label className="req" htmlFor="auth-name">Name</label><input className="input" id="auth-name" name="name" autoComplete="name" required minLength={2} maxLength={40} /></div>}
        <div className="field"><label className="req" htmlFor="auth-email">Email</label><input className="input" id="auth-email" name="email" type="email" autoComplete="email" required /></div>
        {!forgot && <div className="field">
          <label className="req" htmlFor="auth-password">Password</label>
          <input className="input" id="auth-password" name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 8 : undefined} maxLength={72} />
          <small className="muted">{register ? 'At least 8 characters. ' : ''}Your BOSS GRID password. Never enter a game password.</small>
          {mode === 'login' && <Link className="auth-forgot" to="/forgot-password" state={state}>Forgot password?</Link>}
        </div>}
        <Turnstile onToken={setToken} />
        <button className="btn btn-primary" type="submit" disabled={busy || (CAPTCHA && !token)}>{register ? 'Register' : forgot ? 'Send reset link' : 'Log in'}</button>
      </form>
      {!forgot && <><p className="auth-or muted">or</p>
      <GoogleButton /></>}
      <p className="auth-links">
        {register || forgot ? <Link to="/login" state={state}>{forgot ? 'Remembered it? Log in' : 'Already registered? Log in'}</Link> : <Link to="/register" state={state}>New here? Register</Link>}
        <Link to="/accounts">Back to accounts</Link>
      </p>
    </>
  );
}
