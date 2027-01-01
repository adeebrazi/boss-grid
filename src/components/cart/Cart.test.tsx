import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Cart from './Cart';

const state = vi.hoisted(() => ({
  few: ['account:A1', 'account:A2', 'account:A3', 'clan:C1'],
  ids: ['account:A1', 'account:A2', 'account:A3', 'clan:C1'],
  prices: { A1: 12000, A2: 8500, A3: null } as Record<string, number | null>, // any other account costs 1,000
  user: { id: 'u', email: 'b@x.in', name: 'B' } as { id: string; email: string; name: string } | null,
  toggleCart: vi.fn(),
  unpaid: [] as { id: number }[], // the buyer's own unpaid orders, as the database would return them
  buyCartError: null as string | null, // what the database says when one account cannot be bought
  rpc: vi.fn(async (name: string) => (name === 'buy_cart' && state.buyCartError
    ? { data: null, error: { message: state.buyCartError } }
    : { data: name === 'send_message' ? null : name === 'buy_cart' ? [11, 12] : 9, error: null })), // null: the chat delivered it
}));
const profile = (token: string, price: number | null) => ({ token, name: `Acct ${token}`, townHall: 14, price, screenshots: ['a.jpg'] });

vi.mock('../../lib/cart', () => ({ useCart: () => state.ids, toggleCart: state.toggleCart }));
vi.mock('../../lib/supabase', () => {
  const orders = () => {
    const q: Record<string, unknown> = { then: (done: (v: unknown) => unknown) => Promise.resolve({ data: state.unpaid, error: null }).then(done) };
    for (const name of ['select', 'eq', 'limit']) q[name] = () => q;
    return q;
  };
  return { supabase: { rpc: state.rpc, from: orders }, report: (result: { error: unknown }) => !result.error, useAuth: () => ({ loading: false, user: state.user, role: 'buyer' }) };
});
vi.mock('../auth/RequireUser', () => ({ SignInOptions: () => <p>sign-in options</p> }));
vi.mock('../../lib/catalogue', async (original) => ({
  ...(await original<typeof import('../../lib/catalogue')>()),
  useCatalogue: () => ({
    data: { profiles: state.ids.filter((id) => id.startsWith('account:')).map((id) => profile(id.slice(8), id.slice(8) in state.prices ? state.prices[id.slice(8)] : 1000)), waiting: {} },
    failed: false,
  }),
  useClans: () => ({ data: [{ id: 5, name: 'Some Clan', level: 8, league: 'Gold', members: 30, note: '', token: 'C1' }], failed: false }),
}));

const PayStub = () => <p>pay page {useParams().id}</p>;
const PayAllStub = () => <p>pay all {useParams().ids}</p>;
const cart = () => render(
  <MemoryRouter initialEntries={['/cart']}>
    <Routes>
      <Route path="/cart" element={<Cart />} />
      <Route path="/pay/:id" element={<PayStub />} />
      <Route path="/pay/cart/:ids" element={<PayAllStub />} />
      <Route path="/chat/team" element={<p>chat page</p>} />
    </Routes>
  </MemoryRouter>,
);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  state.toggleCart.mockClear();
  state.rpc.mockClear();
  state.unpaid = [];
  state.buyCartError = null;
  state.ids = state.few;
  state.user = { id: 'u', email: 'b@x.in', name: 'B' };
});

