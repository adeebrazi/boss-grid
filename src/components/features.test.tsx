import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contactLink } from '../lib/contact';
import { EMPTY_DRAFT } from '../lib/draft';
import { tagProblem } from '../lib/tag';
import Admin from './admin/Admin';
import ListingReview from './admin/ListingReview';
import type { Listing } from './admin/ListingReview';
import Gallery from './catalogue/Gallery';
import { Collection } from './items/Items';
import { SCENERIES, skinsOf } from '../lib/coc';
import ListingWizard from './seller/ListingWizard';
import { ListingDetail } from './seller/MyListings';

const rpc = vi.hoisted(() => vi.fn(async () => ({ data: 1, error: null })));
vi.mock('../lib/supabase', async (original) => {
  const answer = { data: [], error: null };
  const query = () => {
    const q: Record<string, unknown> = { then: (done: (v: typeof answer) => unknown) => Promise.resolve(answer).then(done) };
    for (const name of ['select', 'order', 'eq', 'neq', 'limit', 'or']) q[name] = () => q;
    return q;
  };
  return { ...(await original<typeof import('../lib/supabase')>()), supabase: { rpc, from: query } };
});

afterEach(() => {
  cleanup();
  rpc.mockClear();
});

const shot = () => screen.getByRole('img', { name: /^Screenshot \d of X$/ }).getAttribute('src');

describe('screenshots', () => {
  it('moves with arrows and swipes, and opens full screen on the same page', () => {
    render(<Gallery shots={['a.jpg', 'b.jpg', 'c.jpg']} name="X" />);
    fireEvent.click(screen.getByRole('button', { name: 'Next screenshot' }));
    expect(shot()).toBe('b.jpg');
    const stage = screen.getByRole('button', { name: 'Enlarge screenshot' });
    const swipe = (from: number, to: number) => {
      fireEvent.pointerDown(stage, { clientX: from });
      fireEvent.pointerUp(stage, { clientX: to });
      fireEvent.click(stage);
    };
    swipe(200, 50);
    expect(shot()).toBe('c.jpg');
    swipe(50, 200);
    expect(shot()).toBe('b.jpg');
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull(); // a swipe is not a tap
    fireEvent.click(screen.getByRole('button', { name: /Full screen/ }));
    expect(screen.getByAltText('Screenshot 2 of X, enlarged')).toBeTruthy();
  });
});

