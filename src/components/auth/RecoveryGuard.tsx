import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { toast } from 'sonner';
import { RECOVERING, signOut } from '../../lib/supabase';

// A reset link signs the person in only to set a new password. Leaving the reset page first signs them out again.
export default function RecoveryGuard() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname === '/reset-password' || !localStorage.getItem(RECOVERING)) return;
    localStorage.removeItem(RECOVERING);
    void signOut();
    toast.info('Password not changed. Use the reset link again to set a new one.');
  }, [pathname]);
  return null;
}
