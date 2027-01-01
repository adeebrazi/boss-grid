import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';

// The public username on a seller's page. Unique: the database says when someone already has it.
export default function SellerName({ userId, title = 'Seller username', onClaimed }: { userId: string; title?: string; onClaimed?: () => void }) {
  const [name, setName] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    void supabase?.from('profiles').select('seller_name').eq('id', userId).maybeSingle().then(({ data }) => setName(data?.seller_name ?? ''));
  }, [userId]);

  async function claim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const wanted = String(new FormData(event.currentTarget).get('username')).trim();
    const { error } = await supabase.rpc('claim_seller_name', { p_name: wanted });
    if (error) return void setProblem(error.message);
    setProblem('');
    setName(wanted);
    toast.success(`You are ${wanted} now.`);
    onClaimed?.();
  }

  if (name === null) return null;
  return (
    <form className="card form" onSubmit={claim}>
      <h2>{title}</h2>
      <p className="muted">{name ? <>Buyers see you as <b>{name}</b>.</> : 'Claim a name buyers see on your seller page. First come, first served.'}</p>
      <label className="field">
        <span className="req">Username</span>
        <input className="input" name="username" key={name} defaultValue={name} required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]{3,20}"
          title="3 to 20 letters, numbers or _" aria-invalid={!!problem} aria-describedby="username-problem" onChange={() => setProblem('')} />
      </label>
      {problem && <p id="username-problem" role="alert" className="field-error">{problem}</p>}
      <button className="btn btn-primary" type="submit">{name ? 'Change username' : 'Claim username'}</button>
    </form>
  );
}
