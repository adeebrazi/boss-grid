import { firebaseGetIdToken } from './firebase';

type Outcome = { redirect?: boolean; error?: { message?: string }; paymentDetails?: { paymentMessage?: string } };
type Checkout = { checkout(what: { paymentSessionId?: string; redirectTarget: '_self' }, inPage: boolean): Promise<Outcome | undefined> };
declare global {
  interface Window { Cashfree?: (options: { mode?: string }) => Checkout }
}

let loading: Promise<void> | null = null;
function loadCashfree() {
  if (window.Cashfree) return Promise.resolve();
  return (loading ??= new Promise<void>((done, fail) => {
    const script = document.createElement('script');
    script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js';
    script.onload = () => done();
    script.onerror = () => { loading = null; fail(new Error('Cashfree could not load. Check your connection and try again.')); };
    document.head.append(script);
  }));
}

async function post<T>(path: string, body: object): Promise<T> {
  const token = await firebaseGetIdToken();
  const response = await fetch(`/api/pay/${path}`, {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  });
  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.');
  return data;
}

export type Ways = { cashfree: boolean; paypal: string | null }; // the companies open to this buyer; for PayPal, the price in US dollars
export const payWays = (rupees: number) => post<Ways>('ways', { rupees });

// Leaves for the company's own page. The buyer comes back to /orders, which asks checkPayment what happened.
export async function payWith(via: 'cashfree' | 'paypal', orders: number[]) {
  const start = await post<{ url?: string; session?: string; mode?: string; ref?: string }>('start', { via, orders });
  if (start.url) return location.assign(start.url);
  await loadCashfree();
  // false: phones leave with the whole page too. In the frame they get otherwise, our own rules (public/_headers) would block a bank's page.
  const result = await window.Cashfree!({ mode: start.mode }).checkout({ paymentSessionId: start.session, redirectTarget: '_self' }, false);
  if (result?.error) throw new Error(result.error.message ?? 'Cashfree could not open. Please try again.');
  if (result?.paymentDetails) location.assign(`/orders?ref=${start.ref}`); // finished without leaving
}

export const checkPayment = async (ref: string) => (await post<{ state: 'paid' | 'waiting' | 'unpaid' }>('verify', { ref })).state;
