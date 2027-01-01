import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

// Buying needs no verification. This only tells a buyer when an admin has paused them.
export default function BuyerProfile({ userId }: { userId: string; quiet?: boolean }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    void supabase?.from('profiles').select('buyer_blocked').eq('id', userId).maybeSingle().then(({ data }) => setPaused(!!data?.buyer_blocked));
  }, [userId]);
  return paused ? <p className="notice">An admin has paused your buying on BOSS GRID. Chat with the team.</p> : null;
}
