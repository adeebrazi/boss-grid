import { Navigate } from 'react-router';
import { useBack } from '../../lib/back';
import { useAuth } from '../../lib/supabase';
import AuthForm from './AuthForm';

export default function Login({ mode = 'login' }: { mode?: 'login' | 'register' | 'forgot' }) {
  const { loading, user } = useAuth();
  const back = useBack();
  if (user) return <Navigate to={back} replace />; // after any sign-in or registration
  return (
    <section id="login" className="section auth">
      <div className="container">
        <div className="card auth-card">
          {loading ? <p>Checking your session…</p> : <AuthForm key={mode} mode={mode} />}
        </div>
      </div>
    </section>
  );
}
