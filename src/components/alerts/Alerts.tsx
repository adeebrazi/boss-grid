import { BellRing, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { choiceText, fits, fromFilters, keptChoice } from '../../lib/alerts';
import type { Alert } from '../../lib/alerts';
import { useCatalogue } from '../../lib/catalogue';
import { report, supabase, useAuth } from '../../lib/supabase';
import type { Auth } from '../../lib/supabase';
import { SignInOptions } from '../auth/RequireUser';
import { AccountCard } from '../catalogue/Catalogue';
import AlertForm from './AlertForm';

export default function Alerts() {
  const auth = useAuth();
  const [params] = useSearchParams(); // also draws the page again when the form comes back here with a new choice
  const stop = params.get('stop');
  if (stop) return <StopAlerts stop={stop} />;
  const kept = !auth.loading && !auth.user ? keptChoice() : null;
  return (
    <section className="section">
      <div className="container alerts">
        <h1>Tell me when it's listed</h1>
        <p className="lead">Pick a Town Hall and your budget. The moment a Clash of Clans account that fits is listed, we email you.</p>
        {kept && (
          <div className="card auth-card alert-signin" role="status">
            <h2>One step left</h2>
            <p>Sign in so we know where to write. Then your alert is saved: <strong>{choiceText(kept)}</strong>.</p>
            <SignInOptions />
          </div>
        )}
        <div className="card alert-box">
          <AlertForm key={params.toString()} {...fromFilters(params)} />
        </div>
        {auth.user && <MyAlerts auth={auth} />}
        <h2>How it works</h2>
        <ul>
          <li>We look for new accounts every 10 minutes. A price that drops into your budget counts too.</li>
          <li>Everything new comes in one email, at most one every 3 hours.</li>
          <li>Free, up to 5 alerts. Every email has a link that stops them.</li>
        </ul>
      </div>
    </section>
  );
}

function MyAlerts({ auth }: { auth: Auth }) {
  const [alerts, setAlerts] = useState<Alert[] | null>(null);
  const { data } = useCatalogue();
  const { key } = useLocation(); // new after each save
  const load = useCallback(async () => {
    if (!supabase) return;
    const result = await supabase.from('alerts').select('id,min_hall,max_price').order('id');
    if (report(result)) setAlerts(result.data as Alert[]);
  }, []);
  useEffect(() => { void Promise.resolve().then(load); }, [load, key]);

  if (!alerts) return null;
  if (!alerts.length) return <p className="muted">You have no alerts yet.</p>;
  const now = data?.profiles.filter((p) => alerts.some((a) => fits(a, p))) ?? [];
  return (
    <>
      <h2>Your alerts</h2>
      <ul className="alert-list">
        {alerts.map((a) => {
          const text = choiceText({ hall: a.min_hall, price: a.max_price });
          return (
            <li key={a.id} className="card">
              <BellRing size={18} aria-hidden="true" />
              <span>{text}</span>
              <button className="icon-btn" type="button" aria-label={`Delete the alert: ${text}`} title="Delete" onClick={async () => { if (supabase && report(await supabase.from('alerts').delete().eq('id', a.id), 'Alert deleted.')) await load(); }}><Trash2 size={16} aria-hidden="true" /></button>
            </li>
          );
        })}
      </ul>
      {data && <h2>{now.length ? 'Listed now' : 'Nothing listed fits yet'}</h2>}
      {now.length > 0 && <div className="hall-grid acc-grid">{now.map((p) => <AccountCard key={p.reference} p={p} auth={auth} />)}</div>}
    </>
  );
}

// Opened from an email, signed in or not. Mail scanners open links by themselves, so only the button stops anything.
function StopAlerts({ stop }: { stop: string }) {
  const [state, setState] = useState<'ask' | 'busy' | 'done' | 'bad'>('ask');
  async function go() {
    setState('busy');
    const { data, error } = supabase ? await supabase.rpc('stop_alerts', { p_key: stop }) : { data: null, error: null };
    if (error && !error.message.includes('uuid')) { toast.error(error.message); return setState('ask'); }
    setState(data === true ? 'done' : 'bad');
  }
  return (
    <section className="section auth">
      <div className="container">
        <div className="card auth-card" aria-live="polite">
          {state === 'done' ? (
            <>
              <h1>Stopped</h1>
              <p className="muted">You get no more alert emails. Emails about your chats and orders still arrive.</p>
              <Link className="btn btn-primary" to="/accounts">Browse accounts</Link>
            </>
          ) : state === 'bad' ? (
            <>
              <h1>This link did not work</h1>
              <p className="muted">Sign in and delete your alerts on the alerts page instead.</p>
              <Link className="btn btn-primary" to="/alerts">Open my alerts</Link>
            </>
          ) : (
            <>
              <h1>Stop your alert emails?</h1>
              <p className="muted">This deletes all your alerts. Emails about your chats and orders still arrive.</p>
              <button className="btn btn-primary" type="button" disabled={state === 'busy'} onClick={go}>Stop all my alerts</button>
              <p className="auth-links"><Link to="/alerts">Keep them</Link></p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
