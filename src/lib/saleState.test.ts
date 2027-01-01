import { describe, expect, it, test } from 'vitest';
import { saleState } from './saleState';

test('only an open listing can be edited or marked sold', () => {
  const l = (status: string, reviewer_note: string | null = null) => ({ status, reviewer_note });
  expect(saleState(l('listing_approved'), false, false)).toEqual({ text: 'Live', sale: 'open' });
  expect(saleState(l('listing_approved'), true, false).sale).toBe('reserved');
  expect(saleState(l('withdrawn', 'Sold'), false, false)).toEqual({ text: 'Sold', sale: 'done' });
  expect(saleState(l('withdrawn', 'Sold: order #3'), false, true)).toEqual({ text: 'Sold', sale: 'done' });
  expect(saleState(l('withdrawn'), false, false)).toEqual({ text: 'withdrawn', sale: 'done' });
});

describe('sorting your own listings', () => {
  it('puts the newest first and orders by price either way', async () => {
    const { SORTS } = await import('./sortListings');
    const rows = [{ id: 1, expected_price: 500 }, { id: 3, expected_price: null }, { id: 2, expected_price: 900 }] as never[];
    const ids = (key: string) => [...rows].sort(SORTS[key].by).map((l: { id: number }) => l.id);
    expect(ids('newest')).toEqual([3, 2, 1]);
    expect(ids('priceHigh')).toEqual([2, 1, 3]);
    expect(ids('priceLow')).toEqual([1, 2, 3]);
  });
});
