import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askToPay } from '../lib/chatRules';
import PayPage from './PayPage';

const mocks = vi.hoisted(() => ({
  payWays: vi.fn(), payWith: vi.fn(),
  refused: null as string | null, // why the chat did not take the message
  rpc: vi.fn<(name: string, args?: object) => Promise<{ data: unknown; error: null }>>(),
}));
vi.mock('../lib/pay', () => mocks);
vi.mock('../lib/supabase', () => ({
  supabase: { rpc: mocks.rpc },
  report: () => true,
}));
vi.mock('../components/auth/RequireUser', () => ({
  default: ({ children }: { children: (auth: { user: { name: string; email: string } }) => ReactNode }) => children({ user: { name: 'B', email: 'b@x.in' } }),
}));

beforeEach(() => {
  mocks.payWays.mockReset().mockResolvedValue({ cashfree: true, paypal: '168.02' });
  mocks.payWith.mockReset().mockResolvedValue(undefined);
  mocks.refused = null;
  mocks.rpc.mockReset().mockImplementation(async (name) => ({
    data: name === 'send_message' ? mocks.refused : [{ id: 7, token: 'A1', amount: 15600, status: 'agreed' }], error: null,
  }));
  localStorage.setItem('cart', JSON.stringify(['account:A1', 'account:A2']));
  render(<MemoryRouter initialEntries={['/pay/7']}><Routes><Route path="/pay/:id" element={<PayPage />} /></Routes></MemoryRouter>);
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const INDIA = 'Pay ₹15,600', ABROAD = 'Pay US$168.02 with PayPal';

describe('paying for an order', () => {
  it('shows the price in rupees for India and in dollars for abroad, and opens the company the buyer picks', async () => {
    fireEvent.click(await screen.findByRole('button', { name: INDIA }));
    expect(mocks.payWith).toHaveBeenLastCalledWith('cashfree', [7]);
    await vi.waitFor(() => expect(screen.getByRole('button', { name: ABROAD }).hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: ABROAD }));
    expect(mocks.payWith).toHaveBeenLastCalledWith('paypal', [7]);
    expect(mocks.payWays).toHaveBeenCalledWith(15600);
    expect(screen.getByText(/^In India:.*UPI, card or net banking/)).toBeTruthy();
    expect(screen.getByText(/^Outside India:/)).toBeTruthy();
  });

  it('asks the buyer to agree to the terms and to sharing details with the payment company', async () => {
    expect((await screen.findByText(/By paying, you agree/)).textContent).toContain('sharing your email address, phone number and order details with the payment company you pick');
    expect(['terms', 'refund policy', 'privacy policy'].map((name) => screen.getByRole('link', { name }).getAttribute('href'))).toEqual(['/terms', '/refund-policy', '/privacy']);
  });

  it('keeps the account in the cart, and lets the buyer try again, when the payment cannot start', async () => {
    mocks.payWith.mockRejectedValue(new Error('Payment could not be started. Please try again.'));
    fireEvent.click(await screen.findByRole('button', { name: INDIA }));
    await vi.waitFor(() => expect(mocks.payWith).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(screen.getByRole('button', { name: INDIA }).hasAttribute('disabled')).toBe(false));
    expect(JSON.parse(localStorage.getItem('cart')!)).toEqual(['account:A1', 'account:A2']);
  });
});

describe('what the server allows', () => {
  const again = (ways: () => object) => {
    cleanup();
    mocks.payWays.mockImplementation(async () => ways());
    render(
      <MemoryRouter initialEntries={['/pay/7']}>
        <Routes><Route path="/pay/:id" element={<PayPage />} /><Route path="/chat/team" element={<p>The chat page</p>} /></Routes>
      </MemoryRouter>,
    );
  };
  const GET = 'Get the payment details';
  it('offers only the companies that are open', async () => {
    again(() => ({ cashfree: true, paypal: null }));
    await screen.findByRole('button', { name: INDIA });
    expect(screen.queryByRole('button', { name: /PayPal/ })).toBeNull();
    again(() => ({ cashfree: false, paypal: '168.02' }));
    await screen.findByRole('button', { name: ABROAD });
    expect(screen.queryByRole('button', { name: INDIA })).toBeNull();
    expect(screen.queryByRole('button', { name: GET })).toBeNull();
  });
  it('lets the buyer ask the team for the payment details, in their chat with the team, when no company is open', async () => {
    again(() => { throw new Error('Payments are not switched on yet.'); });
    fireEvent.click(await screen.findByRole('button', { name: GET }));
    await screen.findByText('The chat page');
    expect(mocks.rpc.mock.calls.at(-1)).toEqual(['send_message', { p_id: null, p_body: askToPay([7]) }]); // null: to the team
    expect(mocks.payWith).not.toHaveBeenCalled();
  });
  it('stays on the page when the chat did not take that message, so the buyer can press again', async () => {
    mocks.refused = 'Wait 5 seconds between messages.';
    again(() => ({ cashfree: false, paypal: null })); // PayPal alone is open, and there is no dollar rate
    fireEvent.click(await screen.findByRole('button', { name: GET }));
    await vi.waitFor(() => expect(mocks.rpc).toHaveBeenLastCalledWith('send_message', expect.anything()));
    await vi.waitFor(() => expect(screen.getByRole('button', { name: GET }).hasAttribute('disabled')).toBe(false));
    expect(screen.queryByText('The chat page')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Pay/ })).toBeNull();
    expect(['terms', 'refund policy', 'privacy policy', 'Open your chat with the team'].map((name) => screen.getByRole('link', { name }).getAttribute('href'))).toEqual(['/terms', '/refund-policy', '/privacy', '/chat/team']);
  });
});
