// Local-only prototype domain logic for a mediated Boss Grid deal.
// Synthetic fixtures ONLY — zero network calls, zero DB writes, zero real payment/QR/bank/contact data.

export type DealStatus =
  | 'awaiting_payment'
  | 'payment_review'
  | 'delivery_confirmation'
  | 'settlement_review'
  | 'completed'
  | 'dispute_refund';

export type DealActorRole = 'buyer' | 'seller' | 'mediator' | 'super_admin';

export type FakePaymentMethod = 'upi' | 'bank_transfer' | 'paypal_intl';

export type SyntheticStaff = {
  id: string;
  label: string;
  role: 'mediator' | 'super_admin';
  available: boolean;
};

export const SYNTHETIC_ADMINS: readonly SyntheticStaff[] = Object.freeze([
  { id: 'M-01', label: 'Mediator Alpha (Fictional #M-01)', role: 'mediator', available: true },
  { id: 'M-02', label: 'Mediator Bravo (Fictional #M-02)', role: 'mediator', available: true },
  { id: 'M-03', label: 'Mediator Charlie (Fictional #M-03)', role: 'mediator', available: true },
  { id: 'M-04', label: 'Mediator Delta (Fictional #M-04)', role: 'mediator', available: true },
  { id: 'M-05', label: 'Mediator Echo (Fictional #M-05)', role: 'mediator', available: true },
]);

export const SYNTHETIC_SUPER_ADMINS: readonly SyntheticStaff[] = Object.freeze([
  { id: 'SA-01', label: 'Super Admin One (Fictional #SA-01)', role: 'super_admin', available: true },
  { id: 'SA-02', label: 'Super Admin Two (Fictional #SA-02)', role: 'super_admin', available: true },
]);

export type FakePaymentInstruction = {
  id: FakePaymentMethod;
  title: string;
  badge: 'NOT PAYABLE';
  fields: readonly { label: string; value: string }[];
  warning: string;
};

export type PlaceholderSettingsDraft = {
  upi: { fakeId: string; payeeLabel: string; qrCaption: string };
  bank_transfer: { holder: string; accountNumber: string; ifsc: string };
  paypal_intl: { fakeHandle: string; currencyNote: string };
};

export type SettingsAuditEntry = {
  id: string;
  version: number;
  action: 'edited' | 'approved';
  actorLabel: string;
  at: string;
  summary: string;
};

export type MockPaymentSettingsState = {
  approvedVersion: number;
  approved: PlaceholderSettingsDraft;
  pending: PlaceholderSettingsDraft | null;
  lastEditedBy: string | null;
  lastApprovedBy: string | null;
  audit: SettingsAuditEntry[];
};

export const INITIAL_PLACEHOLDER_SETTINGS: PlaceholderSettingsDraft = Object.freeze({
  upi: {
    fakeId: 'not-payable-demo.invalid',
    payeeLabel: 'SIMULATION ONLY — DO NOT PAY',
    qrCaption: 'FAKE · NOT PAYABLE',
  },
  bank_transfer: {
    holder: 'SIMULATION ONLY — DO NOT TRANSFER',
    accountNumber: '0000-0000-FAKE-0000',
    ifsc: 'FAKE0000000',
  },
  paypal_intl: {
    fakeHandle: 'fake-not-payable@example.invalid',
    currencyNote: 'Synthetic USD display only (no live checkout)',
  },
});

export function createInitialMockPaymentSettings(
  nowIso = '2027-01-02T00:00:00.000Z',
): MockPaymentSettingsState {
  return {
    approvedVersion: 1,
    approved: structuredClone(INITIAL_PLACEHOLDER_SETTINGS),
    pending: null,
    lastEditedBy: SYNTHETIC_SUPER_ADMINS[0].label,
    lastApprovedBy: SYNTHETIC_SUPER_ADMINS[0].label,
    audit: [
      {
        id: 'set-aud-1',
        version: 1,
        action: 'approved',
        actorLabel: SYNTHETIC_SUPER_ADMINS[0].label,
        at: nowIso,
        summary: 'Initial synthetic non-payable placeholder settings loaded (demo only).',
      },
    ],
  };
}

