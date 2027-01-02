import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import Users from './Users';
import type { Listing } from './ListingReview';

vi.mock('../../lib/catalogue', () => ({ useSellers: () => ({ data: [{ code: 'SAAAAAA', sold: 3, rating: 4.5, ratings: 2 }] }) }));

const users = [
  { id: 'o', name: 'Owner', email: 'o@x.test', role: 'admin', seller_code: 'SOOOOOO' },
  { id: 'a', name: 'Ada', email: 'a@x.test', role: 'admin', seller_code: 'SBBBBBB' },
  { id: 's', name: 'Sam', email: 's@x.test', role: 'seller', seller_code: 'SAAAAAA' },
  { id: 'b', name: 'Bea', email: 'b@x.test', role: 'buyer', seller_code: 'SCCCCCC' },
];
const listings = [{ id: 1, seller_id: 's', status: 'listing_approved', items: [], photos: [] }] as unknown as Listing[];

describe('user directory', () => {
  it('splits people into groups and shows seller details only in the sellers view', () => {
    render(<MemoryRouter><Users users={users} applications={[{ user_id: 's', whatsapp: '+91 90000 00000', country: 'India', status: 'approved' }]} listings={listings} owners={['o']} userId="o" superAdmin run={() => {}} /></MemoryRouter>);
    expect(screen.getByRole('button', { name: 'super admins (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'admins (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'buyers (1)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'members (0)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'traders (0)' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /officers/ })).toBeNull();
    expect(screen.queryByText('+91 90000 00000')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'sellers (1)' }));
    expect(screen.getByText('+91 90000 00000')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'SAAAAAA' }).getAttribute('href')).toBe('/sellers/SAAAAAA');
    expect(screen.getByLabelText('Rated 4.5 out of 5 by 2 buyers')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'all (4)' }));
    fireEvent.change(screen.getByLabelText('Search people'), { target: { value: 'bea' } });
    expect(screen.getAllByRole('row')).toHaveLength(2); // header and Bea
  });
});
