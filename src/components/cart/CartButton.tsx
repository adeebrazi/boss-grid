import { Check, ShoppingCart } from 'lucide-react';
import { toggleCart, useCart } from '../../lib/cart';
import { isStaff, useAuth } from '../../lib/supabase';

export default function CartButton({ id, name }: { id: string; name: string }) {
  const added = useCart().includes(id);
  const { role } = useAuth();
  if (isStaff(role)) return null;
  return (
    <button
      className={`btn btn-sm ${added ? 'btn-ghost' : 'btn-primary'}`}
      type="button"
      aria-pressed={added}
      aria-label={`${added ? 'Remove' : 'Add'} ${name} ${added ? 'from' : 'to'} cart`}
      onClick={() => toggleCart(id)}
    >
      {added ? <Check size={16} aria-hidden="true" /> : <ShoppingCart size={16} aria-hidden="true" />}
      {added ? 'In cart' : 'Add to cart'}
    </button>
  );
}
