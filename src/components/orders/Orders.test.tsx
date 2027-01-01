import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '../../lib/supabase';
import Admin from '../admin/Admin';
import DialogHost from '../layout/DialogHost';
import Orders from './Orders';

const { rpc, rows, toJpeg } = vi.hoisted(() => ({
  toJpeg: vi.fn<(file: Blob, max?: number) => Promise<Blob>>(async () => new Blob(['jpg'])),
  rpc: vi.fn<(name: string, args?: object) => Promise<{ data: unknown; error: unknown }>>(async () => ({ data: [], error: null })),
  rows: {} as Record<string, unknown>, // what each table answers
}));
vi.mock('../../lib/photos', async (original) => ({ ...(await original<typeof import('../../lib/photos')>()), toJpeg }));
vi.mock('../../lib/supabase', async (original) => {
  const from = (table: string) => {
    const answer = { data: rows[table] ?? [], error: null };
    const q: Record<string, unknown> = { then: (done: (v: typeof answer) => unknown) => Promise.resolve(answer).then(done) };
    for (const name of ['select', 'order', 'eq', 'neq', 'limit', 'or', 'maybeSingle']) q[name] = () => q;
    return q;
  };
  return { ...(await original<typeof import('../../lib/supabase')>()), supabase: { rpc, from } };
});

const order = (id: number, status: string, more: object = {}) => ({
  id, listing_id: id, conversation_id: 100 + id, buyer_id: 'asha', seller_id: 'ravi', token: `A${id}`, amount: 13000, payout: 10000, status, note: null,
  created_at: '2026-12-20T10:00:00Z', updated_at: '2026-12-21T10:00:00Z', rzp_payment_id: null, payout_ref: null, paid_out_at: null, ...more,
});
beforeEach(() => {
  rows.profiles = [{ id: 'asha', name: 'Asha', email: 'asha@test.local' }, { id: 'ravi', name: 'Ravi', email: 'ravi@test.local' }];
});
afterEach(() => { cleanup(); rpc.mockClear(); for (const table of Object.keys(rows)) delete rows[table]; });

const press = (name: RegExp | string) => fireEvent.click(screen.getByRole('button', { name }));
const card = (id: number) => screen.getByRole('heading', { name: new RegExp(`^Order #${id} `) }).closest('article')!;
const openAdmin = (role: Role, path = '/admin/orders') => render(
  <MemoryRouter initialEntries={[path]}><DialogHost /><Routes><Route path="/admin/:tab?/:id?" element={<Admin userId="boss" role={role} />} /></Routes></MemoryRouter>,
);
async function openOrders(role: Role) {
  openAdmin(role);
  await screen.findAllByRole('heading', { name: /^Order #/ });
}
// answers the question on screen, with a text where it asks for one
async function answer(button: string, text?: string) {
  const dialog = await screen.findByRole('alertdialog');
  if (text !== undefined) fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: text } });
  await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: button })); });
}

describe('approving payments by hand', () => {
  it('moves an order on only after a super admin gives the reference of the money they saw', async () => {
    rows.orders = [order(7, 'agreed')];
    await openOrders('super_admin');
    press('Payment received');
    expect(await screen.findByText(/A screenshot can be faked/)).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('confirm_payment', expect.anything());
    await answer('Approve payment', 'UTR0001112223');
    expect(rpc).toHaveBeenCalledWith('confirm_payment', { p_id: 7, p_ref: 'UTR0001112223', p_hold: false });
  });

  it('keeps a PayPal payment on hold, and approves it once the money is in the bank', async () => {
    rows.orders = [order(7, 'agreed'), order(8, 'paid', { rzp_payment_id: 'PP12345678' })];
    await openOrders('super_admin');
    fireEvent.click(within(card(7)).getByRole('button', { name: 'PayPal: put on hold' }));
    await answer('Put on hold', 'PP99999999');
    expect(rpc).toHaveBeenCalledWith('confirm_payment', { p_id: 7, p_ref: 'PP99999999', p_hold: true });
    expect(within(card(8)).queryByRole('button', { name: 'PayPal: put on hold' })).toBeNull();
    fireEvent.click(within(card(8)).getByRole('button', { name: 'The money is in our bank' }));
    await answer('Approve payment');
    expect(rpc).toHaveBeenCalledWith('confirm_payment', { p_id: 8, p_ref: null, p_hold: false });
  });

  it('offers the same reference for the next order of that buyer, since one payment can cover several', async () => {
    rows.orders = [order(7, 'agreed'), order(8, 'agreed'), order(9, 'agreed', { buyer_id: 'other' })];
    await openOrders('super_admin');
    fireEvent.click(within(card(7)).getByRole('button', { name: 'Payment received' }));
    await answer('Approve payment', 'UTR0001112223');
    for (const [id, value] of [[8, 'UTR0001112223'], [9, '']] as const) {
      fireEvent.click(within(card(id)).getByRole('button', { name: 'Payment received' }));
      expect((within(await screen.findByRole('alertdialog')).getByRole('textbox') as HTMLInputElement).value, `order ${id}`).toBe(value);
      await answer('Cancel');
    }
  });

  it('lets other admins do the handover, but not approve a payment', async () => {
    rows.orders = [order(7, 'agreed'), order(8, 'paid'), order(9, 'payment_received')];
    await openOrders('admin');
    expect(screen.queryByRole('button', { name: /^Payment received$|on hold$|in our bank/ })).toBeNull();
    expect(within(card(9)).getByRole('button', { name: 'Mark: Account transferred' })).toBeTruthy();
  });
});

