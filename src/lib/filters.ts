// Filters for the account and clan lists. They live in the address (?th=15,16&max=5000…), so a filtered list can be shared.
import type { Clan, Profile } from './catalogue';

// Clan War League, lowest first. Unranked is below Bronze III.
export const LEAGUES = ['Unranked', ...['Bronze', 'Silver', 'Gold', 'Crystal', 'Master', 'Champion'].flatMap((l) => ['III', 'II', 'I'].map((n) => `${l} League ${n}`)), 'Titan League', 'Legend League'];
export const leagueRank = (league: string) => Math.max(0, LEAGUES.indexOf(league || 'Unranked'));

export const PRICE_TOP = 200000; // the slider's end means "no upper limit"
// The slider moves through these, so the common ₹1k–10k range gets most of its length.
export const PRICE_STOPS = [0, 500, 1000, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 12500, 15000, 20000, 25000, 30000, 40000, 50000, 75000, 100000, 150000, PRICE_TOP];
export const priceStop = (rupees: number) => { const i = PRICE_STOPS.findIndex((s) => s >= rupees); return i < 0 ? PRICE_STOPS.length - 1 : i; };
export const PRICE_BANDS = [
  { label: 'Under ₹2k', min: 0, max: 2000 },
  { label: '₹2k – 5k', min: 2000, max: 5000 },
  { label: '₹5k – 10k', min: 5000, max: 10000 },
  { label: '₹10k+', min: 10000, max: PRICE_TOP },
];

const num = (params: URLSearchParams, key: string) => Number(params.get(key)) || 0;
export const priceRange = (params: URLSearchParams) => ({ min: num(params, 'min'), max: num(params, 'max') || PRICE_TOP });
// A price filter leaves out "Quote pending" listings, and every listing for visitors, who see no prices.
const priceOk = (price: number | null | undefined, params: URLSearchParams) => {
  const { min, max } = priceRange(params);
  if (min === 0 && max === PRICE_TOP) return true;
  return price != null && price >= min && (max === PRICE_TOP || price <= max);
};

export const townHalls = (params: URLSearchParams) => (params.get('th') ?? '').split(',').map(Number).filter((n) => n > 0);

export function filterAccounts(profiles: Profile[], params: URLSearchParams) {
  const th = townHalls(params);
  return profiles.filter((p) =>
    (th.length === 0 || th.includes(p.townHall)) && (!params.get('xp') || p.xp > num(params, 'xp'))
    && (p.gems ?? 0) >= num(params, 'gems') && priceOk(p.price, params));
}

export function filterClans(clans: Clan[], params: URLSearchParams) {
  return clans.filter((c) =>
    c.level >= num(params, 'level') && (c.capitalHall ?? 0) >= num(params, 'capital') && (c.warWins ?? 0) >= num(params, 'wins')
    && c.members >= num(params, 'members') && leagueRank(c.league) >= leagueRank(params.get('league') ?? '') && priceOk(c.price, params));
}

// Sort by (?sort=…). Newest first unless chosen. A listing's number only grows, so a higher one is newer.
const age = (p: Profile) => Number(p.reference.replace(/\D/g, '')) || 0;
const low = (n: number | null | undefined) => n ?? Infinity; // no price (quote pending, or a visitor) goes last
const high = (n: number | null | undefined) => n ?? -Infinity;
type Sort<T> = Record<string, { label: string; by: (a: T, b: T) => number }>;
export const ACCOUNT_SORTS: Sort<Profile> = {
  newest: { label: 'Newest first', by: (a, b) => age(b) - age(a) },
  oldest: { label: 'Oldest first', by: (a, b) => age(a) - age(b) },
  priceLow: { label: 'Price: low to high', by: (a, b) => low(a.price) - low(b.price) || age(b) - age(a) },
  priceHigh: { label: 'Price: high to low', by: (a, b) => high(b.price) - high(a.price) || age(b) - age(a) },
  hall: { label: 'Town Hall: high to low', by: (a, b) => b.townHall - a.townHall || age(b) - age(a) },
  xp: { label: 'XP level: high to low', by: (a, b) => b.xp - a.xp || age(b) - age(a) },
};
export const CLAN_SORTS: Sort<Clan> = {
  newest: { label: 'Newest first', by: (a, b) => b.id - a.id },
  oldest: { label: 'Oldest first', by: (a, b) => a.id - b.id },
  priceLow: { label: 'Price: low to high', by: (a, b) => low(a.price) - low(b.price) || b.id - a.id },
  priceHigh: { label: 'Price: high to low', by: (a, b) => high(b.price) - high(a.price) || b.id - a.id },
  level: { label: 'Clan level: high to low', by: (a, b) => b.level - a.level || b.id - a.id },
  league: { label: 'CWL league: high to low', by: (a, b) => leagueRank(b.league) - leagueRank(a.league) || b.id - a.id },
};
export const sorted = <T,>(list: T[], sorts: Sort<T>, params: URLSearchParams) => [...list].sort((sorts[params.get('sort') ?? ''] ?? sorts.newest).by);
