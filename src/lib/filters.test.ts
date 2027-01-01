import { describe, expect, it } from 'vitest';
import type { Clan, Profile } from './catalogue';
import { filterAccounts, filterClans, leagueRank, PRICE_BANDS, PRICE_STOPS, PRICE_TOP, priceStop } from './filters';

const acc = (townHall: number, xp: number, gems: number | null, price: number | null) => ({ townHall, xp, gems, price }) as Profile;
const clan = (level: number, league: string, price: number | null) => ({ level, league, members: 30, price, capitalHall: 5, warWins: 100 }) as Clan;
const f = (q: string) => new URLSearchParams(q);

describe('filters', () => {
  const accounts = [acc(16, 200, 500, 1500), acc(17, 250, null, 7000), acc(18, 300, 9000, null)];
  it('filters accounts by Town Halls, XP, gems and price band', () => {
    expect(filterAccounts(accounts, f(''))).toHaveLength(3);
    expect(filterAccounts(accounts, f('th=16,18'))).toHaveLength(2);
    expect(filterAccounts(accounts, f('xp=200'))).toHaveLength(2); // more than 200
    expect(filterAccounts(accounts, f('gems=1'))).toHaveLength(2);
    expect(filterAccounts(accounts, f('max=2000'))).toEqual([accounts[0]]); // no price, not shown
    expect(filterAccounts(accounts, f('min=5000&max=10000'))).toEqual([accounts[1]]);
  });
  it('ranks Unranked lowest and filters clans by league and level', () => {
    expect(leagueRank('')).toBe(0);
    expect(leagueRank('Gold League I')).toBeGreaterThan(leagueRank('Silver League I'));
    const clans = [clan(10, 'Unranked', 3000), clan(20, 'Master League II', 12000)];
    expect(filterClans(clans, f('league=Crystal League III'))).toEqual([clans[1]]);
    expect(filterClans(clans, f('level=15'))).toEqual([clans[1]]);
    expect(filterClans(clans, f('min=10000'))).toEqual([clans[1]]);
    expect(filterClans(clans, f('capital=6'))).toHaveLength(0);
  });
});

describe('sort by', () => {
  it('shows the newest first, and puts listings without a price last when sorting by price', async () => {
    const { ACCOUNT_SORTS, sorted } = await import('./filters');
    const rows = [{ reference: 'BG-0002', price: 900 }, { reference: 'BG-0010', price: null }, { reference: 'BG-0005', price: 300 }] as never[];
    const refs = (query: string) => sorted(rows, ACCOUNT_SORTS, new URLSearchParams(query)).map((p: { reference: string }) => p.reference);
    expect(refs('')).toEqual(['BG-0010', 'BG-0005', 'BG-0002']);
    expect(refs('sort=priceLow')).toEqual(['BG-0005', 'BG-0002', 'BG-0010']);
    expect(refs('sort=priceHigh')).toEqual(['BG-0002', 'BG-0005', 'BG-0010']);
  });
});

describe('price slider stops', () => {
  it('lands every quick-pick price on a stop, and anything else on the next stop up', () => {
    for (const b of PRICE_BANDS) for (const v of [b.min, b.max]) expect(PRICE_STOPS[priceStop(v)]).toBe(v);
    expect(PRICE_STOPS[priceStop(2200)]).toBe(2500);
    expect(priceStop(999999)).toBe(PRICE_STOPS.length - 1);
    expect(PRICE_STOPS.at(-1)).toBe(PRICE_TOP);
  });
});