describe('the cart', () => {
  it('shows the total of the accounts that have a price, and leaves out the quote-pending one', () => {
    cart();
    const summary = screen.getByRole('complementary');
    expect(within(summary).getByText('₹20,500')).toBeTruthy(); // 12,000 + 8,500, not the account without a price
    expect(within(summary).getByText(/2 account\(s\) with a price/)).toBeTruthy();
  });

  it('asks a signed-out visitor to sign in instead of showing a total', () => {
    state.user = null;
    cart();
    const summary = screen.getByRole('complementary');
    expect(within(summary).getByText('Sign in to see the total.')).toBeTruthy();
    expect(within(summary).queryByText(/₹/)).toBeNull();
  });

  it('has a labelled Remove button on every row that takes only that item out', () => {
    cart();
    const remove = screen.getByRole('button', { name: 'Remove Acct A2 from cart' });
    expect(remove.textContent).toContain('Remove');
    fireEvent.click(remove);
    expect(state.toggleCart).toHaveBeenCalledOnce();
    expect(state.toggleCart).toHaveBeenCalledWith('account:A2');
  });

  it('Buy now makes the order and opens its pay page, and nothing leaves the cart before the money is taken', async () => {
    cart();
    fireEvent.click(screen.getAllByRole('button', { name: 'Buy now' })[0]);
    await screen.findByText('pay page 9');
    expect(state.rpc).toHaveBeenCalledWith('buy_listing', { p_token: 'A1' });
    expect(state.toggleCart).not.toHaveBeenCalled();
  });

  it('Buy now carries on with an unpaid order instead of failing on a second one', async () => {
    state.unpaid = [{ id: 41 }]; // an earlier payment was closed or failed
    cart();
    fireEvent.click(screen.getAllByRole('button', { name: 'Buy now' })[0]);
    await screen.findByText('pay page 41');
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it('Buy all makes the orders for every account that has a price and opens one payment for them', async () => {
    cart();
    fireEvent.click(screen.getByRole('button', { name: 'Buy all 2 accounts · ₹20,500' }));
    await screen.findByText('pay all 11,12');
    expect(state.rpc).toHaveBeenCalledWith('buy_cart', { p_tokens: ['A1', 'A2'] }); // not A3 (no price) and not the clan
    expect(state.toggleCart).not.toHaveBeenCalled(); // nothing leaves the cart before the money is taken
  });

  it('offers Buy all only to a signed-in buyer with two or more accounts that have a price', () => {
    state.ids = ['account:A1', 'account:A3', 'clan:C1']; // only one has a price
    cart();
    expect(screen.queryByRole('button', { name: /Buy all/ })).toBeNull();
    cleanup();
    state.ids = state.few;
    state.user = null;
    cart();
    expect(screen.queryByRole('button', { name: /Buy all/ })).toBeNull();
  });

  it('does not offer a payment for more than 10 accounts, and says how many to remove', () => {
    state.ids = Array.from({ length: 12 }, (_, i) => `account:BG${i}`); // 1,000 each
    cart();
    expect((screen.getByRole('button', { name: /Buy all/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Buy up to 10 accounts in one payment. Remove 2 to continue.')).toBeTruthy();
  });

  it('keeps the cart and lets the buyer try again when one account cannot be bought', async () => {
    state.buyCartError = 'Account A2: That listing is not available.';
    cart();
    fireEvent.click(screen.getByRole('button', { name: /Buy all 2 accounts/ }));
    await vi.waitFor(() => expect(state.rpc).toHaveBeenCalledWith('buy_cart', { p_tokens: ['A1', 'A2'] }));
    await vi.waitFor(() => expect((screen.getByRole('button', { name: /Buy all 2 accounts/ }) as HTMLButtonElement).disabled).toBe(false));
    expect(screen.queryByText(/pay all/)).toBeNull();
    expect(state.toggleCart).not.toHaveBeenCalled();
  });

  const sentToChat = () => (state.rpc.mock.calls as unknown as [string, { p_body: string }][]).filter(([name]) => name === 'send_message').map(([, args]) => args.p_body);
  const enquire = async () => {
    cart();
    fireEvent.click(screen.getByRole('button', { name: 'Send enquiry to the team' }));
    await screen.findByText('chat page');
  };

  it('sends the token of every item to the chat, one per line', async () => {
    await enquire();
    expect(sentToChat()).toEqual([['I am interested in 4 item(s):', 'account A1', 'account A2', 'account A3', 'clan listing C1'].join('\n')]);
    expect(state.rpc.mock.calls).toEqual([['send_message', { p_id: null, p_body: sentToChat()[0] }]]); // null: to the team; no chat is made before there is a message
  });

  it('splits a long cart over several messages 5 seconds apart, so no token is lost to the chat limits', async () => {
    const tokens = Array.from({ length: 80 }, (_, i) => `BG${10000000 + i}`);
    state.ids = tokens.map((token) => `account:${token}`);
    vi.useFakeTimers();
    cart();
    fireEvent.click(screen.getByRole('button', { name: 'Send enquiry to the team' }));
    await act(() => vi.advanceTimersByTimeAsync(4900));
    expect(sentToChat()).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(200));
    vi.useRealTimers();
    await screen.findByText('chat page');
    const bodies = sentToChat();
    expect(bodies).toHaveLength(2);
    for (const body of bodies) expect(body.length).toBeLessThanOrEqual(1000);
    for (const token of tokens) expect(bodies.join('\n')).toContain(token);
  });
});
