import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  advanceDealStatus,
  approvePlaceholderSettingsDraft,
  approveSettlementReview,
  assignAvailableMediator,
  calcSampleSettlement,
  createInitialMockPaymentSettings,
  createSyntheticDeal,
  FAKE_PAYMENT_METHODS,
  findBlockedContact,
  selectFakePaymentMethod,
  shareApprovedPlaceholderInChat,
  STATUS_LABELS,
  submitPlaceholderSettingsDraft,
  SYNTHETIC_ADMINS,
  SYNTHETIC_SUPER_ADMINS,
  validatePlaceholderSettings,
} from '../../lib/mediatedDeal';
import MediatedDealPrototype from './MediatedDealPrototype';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('mediatedDeal roster, assignment, and role-gated state machine (synthetic only)', () => {
  it('defines 5 fictional admin mediators and 2 fictional super admins', () => {
    expect(SYNTHETIC_ADMINS).toHaveLength(5);
    expect(SYNTHETIC_SUPER_ADMINS).toHaveLength(2);
    expect(SYNTHETIC_ADMINS.every((m) => m.role === 'mediator' && m.available)).toBe(true);
    expect(SYNTHETIC_SUPER_ADMINS.every((s) => s.role === 'super_admin')).toBe(true);
  });

  it('assigns one available mediator deterministically when rng is injected and skips unavailable ones', () => {
    expect(assignAvailableMediator(SYNTHETIC_ADMINS, () => 0).id).toBe('M-01');
    expect(assignAvailableMediator(SYNTHETIC_ADMINS, () => 0.5).id).toBe('M-03');
    expect(assignAvailableMediator(SYNTHETIC_ADMINS, () => 0.99).id).toBe('M-05');

    const withUnavailable = SYNTHETIC_ADMINS.map((m, idx) => (idx === 0 ? { ...m, available: false } : m));
    expect(assignAvailableMediator(withUnavailable, () => 0).id).toBe('M-02');
    expect(() => assignAvailableMediator([], () => 0)).toThrow(/No available mediators/);
  });

  it('computes sample commission and seller settlement matching 10/13 convention', () => {
    const s = calcSampleSettlement(13000);
    expect(s.sellerSettlementInr).toBe(10000);
    expect(s.sampleCommissionInr).toBe(3000);
    expect(s.sellerSettlementInr + s.sampleCommissionInr).toBe(s.grossInr);
    expect(s.label).toMatch(/synthetic order only/i);
  });

  it('enforces separation of duties: super admin payment review, buyer delivery, separate super admin settlement review, then mediator close', () => {
    let deal = createSyntheticDeal({ grossInr: 13000, rng: () => 0.25 });
    expect(deal.participants.mediator.id).toBe('M-02');
    expect(deal.status).toBe('awaiting_payment');

    deal = selectFakePaymentMethod(deal, 'bank_transfer');
    expect(deal.selectedPaymentMethod).toBe('bank_transfer');

    // Only buyer moves awaiting_payment -> payment_review
    expect(() => advanceDealStatus(deal, 'payment_review', 'mediator', deal.participants.mediator.label)).toThrow(/Role "buyer"/);
    deal = advanceDealStatus(deal, 'payment_review', 'buyer', deal.participants.buyer.label);

    // Only super admin approves payment review
    expect(() => advanceDealStatus(deal, 'delivery_confirmation', 'mediator', deal.participants.mediator.label)).toThrow(/Role "super_admin"/);
    deal = advanceDealStatus(deal, 'delivery_confirmation', 'super_admin', SYNTHETIC_SUPER_ADMINS[0].label);

    // Only buyer confirms delivery
    expect(() => advanceDealStatus(deal, 'settlement_review', 'mediator', deal.participants.mediator.label)).toThrow(/Role "buyer"/);
    deal = advanceDealStatus(deal, 'settlement_review', 'buyer', deal.participants.buyer.label);

    // Mediator CANNOT close before separate super admin settlement review
    expect(() => advanceDealStatus(deal, 'completed', 'mediator', deal.participants.mediator.label)).toThrow(/before.*settlement review/i);

    // Non-super-admin CANNOT complete settlement review
    expect(() => approveSettlementReview(deal, 'mediator', deal.participants.mediator.label)).toThrow(/Only a super admin/);

    // Second super admin approves settlement review
    deal = approveSettlementReview(deal, 'super_admin', SYNTHETIC_SUPER_ADMINS[1].label);
    expect(deal.approvals.paymentReviewedBy).toBe(SYNTHETIC_SUPER_ADMINS[0].label);
    expect(deal.approvals.settlementReviewedBy).toBe(SYNTHETIC_SUPER_ADMINS[1].label);

    // Now assigned mediator marks synthetic deal closed
    expect(() => advanceDealStatus(deal, 'completed', 'buyer', deal.participants.buyer.label)).toThrow(/Role "mediator"/);
    deal = advanceDealStatus(deal, 'completed', 'mediator', deal.participants.mediator.label);
    expect(deal.status).toBe('completed');
    expect(deal.approvals.closedBy).toBe(deal.participants.mediator.label);
    expect(() => advanceDealStatus(deal, 'dispute_refund', 'mediator', deal.participants.mediator.label)).toThrow(/Invalid transition/);

    // Audit history records every milestone in order
    const events = deal.history.map((h) => h.event);
    expect(events.some((e) => e.includes('Purchase requested'))).toBe(true);
    expect(events.some((e) => e.includes('Mediator assigned randomly'))).toBe(true);
    expect(events.some((e) => e.includes('Payment review approved'))).toBe(true);
    expect(events.some((e) => e.includes('Delivery confirmed by buyer'))).toBe(true);
    expect(events.some((e) => e.includes('Settlement review approved'))).toBe(true);
    expect(events.some((e) => e.includes('marked closed by assigned mediator'))).toBe(true);
  });

  it('keeps all three fake payment methods strictly non-payable placeholders', () => {
    const serialized = JSON.stringify(FAKE_PAYMENT_METHODS);
    expect(serialized).not.toMatch(/upi:\/\/|paypal\.com|@ybl|@okaxis|@oksbi|@paytm/i);
    expect(Object.keys(FAKE_PAYMENT_METHODS)).toEqual(['upi', 'bank_transfer', 'paypal_intl']);
  });

  it('enforces synthetic-only validation, approval workflow, and mediator read-only sharing on mock payment settings', () => {
    let settings = createInitialMockPaymentSettings();
    expect(settings.approvedVersion).toBe(1);

    // Rejects real UPI handle, real IFSC, real URLs, and non-.invalid PayPal handle
    const badUpi = structuredClone(settings.approved);
    badUpi.upi.fakeId = 'realuser@okaxis';
    expect(validatePlaceholderSettings(badUpi)).toMatch(/Real UPI handles/i);

    const badIfsc = structuredClone(settings.approved);
    badIfsc.bank_transfer.ifsc = 'SBIN0001234';
    expect(validatePlaceholderSettings(badIfsc)).toMatch(/FAKE or DEMO/i);

    const badUrl = structuredClone(settings.approved);
    badUrl.paypal_intl.currencyNote = 'Visit https://paypal.com/pay';
    expect(validatePlaceholderSettings(badUrl)).toMatch(/Real URLs/i);

    const badPaypal = structuredClone(settings.approved);
    badPaypal.paypal_intl.fakeHandle = 'real@gmail.com';
    expect(validatePlaceholderSettings(badPaypal)).toMatch(/\.invalid/i);

    // Mediator cannot edit or approve placeholder settings
    const edited = structuredClone(settings.approved);
    edited.bank_transfer.accountNumber = '0000-DEMO-9999-FAKE';
    expect(submitPlaceholderSettingsDraft(settings, edited, 'mediator', 'Mediator').error).toMatch(/Only a fictional super admin/);

    // Super admin saves draft -> pending -> approves v2
    const saved = submitPlaceholderSettingsDraft(settings, edited, 'super_admin', SYNTHETIC_SUPER_ADMINS[0].label);
    expect(saved.error).toBeNull();
    settings = saved.state;
    expect(settings.approvedVersion).toBe(1);
    expect(settings.pending).not.toBeNull();

    expect(approvePlaceholderSettingsDraft(settings, 'mediator', 'Mediator').error).toMatch(/Only a fictional super admin/);
    const approved = approvePlaceholderSettingsDraft(settings, 'super_admin', SYNTHETIC_SUPER_ADMINS[1].label);
    expect(approved.error).toBeNull();
    settings = approved.state;
    expect(settings.approvedVersion).toBe(2);
    expect(settings.pending).toBeNull();
    expect(settings.approved.bank_transfer.accountNumber).toBe('0000-DEMO-9999-FAKE');
    expect(settings.audit.map((a) => a.action)).toEqual(['approved', 'edited', 'approved']);

    // Only assigned mediator can share approved placeholder into synthetic deal chat
    const deal = createSyntheticDeal({ rng: () => 0 });
    expect(shareApprovedPlaceholderInChat(deal, settings, 'bank_transfer', 'buyer').error).toMatch(/Only the assigned fictional mediator/);
    const shared = shareApprovedPlaceholderInChat(deal, settings, 'bank_transfer', 'mediator');
    expect(shared.error).toBeNull();
    expect(shared.deal.messages.at(-1)?.body).toContain('0000-DEMO-9999-FAKE');
    expect(shared.deal.messages.at(-1)?.body).toContain('NOT PAYABLE');
    expect(shared.deal.history.at(-1)?.event).toContain('v2');
  });

  it('blocks direct phone, email, external links, and payment handles', () => {
    expect(findBlockedContact('Reach me at user@example.test')).toMatch(/email/i);
    expect(findBlockedContact('Call +91 90000 12345')).toMatch(/Phone/i);
    expect(findBlockedContact('Pay via upi://pay?pa=x@y')).toMatch(/payment/i);
    expect(findBlockedContact('Message me on WhatsApp')).toMatch(/External/i);
    expect(findBlockedContact('Please confirm the Town Hall screenshot.')).toBeNull();
  });
});

