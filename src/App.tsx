import { lazy, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router';
import { Toaster } from 'sonner';
import DialogHost from './components/layout/DialogHost';
import { SkeletonPage } from './components/layout/Skeleton';
import SupportButton from './components/layout/SupportButton';
import SaveKeptAlert from './components/alerts/SaveKeptAlert';
import ClaimNamePrompt from './components/account/ClaimNamePrompt';
import RecoveryGuard from './components/auth/RecoveryGuard';
import Nav from './components/layout/Nav';
import Footer from './components/layout/Footer';
import NotFound from './components/layout/NotFound';
import HomePage from './pages/HomePage';
import AccountsPage from './pages/AccountsPage';
import ProfilePage from './pages/ProfilePage';
import ClanPage from './pages/ClanPage';
import ClansPage from './pages/ClansPage';
import AboutPage from './pages/AboutPage';
import HowItWorksPage from './pages/HowItWorksPage';
import SellPage from './pages/SellPage';
import CartPage from './pages/CartPage';
import WishlistPage from './pages/WishlistPage';
import SellersPage from './pages/SellersPage';
import AlertsPage from './pages/AlertsPage';
import SupportPage from './pages/SupportPage';
import EscrowPage from './pages/EscrowPage';
import LoginPage from './pages/LoginPage';
import RefundPage from './pages/RefundPage';
import DeliveryPage from './pages/DeliveryPage';
import RegisterPage from './pages/RegisterPage';
import PrivacyPage from './pages/PrivacyPage';
import TermsPage from './pages/TermsPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import Login from './components/account/Login';
import { metaFor } from './lib/seo';

// Screens for signed-in people are fetched when opened, so a first visit loads less.
const AdminPage = lazy(() => import('./pages/AdminPage'));
const BuyersPage = lazy(() => import('./pages/BuyersPage'));
const ChatPage = lazy(() => import('./pages/ChatPage'));
const OrdersPage = lazy(() => import('./pages/OrdersPage'));
const PayAllPage = lazy(() => import('./pages/PayAllPage'));
const PayPage = lazy(() => import('./pages/PayPage'));
const PayoutsPage = lazy(() => import('./pages/PayoutsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
// Localhost-only dev preview — strictly tree-shaken out of production builds (`import.meta.env.DEV === false`).
const DevMediatedDemo = import.meta.env.DEV ? lazy(() => import('./components/deals/MediatedDealPrototype')) : null;

export default function App() {
  return <BrowserRouter><Shell /></BrowserRouter>;
}

// Everything inside the router. src/prerender.tsx draws the same at build time.
export function Shell() {
  return (
    <>
      <ScrollManager />
      <a className="skip" href="#main">Skip to content</a>
      <section className="top-note" aria-label="Notice" data-nosnippet>Online payments are coming soon</section>
      <Nav />
      <main id="main">
        <Suspense fallback={<SkeletonPage />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/accounts" element={<AccountsPage />} />
            <Route path="/accounts/:token" element={<ProfilePage />} />
            <Route path="/clans" element={<ClansPage />} />
            <Route path="/clans/:key" element={<ClanPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/how-it-works" element={<HowItWorksPage />} />
            <Route path="/support" element={<SupportPage />} />
            <Route path="/escrow" element={<EscrowPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<Login mode="forgot" />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/sell/:token?/:step?" element={<SellPage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/chat/:id?" element={<ChatPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/pay/:id" element={<PayPage />} />
            <Route path="/pay/cart/:ids" element={<PayAllPage />} />
            <Route path="/payouts" element={<PayoutsPage />} />
            <Route path="/refund-policy" element={<RefundPage />} />
            <Route path="/delivery-policy" element={<DeliveryPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/admin/:tab?/:id?" element={<AdminPage />} />
            <Route path="/cart" element={<CartPage />} />
            <Route path="/wishlist" element={<WishlistPage />} />
            <Route path="/sellers" element={<SellersPage />} />
            <Route path="/sellers/:code" element={<SellersPage one />} />
            <Route path="/buyers" element={<BuyersPage />} />
            {DevMediatedDemo && <Route path="/__dev/mediated-deal-demo" element={<DevMediatedDemo />} />}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
      <Toaster position="top-center" />
      <DialogHost />
      <SupportButton />
      <ClaimNamePrompt />
      <RecoveryGuard />
      <SaveKeptAlert />
    </>
  );
}

// On page change: set the tab title, and scroll to the top or to the section named in the link's #hash.
function ScrollManager() {
  const { pathname, hash } = useLocation();
  const first = useRef(true);
  useEffect(() => {
    // the first page's title came from the Worker with the listing's details; keep it
    if (first.current) { first.current = false; return; }
    const meta = metaFor(pathname);
    document.title = meta.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', meta.description);
  }, [pathname]);
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}