describe('editing a listing', () => {
  const editing = {
    id: 7,
    photos: [
      { id: 1, category: 'Heroes', url: '/img/one.jpg' },
      { id: 2, category: 'Profile', url: '/img/two.jpg' },
      { id: 3, category: 'Home Village', url: '/img/three.jpg' },
    ],
  };
  const start = { ...EMPTY_DRAFT, town_hall: 16, xp: '200', items: ['barbarian_king'], expected_price: '10' };

  it('opens any step, shows the photos it keeps, and saves from there without a name', async () => {
    const close = vi.fn();
    render(<ListingWizard userId="u" start={start} editing={editing} onClose={close} />);
    fireEvent.click(screen.getByRole('button', { name: /Photos/ }));
    expect(screen.getByAltText('Heroes screenshot').getAttribute('src')).toBe('/img/one.jpg');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await vi.waitFor(() => expect(close).toHaveBeenCalledWith(true));
    expect(rpc).toHaveBeenCalledTimes(1); // the listing only: no photo is removed or re-sent
    expect(rpc).toHaveBeenCalledWith('save_listing', expect.objectContaining({ p_id: 7 }));
  });

  it('rejects 0 images on both new and edited listings', () => {
    render(<ListingWizard userId="u" start={start} editing={{ id: 7, photos: [] }} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Price & send/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(rpc).not.toHaveBeenCalled();
    expect(screen.getByText(/1 to 8 screenshots, max 4 MB each \(0\/8 added\)/)).toBeTruthy();
    cleanup();
    render(<ListingWizard userId="u" start={start} editing={null} onClose={() => {}} />);
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText(/1 to 8 screenshots, max 4 MB each \(0\/8 added\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText(/1 to 8 screenshots, max 4 MB each \(0\/8 added\)/)).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('accepts 1 image on an edited listing', async () => {
    const close = vi.fn();
    render(<ListingWizard userId="u" start={start} editing={{ id: 7, photos: [{ id: 1, category: 'Heroes', url: '/img/one.jpg' }] }} onClose={close} />);
    fireEvent.click(screen.getByRole('button', { name: /Photos/ }));
    expect(screen.getByText(/1 to 8 screenshots, max 4 MB each \(1\/8 added\)/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await vi.waitFor(() => expect(close).toHaveBeenCalledWith(true));
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('save_listing', expect.objectContaining({ p_id: 7 }));
  });

  it('keeps a change while jumping, and does not save something incomplete', () => {
    render(<ListingWizard userId="u" start={start} editing={editing} onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText('XP level'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Price & send/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(rpc).not.toHaveBeenCalled();
    expect((screen.getByLabelText('XP level') as HTMLInputElement).value).toBe(''); // back on Basics
  });
});

describe('contact details', () => {
  it('come first on your own listing, in the private box, with Open and Copy', () => {
    const l = { id: 1, token: 'BG1', status: 'listing_approved', reviewer_note: null, kind: 'account' as const, name: '', town_hall: 16, xp: 1, war_stars: null, clan_level: null, clan_league: '', clan_members: null, notes: '', expected_price: null, items: [], photos: [], tag_enc: 'x', cover_photo: null, hero_levels: {}, gems: null, capital_hall: null, war_wins: null };
    const nothing = () => {};
    const { container } = render(
      <MemoryRouter>
        <ListingDetail l={l} text="Live" sale="open" note="Ravi ravi@example.test" onBack={nothing} onEdit={nothing} onSold={nothing} onDelete={nothing} onWithdraw={nothing} onDeletePhoto={nothing} onBanner={nothing} onAddTag={nothing} onSaveNote={nothing} />
      </MemoryRouter>,
    );
    expect(container.querySelector('h2')?.textContent).toMatch(/^Private/);
    expect(screen.getByRole('heading', { name: 'Contact details' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open/ }).getAttribute('href')).toBe('mailto:ravi@example.test');
    expect(screen.getByRole('button', { name: /Copy/ })).toBeTruthy();
  });

  it('shows each hero level on its card', () => {
    render(<Collection ids={['barbarian_king']} levels={{ barbarian_king: 95 }} />);
    expect(screen.getByLabelText('Level 95').textContent).toBe('Lv 95');
  });

  it('keeps hero skins closed until the hero is tapped', () => {
    const skin = skinsOf('barbarian_king')[0];
    render(<Collection ids={['barbarian_king', skin.id]} />);
    expect(screen.queryByText(skin.name)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Barbarian King/ }));
    expect(screen.getAllByText(skin.name).length).toBeGreaterThan(0);
  });

  it('opens only links and emails: a phone number opened WhatsApp, which is switched off', () => {
    expect(contactLink('see https://example.test/me now')).toBe('https://example.test/me');
    expect(contactLink('mail: a.b@example.test')).toBe('mailto:a.b@example.test');
    expect(contactLink('+44 7700 900123')).toBeNull();
    expect(contactLink('javascript:alert(1), room 12')).toBeNull();
  });
});

describe('tags', () => {
  it('accepts game tags and explains the rest', () => {
    expect(tagProblem('#2pyl q', 'clan')).toBeNull();
    expect(tagProblem('#2OYL', 'account')).toBeNull(); // the letter O is read as zero
    expect(tagProblem('#ABC123', 'clan')).toContain('clan profile');
  });
});

describe('admin dashboard', () => {
  it('opens what a card counts', () => {
    render(<MemoryRouter initialEntries={['/admin']}><Routes><Route path="/admin/:tab?/:id?" element={<Admin userId="u" role="admin" />} /></Routes></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Listings to check/ }));
    expect(screen.getByRole('heading', { level: 1, name: 'Listings' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^to check/ }).className).toContain('btn-primary');
  });

  it('keeps overview, approvals, and users inside Directory and falls back to overview for removed/unknown tabs', () => {
    for (const [path, tab] of [['/admin/users', 'users'], ['/admin/approvals', 'approvals'], ['/admin/audit', 'overview'], ['/admin', 'overview'], ['/admin/nonsense', 'overview']]) {
      render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/admin/:tab?/:id?" element={<Admin userId="u" role="admin" />} /></Routes></MemoryRouter>);
      expect(screen.getAllByRole('link').filter((a) => a.getAttribute('aria-current')).map((a) => a.textContent), path).toEqual([tab]);
      cleanup();
    }
    render(<MemoryRouter initialEntries={['/admin/listings']}><Routes><Route path="/admin/:tab?/:id?" element={<Admin userId="u" role="admin" />} /></Routes></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1, name: 'Listings' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'overview' })).toBeNull();
    cleanup();
    render(<MemoryRouter initialEntries={['/admin/orders']}><Routes><Route path="/admin/:tab?/:id?" element={<Admin userId="u" role="admin" />} /></Routes></MemoryRouter>);
    expect(screen.getByRole('heading', { level: 1, name: 'Orders' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'overview' })).toBeNull();
  });
});

describe('checking a listing', () => {
  it('acts on the picture on show, and allows ownership only after evidence', () => {
    const photo = (id: number, category: string) => ({ id, category, status: 'approved', original_path: 'o', public_path: `${id}.jpg` });
    const onReject = vi.fn();
    const onStatus = vi.fn();
    render(
      <MemoryRouter>
        <ListingReview l={{ id: 18, status: 'listing_approved', kind: 'account', name: 'N', token: 'BG1', items: [], photos: [photo(1, 'Heroes'), photo(2, 'Pets')], evidence_ok: false, ownership_ok: false } as unknown as Listing}
          seller="s@example.test" moves={['availability_confirmed', 'withheld']} onStatus={onStatus} onCheck={() => {}} onHide={() => {}} onReject={onReject} onTag={() => {}} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Next screenshot' }));
    fireEvent.click(screen.getByRole('button', { name: /Reject photo/ }));
    expect(onReject).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
    expect((screen.getByRole('button', { name: /Ownership verified/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Put on hold' }));
    expect(onStatus).toHaveBeenCalledWith('withheld');
  });
});

describe('collection on a phone', () => {
  it('adds a hidden second copy only to sections of five or more, so the row can slide without a gap', () => {
    const { container } = render(<Collection ids={SCENERIES.map((s) => s.id)} />);
    const many = container.querySelectorAll('li.copy[aria-hidden="true"]').length;
    expect(many).toBe(SCENERIES.length);
    cleanup();
    const few = render(<Collection ids={SCENERIES.slice(0, 3).map((s) => s.id)} />);
    expect(few.container.querySelectorAll('li.copy').length).toBe(0);
  });
});
