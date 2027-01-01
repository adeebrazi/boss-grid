export type Sale = 'open' | 'reserved' | 'done'; // done: sold, withdrawn, rejected or withheld

// What the seller reads as the state of a listing, and what they can still do with it.
export function saleState(l: { status: string; reviewer_note: string | null }, reserved: boolean, completed: boolean): { text: string; sale: Sale } {
  if (completed || (l.status === 'withdrawn' && l.reviewer_note?.startsWith('Sold'))) return { text: 'Sold', sale: 'done' };
  if (reserved) return { text: 'Reserved, order in progress', sale: 'reserved' };
  const text = l.status === 'listing_approved' ? 'Live' : l.status === 'availability_confirmed' ? 'Live, availability confirmed' : l.status.replaceAll('_', ' ');
  return { text, sale: ['rejected', 'withheld', 'withdrawn'].includes(l.status) ? 'done' : 'open' };
}
