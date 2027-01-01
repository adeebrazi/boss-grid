import type { Listing } from '../components/seller/MyListings';

// Ways to order your own listings. Ids only grow, so a higher id is a newer listing.
export const SORTS: Record<string, { label: string; by: (a: Listing, b: Listing) => number }> = {
  newest: { label: 'Newest first', by: (a, b) => b.id - a.id },
  oldest: { label: 'Oldest first', by: (a, b) => a.id - b.id },
  priceHigh: { label: 'Price: high to low', by: (a, b) => (b.expected_price ?? 0) - (a.expected_price ?? 0) || b.id - a.id },
  priceLow: { label: 'Price: low to high', by: (a, b) => (a.expected_price ?? Infinity) - (b.expected_price ?? Infinity) || b.id - a.id },
  hall: { label: 'Town Hall / clan level: high to low', by: (a, b) => (b.town_hall ?? b.clan_level ?? 0) - (a.town_hall ?? a.clan_level ?? 0) || b.id - a.id },
};
