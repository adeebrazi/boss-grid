import { Heart, Menu, Moon, ShoppingCart, Sun, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { toggleTheme } from '../../lib/actions';
import { useCart, useWishlist } from '../../lib/cart';
import { isStaff, useAuth } from '../../lib/supabase';
import TokenSearch from './TokenSearch';

export default function Nav() {
  const count = useCart().length;
  const saved = useWishlist().length;
  const { user, role, loading } = useAuth(); // while loading, offer neither: a signed-in person is not asked to register
  const staff = isStaff(role);
  const [open, setOpen] = useState(false);
  const { pathname, search } = useLocation();
  // shortcut: setState during render to close on navigation (React's documented pattern), instead of an effect
  const [at, setAt] = useState(pathname + search);
  if (at !== pathname + search) { setAt(pathname + search); setOpen(false); }
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    const wide = matchMedia('(min-width: 1200px)');
    const grow = () => { if (wide.matches) setOpen(false); };
    document.addEventListener('keydown', key);
    wide.addEventListener('change', grow);
    document.documentElement.classList.add('menu-open'); // the page behind stops scrolling
    return () => {
      document.removeEventListener('keydown', key);
      wide.removeEventListener('change', grow);
      document.documentElement.classList.remove('menu-open');
    };
  }, [open]);
  return (
    <header className="nav">
      <div className="container nav-inner">
        <Link className="brand" to="/"><img className="brand-logo" src="/assets/logo-192.png" alt="" />Boss Grid</Link>
        <nav className="nav-links" aria-label="Main">
          <NavLink to="/accounts">Accounts</NavLink>
          <NavLink to="/clans">Clans</NavLink>
          <NavLink to="/sellers">Sellers</NavLink>
          {staff ? (
            <>
              <NavLink to="/buyers">Buyers</NavLink>
              <NavLink to="/admin" end>Directory</NavLink>
              <NavLink to="/admin/listings">Listings</NavLink>
              <NavLink to="/admin/orders">Orders</NavLink>
            </>
          ) : (
            <NavLink to="/sell">Sell</NavLink>
          )}
          <NavLink to="/chat">Chat</NavLink>
          {/* How it works, About and Support live in the footer and the phone menu */}
        </nav>
        <div className="nav-search"><TokenSearch /></div>
        <button className="icon-btn theme-toggle" type="button" onClick={toggleTheme} aria-label="Switch between light and dark theme"><Moon className="icon icon-moon" aria-hidden="true" /><Sun className="icon icon-sun" aria-hidden="true" /></button>
        {!staff && (
          <>
            <Link className="icon-btn cart-link" to="/wishlist" aria-label={`Wishlist, ${saved} item(s)`}><Heart className="icon" aria-hidden="true" />{saved > 0 && <span>{saved}</span>}</Link>
            <Link className="icon-btn cart-link" to="/cart" aria-label={`Cart, ${count} item(s)`}><ShoppingCart className="icon" aria-hidden="true" />{count > 0 && <span>{count}</span>}</Link>
          </>
        )}
        {!user && !loading && <Link className="nav-login" to="/login">Log in</Link>}
        {!loading && <Link className="btn btn-primary btn-sm nav-cta" to={user ? '/settings' : '/register'}>{user ? 'Profile' : 'Register'}</Link>}
        <button className="icon-btn nav-menu-btn" type="button" aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>
          <Menu className="icon icon-open" aria-hidden="true" /><X className="icon icon-close" aria-hidden="true" />
        </button>
      </div>
      <div className={`nav-sheet-scrim${open ? ' open' : ''}`} aria-hidden="true" onClick={() => setOpen(false)} />
      <div id="mobile-menu" className={`nav-sheet${open ? ' open' : ''}`} inert={!open}>
        <TokenSearch />
        <nav aria-label="Mobile" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setOpen(false); }}>
          <NavLink to="/accounts">Accounts</NavLink>
          <NavLink to="/clans">Clans</NavLink>
          <NavLink to="/sellers">Sellers</NavLink>
          {staff ? (
            <>
              <NavLink to="/buyers">Buyers</NavLink>
              <NavLink to="/admin" end>Directory</NavLink>
              <NavLink to="/admin/listings">Listings</NavLink>
              <NavLink to="/admin/orders">Orders</NavLink>
            </>
          ) : (
            <NavLink to="/sell">Sell</NavLink>
          )}
          <NavLink to="/chat">Chat</NavLink>
          <NavLink to="/how-it-works">How it works</NavLink>
          <NavLink to="/about">About</NavLink>
          <NavLink to="/support">Support</NavLink>
        </nav>
        <div className="nav-sheet-actions">
          {!user && <Link className="btn btn-ghost" to="/login" onClick={() => setOpen(false)}>Log in</Link>}
          <Link className="btn btn-primary" to={user ? '/settings' : '/register'} onClick={() => setOpen(false)}>{user ? 'Profile' : 'Register'}</Link>
        </div>
      </div>
    </header>
  );
}
