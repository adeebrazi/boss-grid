import { BadgeCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { supabase, useAuth } from '../../lib/supabase';
import SellerName from './SellerName';

const LATER = 'bg-claim-name-later';

// Sellers without a seller username are asked once per visit to claim one; "Later" hides it until the next visit.
export default function ClaimNamePrompt() {
  const { user, role } = useAuth();
  const [show, setShow] = useState(false);
  const seller = role === 'seller' || role === 'trader';
  useEffect(() => {
    if (!user || !seller || !supabase || sessionStorage.getItem(LATER)) return;
    let live = true;
    void supabase.from('profiles').select('seller_name').eq('id', user.id).maybeSingle()
      .then(({ data }) => { if (live && data && !data.seller_name) setShow(true); });
    return () => { live = false; };
  }, [user, seller]);

  useEffect(() => {
    if (!show) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && later();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [show]);

  function later() {
    sessionStorage.setItem(LATER, '1');
    setShow(false);
  }

  if (!show || !user) return null;
  return (
    <div className="dialog-backdrop">
      <div className="claim-name" role="dialog" aria-modal="true" aria-labelledby="claim-name-title">
        <p className="claim-name-lead" id="claim-name-title"><BadgeCheck aria-hidden="true" /> Claim your official seller name</p>
        <p className="muted">Buyers see this name on your listings and your seller page, instead of your seller code.</p>
        <SellerName userId={user.id} title="Your seller name" onClaimed={() => setShow(false)} />
        <button className="btn btn-ghost btn-sm claim-later" type="button" onClick={later}>Later</button>
      </div>
    </div>
  );
}
