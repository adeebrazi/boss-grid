import { Lock, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import Admin from '../components/admin/Admin';
import { firebaseEnabled, firebaseResendVerificationEmail, firebaseSendCurrentVerificationEmail, firebaseSignInWithEmail } from '../lib/firebase';
import { isStaff, signOut, useAuth } from '../lib/supabase';

const ADMIN_DOMAIN = '@bossgrid.in';
const isAdminDomain = (email: string) => email.trim().toLowerCase().endsWith(ADMIN_DOMAIN);
const ROLE_OPTIONS = [{ value: 'admin', label: 'Admin' }] as const;
const GAME_OPTIONS = [{ value: 'coc', label: 'Clash of Clans (COC)' }] as const;

function AdminGateCard({ onUnlocked }: { onUnlocked: () => void }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(pin)) return setError('Enter the 6-digit access code.');
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/v1/admin/gate', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPin('');
        setError(body.error ?? 'Access denied.');
        return;
      }
      setPin('');
      toast.success('Access granted.');
      onUnlocked();
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="section auth">
      <div className="container">
        <div className="card auth-card" style={{ borderColor: 'var(--primary)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
            <Lock size={22} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Admin Access</h1>
          </div>
          <p className="muted">Enter the 6-digit access code to continue to the Management Portal.</p>
          <form className="form" onSubmit={submit}>
            <input
              className="input"
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              placeholder="••••••"
              value={pin}
              autoFocus
              onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
              style={{ textAlign: 'center', fontSize: '1.6rem', letterSpacing: '0.45em', fontFamily: 'var(--font-mono)' }}
              aria-label="6-digit access code"
              required
            />
            {error && <p role="alert" style={{ color: 'var(--bad)', fontSize: '0.9rem', margin: '0.25rem 0 0' }}>{error}</p>}
            <button className="btn btn-primary" type="submit" disabled={busy || pin.length !== 6}>
              {busy ? 'Checking…' : 'Continue'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}

function AdminLoginCard({ onLock }: { onLock: () => void }) {
  const [busy, setBusy] = useState(false);
  const [pendingCreds, setPendingCreds] = useState<{ email: string; password: string } | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!firebaseEnabled) return void toast.error('Firebase Auth is not configured.');
    const form = new FormData(e.currentTarget);
    const email = String(form.get('email')).trim().toLowerCase();
    const password = String(form.get('password'));
    const role = String(form.get('role'));
    const game = String(form.get('game'));
    if (!ROLE_OPTIONS.some((o) => o.value === role)) {
      return void toast.error('Select a valid role.');
    }
    if (!GAME_OPTIONS.some((o) => o.value === game)) {
      return void toast.error('Select a valid game.');
    }
    if (!isAdminDomain(email)) {
      return void toast.error(`Management accounts must use an ${ADMIN_DOMAIN} email.`);
    }
    setBusy(true);
    setPendingCreds(null);
    const { error, needsVerification } = await firebaseSignInWithEmail(email, password);
    setBusy(false);
    if (error) {
      if (needsVerification) setPendingCreds({ email, password });
      toast.error(error);
    }
  }

  async function sendVerification() {
    if (!pendingCreds) return;
    setBusy(true);
    const err = await firebaseResendVerificationEmail(pendingCreds.email, pendingCreds.password);
    setBusy(false);
    if (err) return void toast.error(err);
    setPendingCreds(null);
    toast.success(`Verification email sent to ${pendingCreds.email}. Check your inbox and spam folder.`);
  }

  return (
    <section className="section auth">
      <div className="container">
        <div
          className="card auth-card"
          style={{
            borderColor: 'var(--primary)',
            padding: '2rem 1.75rem 1.5rem',
            width: 'min(100%, 420px)',
            marginInline: 'auto',
            boxShadow: '0 0 0 1px rgba(247, 193, 58, 0.2), 0 24px 50px -24px rgba(0, 0, 0, 0.75)',
          }}
        >
          <div style={{ textAlign: 'center', marginBottom: '1.25rem' }}>
            <div
              style={{
                width: '48px', height: '48px', borderRadius: '14px', margin: '0 auto 0.75rem',
                display: 'grid', placeItems: 'center',
                background: 'rgba(247, 193, 58, 0.14)', border: '1px solid rgba(247, 193, 58, 0.45)',
                color: 'var(--primary)',
              }}
            >
              <ShieldCheck size={24} aria-hidden="true" />
            </div>
            <h1 style={{ margin: '0 0 0.45rem', fontSize: '1.85rem', lineHeight: 1.1 }}>Management Portal</h1>
            <p className="muted" style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.45 }}>
              Access for Boss Grid Management.
            </p>
          </div>

          <form className="form" onSubmit={onSubmit} style={{ gap: '0.9rem' }}>
            <div className="field">
              <label className="req" htmlFor="adm-email">Management email</label>
              <input className="input" id="adm-email" name="email" type="email" placeholder={`name${ADMIN_DOMAIN}`} autoComplete="email" required />
            </div>
            <div className="field">
              <label className="req" htmlFor="adm-pass">Password</label>
              <input className="input" id="adm-pass" name="password" type="password" placeholder="Enter password" autoComplete="current-password" required />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.75rem' }}>
              <div className="field">
                <label className="req" htmlFor="adm-role">Role</label>
                <select className="input" id="adm-role" name="role" defaultValue="admin" required>
                  {ROLE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="req" htmlFor="adm-game">Game</label>
                <select className="input" id="adm-game" name="game" defaultValue="coc" required>
                  {GAME_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              </div>
            </div>
            <button className="btn btn-primary" type="submit" disabled={busy} style={{ width: '100%', marginTop: '0.2rem' }}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
            {pendingCreds && (
              <button className="btn btn-ghost" type="button" disabled={busy} onClick={() => void sendVerification()} style={{ width: '100%' }}>
                Send verification email to {pendingCreds.email}
              </button>
            )}
          </form>

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: '1.15rem', paddingTop: '0.9rem', borderTop: '1px solid var(--line)' }}>
            <button
              type="button"
              onClick={onLock}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: '0.4rem',
                background: 'none', border: 0, color: 'var(--muted)', cursor: 'pointer',
                fontSize: '0.84rem', padding: '0.25rem 0.5rem',
              }}
            >
              <Lock size={14} aria-hidden="true" /> Lock portal
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function AdminPage() {
  const [gate, setGate] = useState<'loading' | 'locked' | 'unlocked'>('loading');
  const { loading: authLoading, user, role } = useAuth();

  useEffect(() => {
    let live = true;
    fetch('/api/v1/admin/gate/status', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : { unlocked: false }))
      .then((d: { unlocked?: boolean }) => {
        if (live) setGate(d.unlocked ? 'unlocked' : 'locked');
      })
      .catch(() => {
        if (live) setGate('locked');
      });
    return () => { live = false; };
  }, []);

  async function lockPortal() {
    await fetch('/api/v1/admin/gate/lock', { method: 'POST', credentials: 'include' }).catch(() => {});
    setGate('locked');
    toast.success('Admin portal locked.');
  }

  if (gate === 'loading') return <p className="auth-wait">Loading…</p>;
  if (gate === 'locked') return <AdminGateCard onUnlocked={() => setGate('unlocked')} />;
  if (authLoading) return <p className="auth-wait">Checking admin session…</p>;
  if (!user) return <AdminLoginCard onLock={() => void lockPortal()} />;

  if (!isStaff(role) || !isAdminDomain(user.email)) {
    return (
      <section className="section auth">
        <div className="container">
          <div className="card auth-card">
            <h1>Management access required</h1>
            <p className="muted">
              <strong>{user.email}</strong> cannot open the Management Portal. Access requires a verified <strong>{ADMIN_DOMAIN}</strong> management account.
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              {isAdminDomain(user.email) && (
                <button
                  className="btn btn-primary"
                  type="button"
                  onClick={async () => {
                    const err = await firebaseSendCurrentVerificationEmail();
                    if (err) toast.error(err);
                    else toast.success(`Verification email sent to ${user.email}. Check your inbox and spam folder.`);
                  }}
                >
                  Send verification email
                </button>
              )}
              <button className="btn btn-ghost" type="button" onClick={() => void signOut()}>Sign out &amp; switch account</button>
              <button className="btn btn-ghost" type="button" onClick={() => void lockPortal()}>Lock portal</button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return <Admin userId={user.id} role={role} />;
}
