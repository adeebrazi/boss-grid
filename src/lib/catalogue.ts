import { useEffect, useState } from 'react';
import { firebaseGetIdToken } from './firebase';
import { hallOf } from './halls';
import { publicPhoto } from './photos';

// Public fields only. They come from the `catalogue` view, which never selects private columns.
export type Profile = {
  reference: string;
  token: string;
  name: string; // a label made from the token; the in-game name is for staff only
  townHall: number;
  xp: number;
  warStars: number | null;
  items: string[]; // ids from coc.json
  screenshots: string[]; // redacted, approved copies only
  checks: { sellerRegistration: boolean; evidenceReview: boolean; ownership: boolean };
  available: boolean; // true only once availability is confirmed
  price: number | null; // website price in ₹, worked out by the database
  heroLevels: Record<string, number>; gems: number | null;
  seller: string | null; // the seller's public code, such as S1A2B3C
};
// A clan with a token was listed by a seller; its name stays private. The others are added by the team.
export type Clan = {
  id: number; name: string; level: number; league: string; members: number; note: string;
  token?: string; items?: string[]; screenshots?: string[];
  price?: number | null; available?: boolean; checks?: Profile['checks']; // seller listings only
  seller?: string | null; capitalHall?: number | null; warWins?: number | null;
};
// A seller as everyone sees them: a code and their record, never a name or contact.
export type Seller = { code: string; name: string | null; avatar?: string | null; registered: boolean; since: string | null; listed: number; live: number; sold: number; rating: number | null; ratings: number };
export const clanKey = (c: Clan) => `clan:${c.token ?? c.id}`;
export const clanPath = (c: Clan) => `/clans/${encodeURIComponent(c.token ?? `clan-${c.id}`)}`;
// The same sum as the `catalogue` view, for showing a seller what buyers will see.
export const websitePrice = (expected: string) => (Number(expected) > 0 ? Math.round(Number(expected) * 1.3) : null);
export const priceText = (price: number | null) => (price ? `₹${price.toLocaleString('en-IN')}` : 'Quote pending');
export type Catalogue = { profiles: Profile[]; waiting: Record<string, number> };

const photoUrls = (paths: string[]) => paths.map(publicPhoto);

async function loadLive(): Promise<Catalogue> {
  const token = await firebaseGetIdToken();
  const res = await fetch('/api/v1/catalogue', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error('api_unavailable');
  const data = (await res.json()) as { profiles: Profile[]; waiting: Record<string, number> };
  return {
    profiles: (data.profiles ?? []).map((r) => ({ ...r, name: r.token, items: r.items ?? [], heroLevels: r.heroLevels ?? {}, seller: r.seller ?? null, screenshots: photoUrls(r.screenshots ?? []) })),
    waiting: data.waiting ?? {},
  };
}

// What was fetched before the app's first draw, for the first component that asks for it.
const ready = new Map<unknown, unknown>();

function useLoad<T>(load: () => Promise<T>) {
  const [state, setState] = useState<{ data: T | null; failed: boolean }>(() => ({ data: (ready.get(load) as T | undefined) ?? null, failed: false }));
  useEffect(() => {
    if (ready.delete(load)) return; // drawn already
    let live = true;
    load().then(
      (data) => live && setState({ data, failed: false }),
      () => live && setState({ data: null, failed: true }),
    );
    return () => {
      live = false;
    };
  }, [load]);
  return state;
}

// Only profiles with screenshots are ever shown.
async function loadCatalogue(): Promise<Catalogue> {
  const live = await loadLive();
  return { ...live, profiles: live.profiles.filter((p) => p.screenshots.length > 0) };
}

async function loadClans(): Promise<Clan[]> {
  const token = await firebaseGetIdToken();
  const res = await fetch('/api/v1/clans', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!res.ok) throw new Error('unavailable');
  const data = (await res.json()) as { listedClans?: Clan[]; teamClans?: Clan[] };
  const sellers = (data.listedClans ?? []).map((c) => ({
    ...c, name: c.token ?? c.name, items: c.items ?? [], screenshots: photoUrls(c.screenshots ?? []),
  }));
  return [...sellers, ...(data.teamClans ?? [])];
}

async function loadSellers(): Promise<Seller[]> {
  const res = await fetch('/api/v1/sellers');
  if (!res.ok) throw new Error('unavailable');
  return ((await res.json()) as Seller[]).sort((a, b) => b.sold - a.sold || b.listed - a.listed);
}

// Fetches what a page needs before the app starts (src/main.tsx), so the text the Worker sent does not turn into grey boxes first.
export async function preload(path: string) {
  const [, kind, one] = path.split('/');
  const seller = one && !hallOf(one) ? [loadSellers] : [];
  const need: (() => Promise<unknown>)[] = kind === '' ? [loadCatalogue, loadClans] : kind === 'accounts' ? [loadCatalogue, ...seller] : kind === 'clans' ? [loadClans, ...seller]
    : kind === 'sellers' ? [loadSellers, ...(one ? [loadCatalogue, loadClans] : [])] : [];
  let late = false;
  const all = need.map(async (load) => {
    const data = await load().catch(() => undefined); // the page asks again itself, and says so when that fails too
    if (data && !late) ready.set(load, data);
  });
  await Promise.race([Promise.all(all), new Promise((done) => setTimeout(done, 1500))]);
  late = true;
}

export const useCatalogue = () => useLoad(loadCatalogue);
export const useSellers = () => useLoad(loadSellers);
export const useClans = () => useLoad(loadClans);
// what buyers call a seller: their username, or their code until they claim one
export const sellerLabel = (s: Pick<Seller, 'code' | 'name'>) => s.name || `Seller ${s.code}`;
