import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEPT } from '../../lib/alerts';
import { RECOVERING } from '../../lib/supabase';
import Alerts from './Alerts';
import SaveKeptAlert from './SaveKeptAlert';

const { rpc, db, session } = vi.hoisted(() => ({
  rpc: vi.fn(async (name: string) => ({ data: name === 'stop_alerts' ? true : null, error: null })),
  db: { alerts: [] as unknown[], removed: [] as unknown[] },
  session: { auth: { loading: false, user: null as null | { id: string; email: string; name: string }, role: 'visitor' } },
}));
const ME = { loading: false, user: { id: 'me', email: 'me@example.test', name: 'Me' }, role: 'buyer' };
const account = (token: string, townHall: number, price: number | null) => ({ reference: token, token, townHall, xp: 1, warStars: 0, items: [], screenshots: ['a.jpg'], checks: {}, available: true, price });

vi.mock('../../lib/supabase', async (original) => {
  const rows = (table: string) => (table === 'alerts' ? db.alerts : table === 'catalogue' ? [account('Fits', 18, 9000), account('TooLow', 16, 900), account('TooDear', 18, 11000), account('NoPrice', 19, null)] : []);
  const from = (table: string) => {
    const q: Record<string, unknown> = { then: (done: (v: unknown) => unknown) => Promise.resolve({ data: rows(table), error: null }).then(done) };
    for (const name of ['select', 'order']) q[name] = () => q;
    q.delete = () => ({ eq: async (_: string, id: number) => { db.removed.push(id); db.alerts = []; return { error: null }; } });
    return q;
  };
  return { ...(await original<typeof import('../../lib/supabase')>()), useAuth: () => session.auth, supabase: { rpc, from } };
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); rpc.mockClear(); localStorage.clear(); db.alerts = []; db.removed = []; session.auth = { loading: false, user: null, role: 'visitor' }; });

const open = (path = '/alerts') => {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.startsWith('/api/v1/catalogue')) {
      return Response.json({
        profiles: [account('Fits', 18, 9000), account('TooLow', 16, 900), account('TooDear', 18, 11000), account('NoPrice', 19, null)],
        waiting: {},
      });
    }
    return Response.json({}, { status: 404 });
  });
  return render(<MemoryRouter initialEntries={[path]}><Alerts /><SaveKeptAlert /></MemoryRouter>);
};
const choose = (hall: string, budget: string) => {
  fireEvent.change(screen.getByLabelText('Town Hall'), { target: { value: hall } });
  fireEvent.change(screen.getByLabelText('Budget'), { target: { value: budget } });
  fireEvent.click(screen.getByRole('button', { name: 'Email me' }));
};

describe('alerts', () => {
  it('keeps a visitor\'s choice, asks them to sign in, and saves it once they have', async () => {
    open();
    expect(screen.queryByText(/One step left/)).toBeNull();
    choose('18', '10000');
    expect(await screen.findByText(/One step left/)).toBeTruthy();
    expect(screen.getByText(/Town Hall 18 or higher, up to ₹10,000/)).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();

    cleanup();
    session.auth = ME;
    open('/');
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('add_alert', { p_hall: 18, p_price: 10000 }));
    expect(localStorage.getItem(KEPT)).toBeNull(); // so it is not saved again on the next visit
  });

  it('forgets a choice after a day, and leaves it alone while a password is being reset', async () => {
    session.auth = ME;
    localStorage.setItem(KEPT, JSON.stringify({ hall: 18, price: 10000, at: Date.now() - 25 * 36e5 }));
    open();
    cleanup();
    localStorage.setItem(KEPT, JSON.stringify({ hall: 18, price: 10000, at: Date.now() }));
    localStorage.setItem(RECOVERING, '1'); // signed in only to set a new password: moving to another page would cancel that
    open('/reset-password');
    expect(rpc).not.toHaveBeenCalled();
    expect(localStorage.getItem(KEPT)).not.toBeNull();
  });

  it('starts from the filters it was opened with, saves for a member, and shows what fits already', async () => {
    session.auth = ME;
    open('/alerts?th=17&max=9500');
    expect((screen.getByLabelText('Town Hall') as HTMLSelectElement).value).toBe('17');
    expect((screen.getByLabelText('Budget') as HTMLSelectElement).value).toBe('10000'); // the next step up
    db.alerts = [{ id: 7, min_hall: 17, max_price: 10000 }];
    fireEvent.click(screen.getByRole('button', { name: 'Email me' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('add_alert', { p_hall: 17, p_price: 10000 }));
    expect(await screen.findByText('Town Hall 17 or higher, up to ₹10,000')).toBeTruthy();
    expect(await screen.findByText('Fits')).toBeTruthy();
    for (const other of ['TooLow', 'TooDear', 'NoPrice']) expect(screen.queryByText(other)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Delete the alert/ }));
    await waitFor(() => expect(db.removed).toEqual([7]));
    expect(await screen.findByText(/You have no alerts yet/)).toBeTruthy();
  });

  it('stops the emails only when the person presses the button, not when the link is opened', async () => {
    open('/alerts?stop=key-1');
    expect(screen.getByRole('heading', { name: 'Stop your alert emails?' })).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Stop all my alerts' }));
    expect(await screen.findByText(/You get no more alert emails/)).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('stop_alerts', { p_key: 'key-1' });
  });
});
