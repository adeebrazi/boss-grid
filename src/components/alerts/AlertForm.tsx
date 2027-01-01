import { BellRing } from 'lucide-react';
import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { keepChoice, saveAlert } from '../../lib/alerts';
import { PRICE_STOPS } from '../../lib/filters';
import { HALLS } from '../../lib/halls';
import { rupees } from '../../lib/orders';
import { useAuth } from '../../lib/supabase';
import { TOP_HALL } from '../../lib/unlocks';

// Pick a Town Hall and a budget. A visitor's choice is kept until they have signed in (SaveKeptAlert).
export default function AlertForm({ hall = 17, price = 10000 }: { hall?: number; price?: number | null }) {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const id = useId();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const choice = { hall: Number(data.get('hall')), price: Number(data.get('price')) || null };
    if (!user) {
      try { keepChoice(choice); } catch { return void toast.error('Please sign in first, then set your alert.'); } // storage blocked
      return void navigate('/alerts');
    }
    setBusy(true);
    const saved = await saveAlert(choice);
    setBusy(false);
    if (saved) void navigate('/alerts');
  }

  return (
    <form className="alert-form" onSubmit={submit}>
      <div className="field">
        <label htmlFor={`${id}h`}>Town Hall</label>
        <select id={`${id}h`} className="input" name="hall" defaultValue={HALLS.includes(hall) ? hall : 1}>
          {HALLS.map((th) => <option key={th} value={th}>{th === TOP_HALL ? `Town Hall ${th}` : `Town Hall ${th} or higher`}</option>)}
          <option value={1}>Any Town Hall</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor={`${id}p`}>Budget</label>
        <select id={`${id}p`} className="input" name="price" defaultValue={price ?? 0}>
          <option value={0}>Any price</option>
          {PRICE_STOPS.slice(1).map((p) => <option key={p} value={p}>Up to {rupees(p)}</option>)}
        </select>
      </div>
      <button className="btn btn-primary" type="submit" disabled={loading || busy}><BellRing size={18} aria-hidden="true" /> Email me</button>
    </form>
  );
}
