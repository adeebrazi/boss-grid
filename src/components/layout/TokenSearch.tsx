import { Search } from 'lucide-react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { supabase } from '../../lib/supabase';

// Every listing has a token such as BG37DDE626. Accounts and clans share one kind of token, so both lists are asked.
export default function TokenSearch() {
  const navigate = useNavigate();
  async function find(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const token = String(new FormData(form).get('token')).trim().toUpperCase().replace(/^#/, '');
    if (!/^BG[0-9A-F]{8}$/.test(token)) return void toast.error('A token looks like BG37DDE626.');
    if (!supabase) return;
    const [account, clan] = await Promise.all([
      supabase.from('catalogue').select('token').eq('token', token).maybeSingle(),
      supabase.from('clan_catalogue').select('token').eq('token', token).maybeSingle(),
    ]);
    if (!account.data && !clan.data) return void toast.error('No listing has that token.');
    form.reset();
    void navigate(account.data ? `/accounts/${token}` : `/clans/${token}`);
  }
  return (
    <form className="token-search" role="search" onSubmit={find}>
      <input className="input" name="token" aria-label="Search by token" placeholder="Search token" maxLength={16} autoComplete="off" />
      <button className="icon-btn" type="submit" aria-label="Search"><Search className="icon" aria-hidden="true" /></button>
    </form>
  );
}
