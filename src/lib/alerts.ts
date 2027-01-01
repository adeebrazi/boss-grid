// "Tell me when it's listed": a Town Hall, a budget, and an email when an account that fits is listed (supabase/048-alerts.sql).
import { PRICE_STOPS, priceStop, townHalls } from './filters';
import { rupees } from './orders';
import { report, supabase } from './supabase';

export type Choice = { hall: number; price: number | null }; // this Town Hall or higher; null: any price
export type Alert = { id: number; min_hall: number; max_price: number | null };

export const choiceText = ({ hall, price }: Choice) => `${hall > 1 ? `Town Hall ${hall} or higher` : 'Any Town Hall'}, ${price ? `up to ${rupees(price)}` : 'any price'}`;
// An account with no price yet only fits when any price will do; the database uses the same rule.
export const fits = (a: Alert, p: { townHall: number; price: number | null }) =>
  p.townHall >= a.min_hall && (a.max_price == null || (p.price != null && p.price <= a.max_price));

// The choice that fits what someone is filtering by (?th=15,16&max=5000). Empty when they filter by neither.
export function fromFilters(params: URLSearchParams): { hall?: number; price?: number | null } {
  const halls = townHalls(params);
  const max = Number(params.get('max'));
  return halls.length || max ? { hall: halls.length ? Math.min(...halls) : 1, price: max ? PRICE_STOPS[priceStop(max)] : null } : {};
}

// A visitor's choice waits on this device, for a day, until they have signed in.
export const KEPT = 'bg-alert';
export const keepChoice = (c: Choice) => localStorage.setItem(KEPT, JSON.stringify({ ...c, at: Date.now() }));
export function keptChoice(): Choice | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as (Choice & { at: number }) | null;
    return c && Date.now() - c.at < 864e5 ? { hall: c.hall, price: c.price } : null;
  } catch {
    return null;
  }
}

export async function saveAlert(c: Choice) {
  return !!supabase && report(await supabase.rpc('add_alert', { p_hall: c.hall, p_price: c.price }), 'Alert saved. We email you when one is listed.');
}
