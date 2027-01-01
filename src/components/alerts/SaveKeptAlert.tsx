import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { KEPT, keptChoice, saveAlert } from '../../lib/alerts';
import { RECOVERING, useAuth } from '../../lib/supabase';

// Signing in lands on the home page: this saves the alert a visitor asked for before that, and shows it.
export default function SaveKeptAlert() {
  const id = useAuth().user?.id;
  const navigate = useNavigate();
  useEffect(() => {
    // a password-reset link signs in only to set the password; leaving that page would cancel it
    const choice = id && !localStorage.getItem(RECOVERING) ? keptChoice() : null;
    if (!choice) return;
    localStorage.removeItem(KEPT);
    void saveAlert(choice).then((saved) => { if (saved) void navigate('/alerts'); });
  }, [id, navigate]);
  return null;
}
