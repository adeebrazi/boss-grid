import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkPayment, payWays, payWith } from './pay';

vi.mock('./supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'tok' } } }) } } }));

let calls: { url: string; body: unknown; auth: string | undefined }[] = [];
let opened: object[] = [];
let answer: object = {}, status = 200, outcome: Awaited<ReturnType<ReturnType<NonNullable<Window['Cashfree']>>['checkout']>>;
const assign = vi.fn();

beforeEach(() => {
  calls = []; opened = []; answer = {}; status = 200; outcome = { redirect: true }; assign.mockReset();
  window.Cashfree = (options) => ({ checkout: async (what, inPage) => { opened.push({ ...options, ...what, inPage }); return outcome; } });
  vi.stubGlobal('location', { assign });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>).Authorization });
    return Response.json(answer, { status });
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('payWith', () => {
  it("opens Cashfree's own page with the payment and the mode the server names", async () => {
    answer = { session: 's1', mode: 'sandbox', ref: 'BG-7-a' };
    await payWith('cashfree', [7, 8]);
    expect(calls).toEqual([{ url: '/api/pay/start', body: { via: 'cashfree', orders: [7, 8] }, auth: 'Bearer tok' }]);
    expect(opened).toEqual([{ mode: 'sandbox', paymentSessionId: 's1', redirectTarget: '_self', inPage: false }]); // the whole page leaves, on phones too
    expect(assign).not.toHaveBeenCalled();
  });
  it('goes on to the orders when Cashfree finished without leaving the page', async () => {
    answer = { session: 's1', mode: 'sandbox', ref: 'BG-7-a' }; outcome = { paymentDetails: { paymentMessage: 'Payment finished. Check status.' } };
    await payWith('cashfree', [7]);
    expect(assign).toHaveBeenCalledWith('/orders?ref=BG-7-a');
  });
  it('goes to PayPal by the link the server gives', async () => {
    answer = { url: 'https://www.sandbox.paypal.com/checkoutnow?token=PP1' };
    await payWith('paypal', [7]);
    expect(assign).toHaveBeenCalledWith('https://www.sandbox.paypal.com/checkoutnow?token=PP1');
    expect(opened).toHaveLength(0);
  });
  it("shows the server's reason when the order cannot be paid, and Cashfree's when its page cannot open", async () => {
    answer = { error: 'This order cannot be paid. It may be paid already.' }; status = 403;
    await expect(payWith('cashfree', [7])).rejects.toThrow('paid already');
    expect(opened).toHaveLength(0);
    answer = { session: 's1', mode: 'sandbox' }; status = 200; outcome = { error: { message: 'payment_session_id is not present or is invalid' } };
    await expect(payWith('cashfree', [7])).rejects.toThrow('payment_session_id');
  });
});

describe('asking the server', () => {
  it('which ways to pay are open, and what became of a payment', async () => {
    answer = { cashfree: true, paypal: '140.02' };
    expect(await payWays(13000)).toEqual({ cashfree: true, paypal: '140.02' });
    answer = { state: 'paid' };
    expect(await checkPayment('BG-7-a')).toBe('paid');
    expect(calls.map((c) => [c.url, c.body])).toEqual([['/api/pay/ways', { rupees: 13000 }], ['/api/pay/verify', { ref: 'BG-7-a' }]]);
  });
});