// Strict safeguard: rejects real financial identifiers, real emails, URLs, or scannable payment links.
export function validatePlaceholderSettings(draft: PlaceholderSettingsDraft): string | null {
  const allValues = [
    draft.upi.fakeId,
    draft.upi.payeeLabel,
    draft.upi.qrCaption,
    draft.bank_transfer.holder,
    draft.bank_transfer.accountNumber,
    draft.bank_transfer.ifsc,
    draft.paypal_intl.fakeHandle,
    draft.paypal_intl.currencyNote,
  ];
  const joined = allValues.join(' ');
  if (allValues.some((v) => !String(v ?? '').trim())) {
    return 'All synthetic placeholder fields are required.';
  }
  if (/(?:https?:\/\/|upi:\/\/|paypal\.com|wa\.me|mailto:|tel:)/i.test(joined)) {
    return 'Real URLs and payment links are forbidden in demo placeholders.';
  }
  if (/@(?:ybl|okaxis|oksbi|okicici|okhdfcbank|paytm|upi|ibl|axl|apl)\b/i.test(joined)) {
    return 'Real UPI handles are forbidden in demo placeholders.';
  }
  if (!/\.invalid$/i.test(draft.upi.fakeId.trim())) {
    return 'Fake UPI ID must end with .invalid so it can never be payable.';
  }
  if (!/(?:FAKE|DEMO|0000)/i.test(draft.bank_transfer.accountNumber) || /^[1-9]\d{8,}$/.test(draft.bank_transfer.accountNumber.replace(/[\s-]/g, ''))) {
    return 'Account number must remain an obvious FAKE/DEMO placeholder.';
  }
  if (!/(?:FAKE|DEMO)/i.test(draft.bank_transfer.ifsc)) {
    return 'IFSC placeholder must include FAKE or DEMO so it cannot match a real bank.';
  }
  if (!/^[^@\s]+@[^@\s]+\.invalid$/i.test(draft.paypal_intl.fakeHandle.trim())) {
    return 'Fake PayPal handle must use a .invalid domain.';
  }
  return null;
}

export function buildPaymentInstructionFromSettings(
  method: FakePaymentMethod,
  settings: PlaceholderSettingsDraft,
): FakePaymentInstruction {
  if (method === 'upi') {
    return {
      id: 'upi',
      title: 'UPI (Fake Placeholder)',
      badge: 'NOT PAYABLE',
      fields: [
        { label: 'Fake UPI ID', value: settings.upi.fakeId },
        { label: 'Payee label', value: settings.upi.payeeLabel },
      ],
      warning: 'Fake UPI placeholder only. No real QR code or VPA exists.',
    };
  }
  if (method === 'bank_transfer') {
    return {
      id: 'bank_transfer',
      title: 'Bank Transfer (Fake Placeholder)',
      badge: 'NOT PAYABLE',
      fields: [
        { label: 'Account holder', value: settings.bank_transfer.holder },
        { label: 'Account number', value: settings.bank_transfer.accountNumber },
        { label: 'IFSC placeholder', value: settings.bank_transfer.ifsc },
      ],
      warning: 'Fake bank placeholder only. Do not initiate any bank transfer.',
    };
  }
  return {
    id: 'paypal_intl',
    title: 'International PayPal (Fake Placeholder)',
    badge: 'NOT PAYABLE',
    fields: [
      { label: 'Fake handle', value: settings.paypal_intl.fakeHandle },
      { label: 'Currency note', value: settings.paypal_intl.currencyNote },
    ],
    warning: 'Fake international PayPal placeholder only. No PayPal link or account is connected.',
  };
}

export function submitPlaceholderSettingsDraft(
  state: MockPaymentSettingsState,
  draft: PlaceholderSettingsDraft,
  actorRole: DealActorRole,
  actorLabel: string,
  nowIso = new Date().toISOString(),
): { state: MockPaymentSettingsState; error: string | null } {
  if (actorRole !== 'super_admin') {
    return { state, error: 'Only a fictional super admin can edit placeholder payment settings.' };
  }
  const problem = validatePlaceholderSettings(draft);
  if (problem) return { state, error: problem };
  const nextDraft = structuredClone(draft);
  return {
    error: null,
    state: {
      ...state,
      pending: nextDraft,
      lastEditedBy: actorLabel,
      audit: [
        ...state.audit,
        {
          id: `set-aud-${state.audit.length + 1}`,
          version: state.approvedVersion + 1,
          action: 'edited',
          actorLabel,
          at: nowIso,
          summary: 'Draft placeholder settings saved for super admin review (not active until approved).',
        },
      ],
    },
  };
}

