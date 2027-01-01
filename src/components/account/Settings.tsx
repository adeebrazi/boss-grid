import Chat from '../chat/Chat';
import type { FormEvent } from 'react';
import { BellRing, LogOut, MessageCircle, Package, ShoppingCart, Store, Wallet } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { isAdmin, isStaff, report, ROLE_NAMES, signOut, stillSignedIn, supabase } from '../../lib/supabase';
import type { Auth } from '../../lib/supabase';
import BuyerProfile from './BuyerProfile';
import ProfilePicture from './ProfilePicture';
import SellerName from './SellerName';

// Everything a signed-in person can see or change about themselves.
export default function Settings({ user, role }: { user: NonNullable<Auth['user']>; role: Auth['role'] }) {
  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim(); // read before any await: React clears currentTarget
    if (!supabase || !(await stillSignedIn())) return;
    if (!report(await supabase.auth.updateUser({ data: { full_name: name } }), 'Name saved.')) return;
    // The team's copy. PGRST202 means 007-profile-and-roles.sql has not been run yet: the name is still saved for sign-in.
    const copy = await supabase.rpc('set_my_name', { p_name: name });
    if (copy.error?.code !== 'PGRST202') report(copy);
  }

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    const form = event.currentTarget;
    if (!(await stillSignedIn())) return;
    const data = new FormData(form);
    const password = String(data.get('password'));
    if (password !== data.get('again')) return void toast.error('The two passwords are not the same.');
    if (report(await supabase.auth.updateUser({ password }), 'Password changed.')) form.reset();
  }

  const links = isStaff(role)
    ? [{ to: '/chat', icon: MessageCircle, title: 'My chats', text: 'Messages and support' }]
    : [
        { to: '/sell', icon: Store, title: role === 'member' || role === 'buyer' ? 'Become a seller' : 'My listings', text: role === 'member' || role === 'buyer' ? 'Apply to list accounts' : 'List and manage accounts' },
        { to: '/orders', icon: Package, title: 'My orders', text: 'Track each deal' },
        ...(role !== 'member' && role !== 'buyer' ? [{ to: '/payouts', icon: Wallet, title: 'My payouts', text: 'What you are paid for each sale' }] : []),
        { to: '/chat', icon: MessageCircle, title: 'My chats', text: 'Messages and offers' },
        { to: '/cart', icon: ShoppingCart, title: 'My cart', text: 'Saved accounts' },
        { to: '/alerts', icon: BellRing, title: 'My alerts', text: 'An email when an account that fits is listed' },
      ];

  return (
    <section className="section settings">
      <div className="container">
        <h1>Profile and settings</h1>

        <div className="card me">
          <ProfilePicture userId={user.id} />
          <div className="me-who">
            <h2>{user.name || 'Add your name'}</h2>
            <p className="muted">{user.email}</p>
            <span className="role-badge">{ROLE_NAMES[role]}</span>
          </div>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => signOut()}><LogOut size={16} aria-hidden="true" /> Sign out</button>
        </div>

        <nav className="me-links" aria-label="Your pages">
          {links.map(({ to, icon: Icon, title, text }) => (
            <Link key={to} className="card" to={to} title={text}>
              <Icon aria-hidden="true" />
              <strong>{title}</strong>
            </Link>
          ))}
        </nav>

        {!isAdmin(role) && <BuyerProfile userId={user.id} />}

        {/* Each setting stays folded until opened, so the page reads as a short list */}
        <h2 className="mt-8">Settings</h2>
        <div className="me-forms">
          <details className="card me-item">
            <summary><strong>Your name</strong><span className="muted">{user.name || 'Not set'}</span></summary>
          <form className="form" onSubmit={saveName}>
            <label className="field"><span className="req">Name</span><input className="input" name="name" key={user.name} defaultValue={user.name} autoComplete="name" required minLength={2} maxLength={40} /></label>
            <button className="btn btn-primary" type="submit">Save name</button>
          </form>
          </details>
          {(role === 'seller' || role === 'trader') && (
            <details className="card me-item"><summary><strong>Seller username</strong><span className="muted">What buyers see</span></summary><SellerName userId={user.id} /></details>
          )}
          <details className="card me-item">
            <summary><strong>Password</strong><span className="muted">For email log-in</span></summary>
          <form className="form" onSubmit={savePassword}>
            <p className="muted">For logging in with your email. This is never your game password.</p>
            <label className="field"><span className="req">New password</span><input className="input" name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} /></label>
            <label className="field"><span className="req">Repeat new password</span><input className="input" name="again" type="password" autoComplete="new-password" required minLength={8} maxLength={72} /></label>
            <button className="btn btn-primary" type="submit">Change password</button>
          </form>
          </details>
          <details className="card me-item">
            <summary><strong>Archived chats</strong><span className="muted">Chats you kept</span></summary>
            <Chat userId={user.id} archived />
          </details>
        </div>
      </div>
    </section>
  );
}