describe('following every order', () => {
  it('shows who buys and sells, when and in which chat, and sorts the orders by step', async () => {
    rows.orders = [order(10, 'cancelled'), order(9, 'completed'), order(8, 'paid'), order(7, 'agreed')];
    await openOrders('super_admin');
    expect(card(7).textContent).toMatch(/Buyer: Asha \(asha@test\.local\).*Seller: Ravi \(ravi@test\.local\).*20\/12\/2026.*chat #107/);
    expect(within(card(7)).getByRole('link', { name: 'chat #107' }).getAttribute('href')).toBe('/admin/chats/107');
    expect(screen.getAllByRole('heading', { name: /^Order #/ })).toHaveLength(4);
    for (const [name, id] of [['waiting for payment (1)', 7], ['on hold (1)', 8], ['payout due (1)', 9], ['cancelled (1)', 10]] as const) {
      press(name);
      expect(screen.getAllByRole('heading', { name: /^Order #/ }).map((h) => h.textContent), name).toEqual([expect.stringContaining(`Order #${id} `)]);
    }
    press('payment received (0)');
    expect(screen.getByText('No orders here.')).toBeTruthy();
    press('all (4)');
    expect(screen.getAllByRole('heading', { name: /^Order #/ })).toHaveLength(4);
  });

  it('counts the orders in progress on the overview, which opens them', async () => {
    rows.orders = [order(10, 'cancelled'), order(9, 'completed'), order(8, 'paid'), order(7, 'agreed')];
    openAdmin('super_admin', '/admin');
    fireEvent.click(await screen.findByRole('button', { name: /^2\s*Orders in progress/ }));
    expect(await screen.findByRole('heading', { name: /^Order #7 / })).toBeTruthy();
  });

  it('tells the buyer and the seller to wait while a payment is on hold, and the seller before any payment', async () => {
    rows.orders = [order(8, 'paid')];
    for (const who of ['asha', 'ravi']) {
      render(<MemoryRouter><Orders userId={who} mine /></MemoryRouter>);
      expect(await screen.findByText(/on hold until the money is in our bank/), who).toBeTruthy();
      expect(screen.queryByRole('button', { name: /\(\d+\)/ }), who).toBeNull(); // the filters are for the team
      cleanup();
    }
    rows.orders = [order(7, 'agreed')];
    render(<MemoryRouter><Orders userId="ravi" mine /></MemoryRouter>);
    expect(await screen.findByText(/Do not hand over the account until this order says Payment received/)).toBeTruthy();
    cleanup();
    render(<MemoryRouter><Orders userId="asha" mine /></MemoryRouter>);
    await screen.findByRole('link', { name: 'Pay ₹13,000' });
    expect(screen.queryByText(/Do not hand over/)).toBeNull();
    cleanup();
    rows.orders = [order(7, 'handover')];
    render(<MemoryRouter><Orders userId="asha" mine /></MemoryRouter>);
    expect((await screen.findByRole('link', { name: 'listing chat' })).getAttribute('href')).toBe('/chat/107'); // the one about this order
  });
});

describe('where buyers pay', () => {
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const save = () => act(async () => { press('Save payment details'); });
  const saved = () => rpc.mock.calls.filter(([name]) => name === 'set_pay_details').map(([, args]) => args);
  const open = async (role: Role) => {
    openAdmin(role);
    await screen.findByText(/^No orders yet/);
  };

  it('is typed in by super admins only', async () => {
    await open('admin');
    expect(screen.queryByText(/^Where buyers pay/)).toBeNull();
    cleanup();
    await open('super_admin');
    expect(await screen.findByText('Where buyers pay: nothing added yet')).toBeTruthy();
    type('UPI ID', 'test@bank');
    type('Account holder', 'Test Holder');
    type('Account number', '000011112222');
    type('IFSC', 'TEST0123456');
    await save();
    expect(saved()).toEqual([{ p_upi: 'test@bank', p_holder: 'Test Holder', p_account: '000011112222', p_ifsc: 'TEST0123456', p_branch: '', p_paypal_qr: null }]);
  });

  it('shows what is saved, and takes the PayPal code as a small picture that can be removed', async () => {
    rows.pay_details = { upi: 'test@bank', account: null, ifsc: null, holder: null, branch: null, paypal_qr: 'data:image/jpeg;base64,OLD', updated_at: '1' };
    await open('super_admin');
    expect(await screen.findByText('Where buyers pay: UPI, PayPal')).toBeTruthy();
    expect((screen.getByLabelText('UPI ID') as HTMLInputElement).value).toBe('test@bank');
    expect(screen.getByRole('img', { name: 'PayPal QR code' }).getAttribute('src')).toBe('data:image/jpeg;base64,OLD');
    press('Remove the picture');
    await save();
    toJpeg.mockResolvedValueOnce(new Blob([new Uint8Array(400_000)])); // too heavy for the database once written as text
    const file = new File(['x'], 'qr.png', { type: 'image/png' });
    await act(async () => { fireEvent.change(screen.getByLabelText('Add the picture'), { target: { files: [file] } }); });
    expect((await screen.findByRole('img', { name: 'PayPal QR code' })).getAttribute('src')).toMatch(/^data:.*base64,anBn$/);
    expect(toJpeg.mock.calls).toEqual([[file, 800], [file, 500]]);
    await save();
    expect(saved().map((args) => (args as { p_paypal_qr: string | null }).p_paypal_qr)).toEqual([null, expect.stringMatching(/base64,anBn$/)]);
  });
});