export function approvePlaceholderSettingsDraft(
  state: MockPaymentSettingsState,
  actorRole: DealActorRole,
  actorLabel: string,
  nowIso = new Date().toISOString(),
): { state: MockPaymentSettingsState; error: string | null } {
  if (actorRole !== 'super_admin') {
    return { state, error: 'Only a fictional super admin can approve placeholder payment settings.' };
  }
  if (!state.pending) {
    return { state, error: 'No pending placeholder draft to approve.' };
  }
  const problem = validatePlaceholderSettings(state.pending);
  if (problem) return { state, error: problem };
  const nextVersion = state.approvedVersion + 1;
  return {
    error: null,
    state: {
      approvedVersion: nextVersion,
      approved: structuredClone(state.pending),
      pending: null,
      lastEditedBy: state.lastEditedBy,
      lastApprovedBy: actorLabel,
      audit: [
        ...state.audit,
        {
          id: `set-aud-${state.audit.length + 1}`,
          version: nextVersion,
          action: 'approved',
          actorLabel,
          at: nowIso,
          summary: `Approved synthetic placeholder settings v${nextVersion} (non-payable demo only).`,
        },
      ],
    },
  };
}

export function shareApprovedPlaceholderInChat(
  deal: MediatedDeal,
  settingsState: MockPaymentSettingsState,
  method: FakePaymentMethod,
  actorRole: DealActorRole,
  nowIso = new Date().toISOString(),
): { deal: MediatedDeal; error: string | null } {
  if (actorRole !== 'mediator') {
    return { deal, error: 'Only the assigned fictional mediator can share an approved placeholder in the deal chat.' };
  }
  const info = buildPaymentInstructionFromSettings(method, settingsState.approved);
  const details = info.fields.map((f) => `${f.label}: ${f.value}`).join(' | ');
  const body = `[${info.badge} · Approved Demo v${settingsState.approvedVersion}] ${info.title} — ${details}. ${info.warning}`;
  return {
    error: null,
    deal: {
      ...deal,
      selectedPaymentMethod: method,
      messages: [
        ...deal.messages,
        {
          id: `msg-${deal.messages.length + 1}`,
          senderRole: 'mediator',
          senderLabel: deal.participants.mediator.label,
          body,
          createdAt: nowIso,
        },
      ],
      history: [
        ...deal.history,
        {
          id: `aud-${deal.history.length + 1}`,
          status: deal.status,
          event: `Shared approved fake placeholder (${info.title}, v${settingsState.approvedVersion})`,
          actorRole: 'mediator',
          actorLabel: deal.participants.mediator.label,
          at: nowIso,
        },
      ],
    },
  };
}

// Strictly fake, non-payable placeholders — no valid UPI VPAs, bank numbers, IFSCs, PayPal links, or QR payloads.
export const FAKE_PAYMENT_METHODS: Record<FakePaymentMethod, FakePaymentInstruction> = Object.freeze({
  upi: {
    id: 'upi',
    title: 'UPI (Fake Placeholder)',
    badge: 'NOT PAYABLE',
    fields: [
      { label: 'Fake UPI ID', value: 'not-payable-demo.invalid' },
      { label: 'Payee label', value: 'SIMULATION ONLY — DO NOT PAY' },
    ],
    warning: 'Fake UPI placeholder only. No real QR code or VPA exists.',
  },
  bank_transfer: {
    id: 'bank_transfer',
    title: 'Bank Transfer (Fake Placeholder)',
    badge: 'NOT PAYABLE',
    fields: [
      { label: 'Account holder', value: 'SIMULATION ONLY — DO NOT TRANSFER' },
      { label: 'Account number', value: '0000-0000-FAKE-0000' },
      { label: 'IFSC placeholder', value: 'FAKE0000000' },
    ],
    warning: 'Fake bank placeholder only. Do not initiate any bank transfer.',
  },
  paypal_intl: {
    id: 'paypal_intl',
    title: 'International PayPal (Fake Placeholder)',
    badge: 'NOT PAYABLE',
    fields: [
      { label: 'Fake handle', value: 'fake-not-payable@example.invalid' },
      { label: 'Currency note', value: 'Synthetic USD display only (no live checkout)' },
    ],
    warning: 'Fake international PayPal placeholder only. No PayPal link or account is connected.',
  },
});

export type DealMessage = {
  id: string;
  senderRole: DealActorRole | 'system';
  senderLabel: string;
  body: string;
  createdAt: string;
};

