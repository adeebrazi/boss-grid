import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OrdersPage from './OrdersPage';

const mocks = vi.hoisted(() => ({ checkPayment: vi.fn(), orders: [] as object[] }));
vi.mock('../lib/pay', () => ({ checkPayment: mocks.checkPayment }));
vi.mock('../lib/supabase', () => {
  const from = (table: string) => {
    const query: Record<string, unknown> = { then: (done: (r: object) => unknown) => Promise.resolve({ data: table === 'orders' ? mocks.orders : [], error: null }).then(done) };
    for (const step of ['select', 'order', 'or', 'eq']) query[step] = () => query;
    return query;
  };
  return { supabase: { from }, report: () => true };
});
vi.mock('../components/auth/RequireUser', () => ({
  default: ({ children }: { children: (auth: { user: { id: string } }) => ReactNode }) => children({ user: { id: 'me' } }),
}));

const order = (id: number, token: string, status: string) => ({ id, token, status, amount: 6500, payout: 5000, listing_id: id, buyer_id: 'me', seller_id: 'x', note: null, updated_at: '2026-12-24', rzp_payment_id: null, payout_ref: null, paid_out_at: null });
const cart = () => JSON.parse(localStorage.getItem('cart')!) as string[];
const open = (path: string) => render(<MemoryRouter initialEntries={[path]}><OrdersPage /></MemoryRouter>);

beforeEach(() => {
  mocks.checkPayment.mockReset();
  localStorage.setItem('cart', JSON.stringify(['account:A1', 'account:A2', 'clan:C1', 'clan:C2', 'account:A3']));
});
afterEach(() => { cleanup(); localStorage.clear(); });

describe('coming back from the payment page', () => {
  it('asks the server about the payment first, then takes only what was bought out of the cart', async () => {
    mocks.orders = [];
    mocks.checkPayment.mockImplementation(async () => { mocks.orders = [order(7, 'A1', 'payment_received'), order(8, 'C1', 'payment_received'), order(9, 'A2', 'agreed'), order(5, 'A3', 'cancelled')]; return 'paid'; });
    open('/orders?ref=BG-7-abc');
    await screen.findByText(/Your payment arrived.*If an order below is cancelled, you get its money back/); // another buyer may have paid first
    await screen.findByText(/Order #7/);
    expect(mocks.checkPayment.mock.calls).toEqual([['BG-7-abc']]);
    expect(cart()).toEqual(['account:A2', 'clan:C2', 'account:A3']);
  });

  it('keeps the cart and offers to pay again when the payment failed, was stopped or cannot be checked', async () => {
    mocks.orders = [order(7, 'A1', 'agreed')];
    for (const outcome of [async () => 'unpaid', async () => { throw new Error('offline'); }]) {
      mocks.checkPayment.mockReset().mockImplementation(outcome);
      open('/orders?token=PP1&PayerID=X'); // PayPal's way back, for Cancel too
      await screen.findByText(/No payment has arrived yet.*do not pay again/);
      expect((await screen.findByRole('link', { name: 'Pay ₹6,500' })).getAttribute('href')).toBe('/pay/7');
      expect(mocks.checkPayment).toHaveBeenCalledWith('PP1');
      expect(cart()).toHaveLength(5);
      cleanup();
    }
  });

  it('asks the buyer to wait while PayPal checks the payment', async () => {
    mocks.orders = [order(7, 'A1', 'paid')];
    mocks.checkPayment.mockResolvedValue('waiting');
    open('/orders?token=PP1');
    await screen.findByText(/PayPal is still checking your payment/);
  });

  it('checks nothing on an ordinary visit', async () => {
    mocks.orders = [order(7, 'A1', 'agreed')];
    open('/orders');
    await screen.findByText(/Order #7/);
    expect(mocks.checkPayment).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).toBeNull();
  });
});
