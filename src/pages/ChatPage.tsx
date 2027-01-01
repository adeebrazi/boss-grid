import { Navigate, useSearchParams } from 'react-router';
import BuyerProfile from '../components/account/BuyerProfile';
import RequireUser from '../components/auth/RequireUser';
import Chat from '../components/chat/Chat';
import { sellerLabel, useCatalogue, useSellers } from '../lib/catalogue';
import { isAdmin } from '../lib/supabase';

export default function ChatPage() {
  const [params] = useSearchParams();
  // ?seller=CODE (Ask a question on a seller card): the chat goes with that seller's newest listing on sale
  const seller = params.get('seller');
  const accounts = useCatalogue();
  const sellers = useSellers();
  const sellerListing = seller ? accounts.data?.profiles.find((p) => p.seller === seller && p.available !== false)?.token ?? null : null;
  const listing = params.get('listing') ?? sellerListing;
  const who = sellers.data?.find((s) => s.code === seller);
  if (params.has('team')) return <Navigate to="/chat/team" replace />; // where emails sent until December 2026 lead
  return (
    <RequireUser>
      {({ user, role }) => (
        <section className="section chat-page">
          <div className="container">
            <h1 className="sr-only">Chat</h1>
            {listing && !isAdmin(role) && <BuyerProfile userId={user.id} quiet />}
            {seller && accounts.data && (
              <p className="notice">{sellerListing ? <>Your question to {who ? sellerLabel(who) : 'this seller'} is about their listing {sellerListing}. Press <b>Ask about {sellerListing}</b> below.</> : 'This seller has nothing on sale right now. Ask the team instead.'}</p>
            )}
            {/* the team sees every chat here, as in the Admin panel, so one address opens a chat for everyone in it */}
            <Chat userId={user.id} staff={isAdmin(role)} superAdmin={role === 'super_admin'} start="all" listing={listing} />
          </div>
        </section>
      )}
    </RequireUser>
  );
}