export type DealAuditEntry = {
  id: string;
  status: DealStatus;
  event: string;
  actorRole: DealActorRole | 'system';
  actorLabel: string;
  at: string;
  note?: string;
};

export type SampleSettlement = {
  grossInr: number;
  sellerSettlementInr: number;
  sampleCommissionInr: number;
  label: string;
};

export type DealApprovals = {
  paymentReviewedBy: string | null;
  deliveryConfirmedBy: string | null;
  settlementReviewedBy: string | null;
  closedBy: string | null;
};

export type MediatedDeal = {
  id: string;
  token: string;
  listingLabel: string;
  status: DealStatus;
  selectedPaymentMethod: FakePaymentMethod;
  participants: {
    buyer: { label: string };
    seller: { label: string };
    mediator: SyntheticStaff;
    superAdmins: readonly SyntheticStaff[];
  };
  approvals: DealApprovals;
  settlement: SampleSettlement;
  messages: DealMessage[];
  history: DealAuditEntry[];
  isSyntheticPrototype: true;
};

export const STATUS_LABELS: Record<DealStatus, string> = {
  awaiting_payment: 'Awaiting payment',
  payment_review: 'Payment review',
  delivery_confirmation: 'Delivery confirmation',
  settlement_review: 'Settlement review',
  completed: 'Completed',
  dispute_refund: 'Dispute / refund',
};

export const MAIN_STATUS_FLOW: readonly DealStatus[] = [
  'awaiting_payment',
  'payment_review',
  'delivery_confirmation',
  'settlement_review',
  'completed',
];

export const ALLOWED_TRANSITIONS: Record<DealStatus, readonly DealStatus[]> = {
  awaiting_payment: ['payment_review', 'dispute_refund'],
  payment_review: ['delivery_confirmation', 'dispute_refund'],
  delivery_confirmation: ['settlement_review', 'dispute_refund'],
  settlement_review: ['completed', 'dispute_refund'],
  completed: [],
  dispute_refund: [],
};

// Required actor role for each forward transition (separation of duties).
export const REQUIRED_ACTOR_ROLE: Partial<Record<DealStatus, DealActorRole>> = {
  payment_review: 'buyer',
  delivery_confirmation: 'super_admin',
  settlement_review: 'buyer',
  completed: 'mediator',
};

// Matches the existing Boss Grid synthetic payout formula (10/13 seller settlement, 3/13 sample commission).
export function calcSampleSettlement(grossInr: number): SampleSettlement {
  const gross = Math.max(0, Math.round(Number(grossInr) || 0));
  const sellerSettlementInr = Math.floor((gross * 10) / 13);
  const sampleCommissionInr = gross - sellerSettlementInr;
  return {
    grossInr: gross,
    sellerSettlementInr,
    sampleCommissionInr,
    label: 'Sample calculation — synthetic order only',
  };
}

export const MEDIATION_NOTICE =
  'This deal is mediated by an assigned fictional Boss Grid staff mediator. Buyer, seller, and mediator all see this thread. Do not share phone numbers, emails, payment handles, or game passwords directly.';

export const COMPLIANCE_NOTICE =
  'Local prototype only — no real payments, bank/UPI details, or live orders. Compliance and publisher approval are required before activating real transactions.';

// Deterministic-friendly random mediator selector (injectable `rng` for repeatable tests).
export function assignAvailableMediator(
  mediators: readonly SyntheticStaff[] = SYNTHETIC_ADMINS,
  rng: () => number = Math.random,
): SyntheticStaff {
  const pool = mediators.filter((m) => m.role === 'mediator' && m.available);
  if (pool.length === 0) {
    throw new Error('No available mediators.');
  }
  const raw = Number(rng());
  const clamped = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0;
  return pool[Math.floor(clamped * pool.length)];
}

// Blocks direct unmediated contact details or external payment handles inside the prototype composer.
export function findBlockedContact(text: string): string | null {
  const s = String(text ?? '');
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(s)) return 'Direct email addresses are blocked in mediated deals.';
  if (/\b(?:https?:\/\/|wa\.me\/|whatsapp|telegram|discord\.gg)\b/i.test(s)) return 'External contact links are blocked in mediated deals.';
  if (/\b(?:upi:\/\/|@[a-z]{2,}bank|paytm|gpay|phonepe|ifsc)\b/i.test(s)) return 'Direct payment handles are blocked in mediated deals.';
  if (/(?:\+?\d[\s-]?){8,}/.test(s)) return 'Phone or account numbers are blocked in mediated deals.';
  return null;
}

