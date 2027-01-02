export type OrderHistoryEntry = {
  id: string;
  status: string;
  event: string;
  actor: string | null;
  actorLabel: string;
  at: string;
  note?: string | null;
};

export type Order = {
  id: number; listing_id: number; conversation_id: number | null; buyer_id: string; seller_id: string; token: string; amount: number;
  status: 'agreed' | 'paid' | 'payment_received' | 'handover' | 'completed' | 'cancelled'; note: string | null; created_at: string; updated_at: string;
  payout: number; rzp_payment_id: string | null; payout_ref: string | null; paid_out_at: string | null;
  mediator_id?: string | null; mediator_name?: string | null;
  payment_reviewed_by?: string | null; payment_reviewed_at?: string | null;
  delivery_confirmed_by?: string | null; delivery_confirmed_at?: string | null;
  settlement_reviewed_by?: string | null; settlement_reviewed_at?: string | null;
  closed_by?: string | null; closed_at?: string | null;
  history?: OrderHistoryEntry[];
};
export const isOpen = (o: Order) => o.status !== 'completed' && o.status !== 'cancelled';
// what BOSS GRID keeps: the 30%, out of which the payment company's fee is paid
export const share = (o: Order) => o.amount - o.payout;
// what the seller receives when a price is agreed in chat; the database sets it the same way (bg.order_payout)
export const payoutOf = (amount: number) => Math.floor((amount * 10) / 13);
export const STEPS = [['agreed', 'Price agreed'], ['paid', 'Payment sent'], ['payment_received', 'Payment received'], ['handover', 'Account transferred'],
  ['completed', 'Completed'], ['paid_out', 'Payout done']] as const;
// the payout is recorded on a completed order (paid_out_at), not as a status of its own
export const stepOf = (o: Order) => (o.status === 'completed' && o.paid_out_at ? STEPS.length - 1 : STEPS.findIndex(([s]) => s === o.status));
export const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;
