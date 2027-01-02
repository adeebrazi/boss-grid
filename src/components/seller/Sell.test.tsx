import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DRAFT_KEY, EMPTY_DRAFT } from '../../lib/draft';
import DialogHost from '../layout/DialogHost';
import type { Listing } from './MyListings';
import Sell from './Sell';

const { rpc, rows } = vi.hoisted((rows: Record<string, unknown[]> = {}) => ({
  rpc: vi.fn<(name: string, args?: object) => Promise<{ data: unknown; error: null }>>(async () => ({ data: 7, error: null })),
  rows, // what each table holds
}));
vi.mock('../../lib/supabase', async (original) => {
  const from = (table: string) => {
    // the answers come in one after another, as on the site: listings first, private notes last
    const answer = () => new Promise((done) => setTimeout(() => done({ data: rows[table] ?? [], error: null }), 5));
    const q: Record<string, unknown> = { then: (done: (v: unknown) => unknown) => answer().then(done) };
    for (const name of ['select', 'order', 'eq', 'limit']) q[name] = () => q;
    return q;
  };
  return { ...(await original<typeof import('../../lib/supabase')>()), supabase: { rpc, from } };
});

vi.mock('../../lib/photos', async (original) => ({ ...(await original<typeof import('../../lib/photos')>()), deleteFiles: async () => 0 })); // the pictures in R2

const LISTING: Listing = {
  id: 7, token: 'BG1', status: 'listing_approved', reviewer_note: null, kind: 'account', name: '', town_hall: 16, xp: 200, war_stars: null, clan_level: null, clan_league: '', clan_members: null,
  notes: '', expected_price: 100, items: ['barbarian_king'], photos: [
    { id: 1, category: 'Heroes', status: 'approved', original_path: 'o1.jpg', public_path: 'p1.jpg' },
    { id: 2, category: 'Profile', status: 'approved', original_path: 'o2.jpg', public_path: 'p2.jpg' },
    { id: 3, category: 'Home Village', status: 'approved', original_path: 'o3.jpg', public_path: 'p3.jpg' },
  ],
  tag_enc: 'x', cover_photo: null, hero_levels: {}, gems: null, capital_hall: null, war_wins: null,
};
beforeEach(() => {
  Object.assign(rows, { seller_applications: [{ id: 1, status: 'approved', reason: null }], listings: [LISTING], listing_notes: [{ listing_id: 7, note: 'Ravi, call after 6' }] });
});
afterEach(() => { cleanup(); rpc.mockClear(); localStorage.clear(); });

const Address = () => <output aria-label="Address">{useLocation().pathname}</output>;
const address = () => screen.getByLabelText('Address').textContent;
const open = (path: string) => render(
  <MemoryRouter initialEntries={[path]}><DialogHost /><Routes><Route path="/sell/:token?/:step?" element={<Sell userId="u" />} /></Routes><Address /></MemoryRouter>,
);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

it('gives the listings, one of them, its edit form and a new one their own address', async () => {
  open('/sell');
  fireEvent.click(await screen.findByRole('button', { name: 'BG1' }));
  expect(address()).toBe('/sell/BG1');
  expect(await screen.findByText('Ravi, call after 6')).toBeTruthy();
  press('Edit');
  expect(address()).toBe('/sell/BG1/edit');
  expect(screen.getByRole('heading', { name: 'Edit listing' })).toBeTruthy();
  press('Close'); // nothing was changed, so nothing is asked
  await waitFor(() => expect(address()).toBe('/sell/BG1'));
  press('All listings');
  expect(address()).toBe('/sell');
  press('List an account or clan');
  expect(address()).toBe('/sell/new');
  expect(screen.getByRole('heading', { name: 'New listing' })).toBeTruthy();
  press('Close');
  await waitFor(() => expect(address()).toBe('/sell'));
});

it('opens the edit form from a link with the private note in it, and leaves a note alone that was not touched', async () => {
  open('/sell/BG1/edit');
  await screen.findByRole('heading', { name: 'Edit listing' });
  fireEvent.click(screen.getByRole('button', { name: /Price & send/ }));
  expect((screen.getByLabelText(/^Contact details/) as HTMLTextAreaElement).value).toBe('Ravi, call after 6');
  press('Save changes');
  await waitFor(() => expect(address()).toBe('/sell/BG1'));
  expect(rpc.mock.calls.map(([name]) => name)).toEqual(['save_listing']);
});

it('shows a listing that can no longer be edited, and the list instead of one that is not theirs', async () => {
  rows.listings = [{ ...LISTING, status: 'withdrawn', reviewer_note: 'Sold on the site' }];
  open('/sell/BG1/edit');
  expect(await screen.findByRole('button', { name: 'All listings' })).toBeTruthy(); // its details, without an Edit button
  expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  cleanup();
  open('/sell/BG2');
  expect(await screen.findByRole('button', { name: 'BG1' })).toBeTruthy();
});

it('goes back to the list once a listing is deleted', async () => {
  open('/sell/BG1');
  fireEvent.click(await screen.findByRole('button', { name: /Delete listing/ }));
  fireEvent.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete listing' }));
  await waitFor(() => expect(address()).toBe('/sell'));
  expect(rpc).toHaveBeenCalledWith('delete_listing', { p_id: 7 });
});

it('goes on with the saved draft after a reload, and starts a blank listing from the button', async () => {
  localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...EMPTY_DRAFT, town_hall: 16, xp: '123' }));
  const xp = () => (screen.getByLabelText('XP level') as HTMLInputElement).value;
  open('/sell/new');
  await screen.findByRole('heading', { name: 'New listing' });
  expect(xp()).toBe('123');
  press('Close');
  fireEvent.click(await screen.findByRole('button', { name: 'List an account or clan' }));
  expect(xp()).toBe('');
  press('Close');
  fireEvent.click(await screen.findByRole('button', { name: 'Continue your draft' })); // the blank form did not overwrite it
  expect(xp()).toBe('123');
});