describe('MediatedDealPrototype UI', () => {
  it('renders 5 mediators, 2 super admins, 3 fake payment methods, enforces review gates, and logs audit history with zero network calls', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const { container } = render(
      <MediatedDealPrototype initialListing="TH16 Test Base" initialToken="BGDEMO42" initialGrossInr={13000} rng={() => 0.41} />,
    );
    expect(screen.getByRole('note').textContent).toMatch(/Compliance and publisher approval are required/i);

    const roster = screen.getByRole('region', { name: 'Fictional staff roster' });
    for (const m of SYNTHETIC_ADMINS) expect(within(roster).getByText(new RegExp(m.id))).toBeTruthy();
    for (const s of SYNTHETIC_SUPER_ADMINS) expect(within(roster).getByText(new RegExp(s.id))).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Request purchase \(synthetic\)/i }));

    // Deterministic mediator M-03 assigned and shown
    expect(within(roster).getByText(/M-03.*Assigned/)).toBeTruthy();
    const parties = screen.getByRole('region', { name: 'Mediated deal participants' });
    expect(within(parties).getByText(/Buyer/)).toBeTruthy();
    expect(within(parties).getByText(/Seller/)).toBeTruthy();
    expect(within(parties).getByText(/M-03/)).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/mediated by an assigned fictional Boss Grid staff mediator/i);

    // Zero direct unmediated contact links or real payment strings
    expect(container.querySelector('a[href^="mailto:"], a[href^="tel:"], a[href*="wa.me"], a[href^="upi:"], a[href*="paypal.com"]')).toBeNull();
    expect(container.textContent).not.toMatch(/whatsapp|@ybl|@okaxis|@oksbi/i);

    // Test all 3 fake NOT PAYABLE payment methods
    const methods = screen.getByRole('region', { name: 'Simulated payment methods' });
    expect(within(methods).getByRole('img', { name: /Fake non-payable QR placeholder/i })).toBeTruthy();
    fireEvent.click(within(methods).getByRole('button', { name: /Bank Transfer \(Fake Placeholder\)/ }));
    expect(within(methods).getByText('FAKE0000000')).toBeTruthy();
    fireEvent.click(within(methods).getByRole('button', { name: /International PayPal \(Fake Placeholder\)/ }));
    expect(within(methods).getByText('fake-not-payable@example.invalid')).toBeTruthy();

    // Sample commission and seller settlement shown
    expect(screen.getByText('₹13,000')).toBeTruthy();
    expect(screen.getByText('₹3,000')).toBeTruthy();
    expect(screen.getByText('₹10,000')).toBeTruthy();

    // Walk full role-separated flow
    fireEvent.click(screen.getByRole('button', { name: /Buyer: Mark simulated payment sent/ }));
    expect(screen.getByText(STATUS_LABELS.payment_review, { selector: '[aria-current="step"]' })).toBeTruthy();

    // Super Admin #1 approves payment review
    fireEvent.click(screen.getByRole('button', { name: /Super Admin: Approve payment review/ }));
    expect(screen.getByText(STATUS_LABELS.delivery_confirmation, { selector: '[aria-current="step"]' })).toBeTruthy();

    // Buyer confirms delivery
    fireEvent.click(screen.getByRole('button', { name: /Buyer: Confirm delivery/ }));
    expect(screen.getByText(STATUS_LABELS.settlement_review, { selector: '[aria-current="step"]' })).toBeTruthy();

    // Mediator close button MUST be disabled until super admin settlement review
    const closeBtn = screen.getByRole('button', { name: /Mediator: Mark synthetic deal closed/ }) as HTMLButtonElement;
    expect(closeBtn.disabled).toBe(true);

    // Super Admin #2 approves settlement review
    fireEvent.change(screen.getByLabelText(/Acting super admin/), { target: { value: 'SA-02' } });
    fireEvent.click(screen.getByRole('button', { name: /Super Admin: Approve settlement review/ }));
    expect(closeBtn.disabled).toBe(false);

    // Assigned mediator closes synthetic deal
    fireEvent.click(closeBtn);
    expect(screen.getByText(STATUS_LABELS.completed, { selector: '[aria-current="step"]' })).toBeTruthy();

    // Audit trail contains every key event
    const audit = screen.getByRole('region', { name: 'Audit and status history' });
    expect(within(audit).getByText(/Mediator assigned randomly: Mediator Charlie/)).toBeTruthy();
    expect(within(audit).getByText(/Selected fake method: International PayPal/)).toBeTruthy();
    expect(within(audit).getByText(/Payment review approved by super admin/)).toBeTruthy();
    expect(within(audit).getByText(/Delivery confirmed by buyer/)).toBeTruthy();
    expect(within(audit).getByText(/Settlement review approved/)).toBeTruthy();
    expect(within(audit).getByText(/marked closed by assigned mediator/)).toBeTruthy();

    // Direct contact rejected in mediated thread
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'email me at test@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send simulated message' }));
    expect(screen.getByRole('alert').textContent).toMatch(/email addresses are blocked/i);

    // Zero live API / DB / payment calls made
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('supports super admin mock payment settings edit/approval, blocks file uploads & edits for mediators, and lets mediator share approved placeholder with zero network calls', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const { container } = render(<MediatedDealPrototype rng={() => 0} />);
    const panel = screen.getByRole('region', { name: 'Payment settings mock panel' });

    // No file/QR upload input exists anywhere
    expect(container.querySelector('input[type="file"]')).toBeNull();

    // Super admin rejects unsafe input
    fireEvent.change(within(panel).getByLabelText(/IFSC placeholder/), { target: { value: 'HDFC0001234' } });
    fireEvent.click(within(panel).getByRole('button', { name: /Save placeholder draft/ }));
    expect(within(panel).getByRole('alert').textContent).toMatch(/FAKE or DEMO/i);

    // Super admin submits safe fake placeholder and approves v2
    fireEvent.change(within(panel).getByLabelText(/IFSC placeholder/), { target: { value: 'FAKE0009999' } });
    fireEvent.click(within(panel).getByRole('button', { name: /Save placeholder draft/ }));
    expect(within(panel).getByText(/Pending draft awaiting approval/)).toBeTruthy();
    fireEvent.change(within(panel).getByLabelText(/Acting super admin/), { target: { value: 'SA-02' } });
    fireEvent.click(within(panel).getByRole('button', { name: /Approve placeholder settings/ }));
    expect(within(panel).getByText('Approved v2')).toBeTruthy();
    expect(within(panel).getByText(/v2 · approved/)).toBeTruthy();

    // Switch panel to mediator: read-only, zero edit inputs
    fireEvent.click(within(panel).getByRole('button', { name: /Assigned Mediator \(read-only\)/ }));
    expect(within(panel).queryByLabelText(/IFSC placeholder/)).toBeNull();
    expect(within(panel).queryByRole('button', { name: /Approve placeholder settings/ })).toBeNull();

    // Open synthetic deal and share approved v2 Bank Transfer placeholder into chat
    fireEvent.click(screen.getByRole('button', { name: /Request purchase \(synthetic\)/i }));
    fireEvent.change(screen.getByLabelText('Approved placeholder to share'), { target: { value: 'bank_transfer' } });
    fireEvent.click(screen.getByRole('button', { name: /Mediator: Share approved placeholder in chat/ }));
    const chat = screen.getByRole('region', { name: 'Mediated conversation' });
    expect(within(chat).getByText(/FAKE0009999/)).toBeTruthy();
    expect(within(chat).getByText(/Approved Demo v2/)).toBeTruthy();

    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
