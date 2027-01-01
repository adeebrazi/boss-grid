import { Heart } from 'lucide-react';
import { toggleWish, useWishlist } from '../../lib/cart';
import { isStaff, useAuth } from '../../lib/supabase';

// White heart; red once saved. Saved listings are listed at /wishlist.
export default function WishButton({ id, name }: { id: string; name: string }) {
  const on = useWishlist().includes(id);
  const { role } = useAuth();
  if (isStaff(role)) return null;
  return (
    <button className={`wish-btn${on ? ' on' : ''}`} type="button" aria-pressed={on} aria-label={`${on ? 'Remove' : 'Add'} ${name} ${on ? 'from' : 'to'} wishlist`} onClick={() => toggleWish(id)}>
      <Heart aria-hidden="true" />
    </button>
  );
}
