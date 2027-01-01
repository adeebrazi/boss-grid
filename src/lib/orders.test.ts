import { describe, expect, it } from 'vitest';
import { payoutOf, share, STEPS, stepOf } from './orders';
import type { Order } from './orders';

const order = (o: Partial<Order>) => ({ amount: 13000, payout: 10000, status: 'agreed', paid_out_at: null, ...o }) as Order;

describe('orders', () => {
  it("keeps BOSS GRID's 30% as the amount less the seller's payout", () => {
    expect(share(order({}))).toBe(3000);
  });
  it('pays the seller an agreed price divided by 1.3, rounded down, as the database does', () => {
    expect([13000, 12000, 11700, 1].map((n) => payoutOf(n))).toEqual([10000, 9230, 9000, 0]);
  });
  it('shows the payout as the last step once it is recorded', () => {
    expect(STEPS.map(([, name]) => name)).toEqual(['Price agreed', 'Payment sent', 'Payment received', 'Account transferred', 'Completed', 'Payout done']);
    expect(stepOf(order({ status: 'paid' }))).toBe(1);
    expect(stepOf(order({ status: 'completed' }))).toBe(4);
    expect(stepOf(order({ status: 'completed', paid_out_at: '2026-12-18' }))).toBe(5);
  });
});