export function createSyntheticDeal(
  input: {
    id?: string;
    token?: string;
    listingLabel?: string;
    grossInr?: number;
    buyerLabel?: string;
    sellerLabel?: string;
    selectedPaymentMethod?: FakePaymentMethod;
    mediators?: readonly SyntheticStaff[];
    superAdmins?: readonly SyntheticStaff[];
    rng?: () => number;
  } = {},
  nowIso = '2027-01-02T00:00:00.000Z',
): MediatedDeal {
  const buyerLabel = input.buyerLabel ?? 'Buyer (Synthetic #B-101)';
  const sellerLabel = input.sellerLabel ?? 'Seller (Code S-DEMO01)';
  const mediator = assignAvailableMediator(input.mediators ?? SYNTHETIC_ADMINS, input.rng ?? Math.random);
  const superAdmins = input.superAdmins ?? SYNTHETIC_SUPER_ADMINS;
  const settlement = calcSampleSettlement(input.grossInr ?? 13000);
  const token = input.token ?? 'BGDEMO0001';
  const selectedPaymentMethod = input.selectedPaymentMethod ?? 'upi';
  return {
    id: input.id ?? 'SIM-1001',
    token,
    listingLabel: input.listingLabel ?? 'TH16 Synthetic Listing',
    status: 'awaiting_payment',
    selectedPaymentMethod,
    participants: {
      buyer: { label: buyerLabel },
      seller: { label: sellerLabel },
      mediator,
      superAdmins,
    },
    approvals: {
      paymentReviewedBy: null,
      deliveryConfirmedBy: null,
      settlementReviewedBy: null,
      closedBy: null,
    },
    settlement,
    messages: [
      {
        id: 'sys-init',
        senderRole: 'system',
        senderLabel: 'Boss Grid Mediation',
        body: `${MEDIATION_NOTICE} Assigned mediator: ${mediator.label}.`,
        createdAt: nowIso,
      },
    ],
    history: [
      {
        id: 'aud-1',
        status: 'awaiting_payment',
        event: 'Purchase requested (synthetic)',
        actorRole: 'buyer',
        actorLabel: buyerLabel,
        at: nowIso,
      },
      {
        id: 'aud-2',
        status: 'awaiting_payment',
        event: `Mediator assigned randomly: ${mediator.label}`,
        actorRole: 'system',
        actorLabel: 'Assignment Simulator',
        at: nowIso,
      },
    ],
    isSyntheticPrototype: true,
  };
}

export function selectFakePaymentMethod(
  deal: MediatedDeal,
  method: FakePaymentMethod,
  nowIso = new Date().toISOString(),
): MediatedDeal {
  if (deal.status !== 'awaiting_payment') {
    throw new Error('Payment method can only be changed while awaiting payment.');
  }
  const info = FAKE_PAYMENT_METHODS[method];
  return {
    ...deal,
    selectedPaymentMethod: method,
    history: [
      ...deal.history,
      {
        id: `aud-${deal.history.length + 1}`,
        status: deal.status,
        event: `Selected fake method: ${info.title}`,
        actorRole: 'buyer',
        actorLabel: deal.participants.buyer.label,
        at: nowIso,
      },
    ],
  };
}

// Records the separate super-admin settlement review while in `settlement_review`.
export function approveSettlementReview(
  deal: MediatedDeal,
  actorRole: DealActorRole,
  actorLabel: string,
  note?: string,
  nowIso = new Date().toISOString(),
): MediatedDeal {
  if (deal.status !== 'settlement_review') {
    throw new Error('Settlement review is only available during settlement_review.');
  }
  if (actorRole !== 'super_admin') {
    throw new Error('Only a super admin can complete settlement review.');
  }
  if (!deal.approvals.paymentReviewedBy || !deal.approvals.deliveryConfirmedBy) {
    throw new Error('Payment review and buyer delivery confirmation are required before settlement review.');
  }
  const cleanNote = String(note ?? '').trim();
  return {
    ...deal,
    approvals: { ...deal.approvals, settlementReviewedBy: actorLabel },
    history: [
      ...deal.history,
      {
        id: `aud-${deal.history.length + 1}`,
        status: deal.status,
        event: 'Settlement review approved (simulated)',
        actorRole,
        actorLabel,
        at: nowIso,
        ...(cleanNote ? { note: cleanNote } : {}),
      },
    ],
    messages: [
      ...deal.messages,
      {
        id: `sys-${deal.messages.length + 1}`,
        senderRole: 'system',
        senderLabel: 'Settlement Review Simulator',
        body: `Settlement review approved by ${actorLabel}. Assigned mediator may now close the synthetic deal.`,
        createdAt: nowIso,
      },
    ],
  };
}

