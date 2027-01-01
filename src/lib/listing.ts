// How staff pages name a listing and its status.
export const reference = (id: number) => `BG-${String(id).padStart(4, '0')}`;
export const label = (s: string) => (s === 'listing_approved' ? 'live' : s.replaceAll('_', ' '));
