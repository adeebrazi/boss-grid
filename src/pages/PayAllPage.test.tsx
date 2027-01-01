import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PayAllPage from './PayAllPage';

const mocks = vi.hoisted(() => ({
  payWays: vi.fn(async () => ({ cashfree: true, paypal: null })), payWith: vi.fn(),
  rows: [] as { id: number; token: string; amount: number; status: string }[],
  rpc: vi.fn(),
}));
vi.mock('../lib/pay', () => ({ payWays: mocks.payWays, payWith: mocks.payWith }));
vi.mock('../lib/supabase', () => {
  mocks.rpc.mockImplementation(async () => ({ data: mocks.rows, error: null }));
  return { supabase: { rpc: mocks.rpc }, report: () => true };
});
vi.mock('../components/auth/RequireUser', () => ({
  default: ({ children }: { children: (auth: { user: { name: string; email: string } }) => ReactNode }) => children({ user: { name: 'B', email: 'b@x.in' } }),
}));

const agreed = () => [{ id: 7, token: 'A1', amount: 13000, status: 'agreed' }, { id: 8, token: 'A2', amount: 6500, status: 'agreed' }];

afterEach(() => {
  cleanup();
  localStorage.clear();
  mocks.payWith.mockReset();
  mocks.rpc.mockClear();
  mocks.rows = agreed();
});

const cart = () => JSON.parse(localStorage.getItem('cart') ?? '[]') as string[];

function open(path = '/pay/cart/7,8') {
  mocks.rows = mocks.rows.length ? mocks.rows : agreed();
  localStorage.setItem('cart', JSON.stringify(['account:A1', 'account:A2', 'account:A3']));
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/pay/cart/:ids" element={<PayAllPage />} />
      </Routes>
    </MemoryRouter>,
  );
}
const PAY = 'Pay ₹19,500'; // 13,000 + 6,500

describe('paying for the whole cart', () => {
  it('lists every account with the total, and takes one payment for all of the orders', async () => {
    open();
    await screen.findByText('₹19,500');
    expect(screen.getByText(/account A1/).closest('li')!.textContent).toContain('₹13,000');
    expect(screen.getByText(/account A2/).closest('li')!.textContent).toContain('₹6,500');
    expect(mocks.rpc).toHaveBeenCalledWith('pay_orders_info', { p_ids: [7, 8] });
    fireEvent.click(await screen.findByRole('button', { name: PAY }));
    await vi.waitFor(() => expect(mocks.payWith).toHaveBeenCalledWith('cashfree', [7, 8]));
    expect(mocks.payWays).toHaveBeenCalledWith(19500);
    expect(cart()).toEqual(['account:A1', 'account:A2', 'account:A3']); // they leave it only once paid (OrdersPage)
  });

  it('offers no payment when an order is missing, paid or cancelled', async () => {
    mocks.rows = [agreed()[0]]; // 8 was not found
    open();
    await screen.findByText(/These orders were not found/);
    expect(screen.queryByRole('button', { name: /^Pay/ })).toBeNull();
    cleanup();
    mocks.rows = [agreed()[0], { ...agreed()[1], status: 'cancelled' }];
    open();
    await screen.findByText(/already paid or were cancelled/);
    expect(screen.queryByRole('button', { name: /^Pay/ })).toBeNull();
  });

  it('says not found for a link that is not 1 to 10 different order numbers, without asking the database', async () => {
    for (const path of ['/pay/cart/abc', '/pay/cart/7,7', '/pay/cart/7,,8', '/pay/cart/0', '/pay/cart/1,2,3,4,5,6,7,8,9,10,11']) {
      open(path);
      await screen.findByText(/These orders were not found/);
      cleanup();
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
