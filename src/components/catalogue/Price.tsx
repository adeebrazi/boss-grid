import { Link } from 'react-router';
import { priceText } from '../../lib/catalogue';
import { mayBeSignedIn, type Auth } from '../../lib/supabase';

// The database leaves the price empty for visitors; this says why.
export default function Price({ price, auth, big }: { price: number | null; auth: Auth; big?: boolean }) {
  return (
    <p className={big ? 'price big' : 'price'}>
      {auth.loading && mayBeSignedIn() ? '…' : auth.user ? priceText(price) : <Link to="/login">Sign in to see the price</Link>}
    </p>
  );
}