export function advanceDealStatus(
  deal: MediatedDeal,
  nextStatus: DealStatus,
  actorRole: DealActorRole,
  actorLabel: string,
  note?: string,
  nowIso = new Date().toISOString(),
): MediatedDeal {
  const allowed = ALLOWED_TRANSITIONS[deal.status];
  if (!allowed.includes(nextStatus)) {
    throw new Error(`Invalid transition: ${deal.status} -> ${nextStatus}`);
  }
  const requiredRole = REQUIRED_ACTOR_ROLE[nextStatus];
  if (requiredRole && actorRole !== requiredRole) {
    throw new Error(`Role "${requiredRole}" is required to move to ${nextStatus}.`);
  }

  const nextApprovals: DealApprovals = { ...deal.approvals };
  let event = `Status changed to ${STATUS_LABELS[nextStatus]}`;

  if (nextStatus === 'payment_review') {
    event = `Simulated payment sent (${FAKE_PAYMENT_METHODS[deal.selectedPaymentMethod].title}) — awaiting super admin review`;
  } else if (nextStatus === 'delivery_confirmation') {
    nextApprovals.paymentReviewedBy = actorLabel;
    event = 'Payment review approved by super admin (simulated)';
  } else if (nextStatus === 'settlement_review') {
    if (!deal.approvals.paymentReviewedBy) {
      throw new Error('Super admin payment review is required before delivery confirmation.');
    }
    nextApprovals.deliveryConfirmedBy = actorLabel;
    event = 'Delivery confirmed by buyer (simulated)';
  } else if (nextStatus === 'completed') {
    if (!deal.approvals.paymentReviewedBy || !deal.approvals.deliveryConfirmedBy || !deal.approvals.settlementReviewedBy) {
      throw new Error('Mediator cannot close the deal before super admin payment review, buyer delivery confirmation, and super admin settlement review.');
    }
    nextApprovals.closedBy = actorLabel;
    event = 'Synthetic deal marked closed by assigned mediator';
  } else if (nextStatus === 'dispute_refund') {
    event = 'Simulated dispute / refund opened';
  }

  const cleanNote = String(note ?? '').trim();
  const msgBody = cleanNote ? `${event} (${actorLabel}): ${cleanNote}` : `${event} (${actorLabel}).`;
  return {
    ...deal,
    status: nextStatus,
    approvals: nextApprovals,
    history: [
      ...deal.history,
      {
        id: `aud-${deal.history.length + 1}`,
        status: nextStatus,
        event,
        actorRole,
        actorLabel,
        at: nowIso,
        ...(cleanNote ? { note: cleanNote } : {}),
      },
    ],
    messages: [
      ...deal.messages,
      {
        id: `sys-${deal.messages.length + 1}`,
        senderRole: 'system',
        senderLabel: 'Status Simulator',
        body: msgBody,
        createdAt: nowIso,
      },
    ],
  };
}

export function addMediatedMessage(
  deal: MediatedDeal,
  senderRole: DealActorRole,
  body: string,
  senderLabelOverride?: string,
  nowIso = new Date().toISOString(),
): { deal: MediatedDeal; error: string | null } {
  const trimmed = String(body ?? '').trim();
  if (!trimmed) return { deal, error: 'Enter a message first.' };
  const blocked = findBlockedContact(trimmed);
  if (blocked) return { deal, error: blocked };
  const senderLabel =
    senderLabelOverride ??
    (senderRole === 'mediator'
      ? deal.participants.mediator.label
      : senderRole === 'super_admin'
        ? deal.participants.superAdmins[0].label
        : deal.participants[senderRole].label);
  return {
    error: null,
    deal: {
      ...deal,
      messages: [
        ...deal.messages,
        {
          id: `msg-${deal.messages.length + 1}`,
          senderRole,
          senderLabel,
          body: trimmed,
          createdAt: nowIso,
        },
      ],
    },
  };
}
