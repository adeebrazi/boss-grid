import { AlertTriangle, CheckCircle2, History, Settings2, Share2, ShieldAlert, Users } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  addMediatedMessage,
  advanceDealStatus,
  approvePlaceholderSettingsDraft,
  approveSettlementReview,
  buildPaymentInstructionFromSettings,
  COMPLIANCE_NOTICE,
  createInitialMockPaymentSettings,
  createSyntheticDeal,
  FAKE_PAYMENT_METHODS,
  MAIN_STATUS_FLOW,
  MEDIATION_NOTICE,
  selectFakePaymentMethod,
  shareApprovedPlaceholderInChat,
  STATUS_LABELS,
  submitPlaceholderSettingsDraft,
  SYNTHETIC_ADMINS,
  SYNTHETIC_SUPER_ADMINS,
} from '../../lib/mediatedDeal';
import type {
  DealActorRole,
  FakePaymentMethod,
  MediatedDeal,
  MockPaymentSettingsState,
  PlaceholderSettingsDraft,
} from '../../lib/mediatedDeal';

const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const PAYMENT_KEYS: readonly FakePaymentMethod[] = ['upi', 'bank_transfer', 'paypal_intl'];

// Deliberately non-scannable geometric wireframe placeholder — contains ZERO real QR, UPI, or bank data.
function FakeQrPlaceholder({ caption = 'FAKE · NOT PAYABLE' }: { caption?: string }) {
  return (
    <div
      role="img"
      aria-label="Fake non-payable QR placeholder — do not pay"
      style={{
        width: '164px',
        height: '164px',
        border: '2px dashed var(--bad)',
        borderRadius: '12px',
        display: 'grid',
        placeItems: 'center',
        position: 'relative',
        background: 'repeating-linear-gradient(45deg, rgba(220,38,38,0.06), rgba(220,38,38,0.06) 8px, transparent 8px, transparent 16px)',
        flexShrink: 0,
      }}
    >
      <svg width="104" height="104" viewBox="0 0 112 112" aria-hidden="true">
        <rect x="4" y="4" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="4" opacity="0.35" />
        <rect x="78" y="4" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="4" opacity="0.35" />
        <rect x="4" y="78" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="4" opacity="0.35" />
        <line x1="12" y1="100" x2="100" y2="12" stroke="var(--bad)" strokeWidth="4" />
        <line x1="12" y1="12" x2="100" y2="100" stroke="var(--bad)" strokeWidth="4" />
      </svg>
      <span
        style={{
          position: 'absolute',
          background: 'var(--surface)',
          border: '1px solid var(--bad)',
          color: 'var(--bad)',
          padding: '0.2rem 0.5rem',
          borderRadius: '6px',
          fontSize: '0.68rem',
          fontWeight: 800,
          letterSpacing: '0.06em',
          textAlign: 'center',
        }}
      >
        {caption}
      </span>
    </div>
  );
}

// Isolated local-only prototype for the mediated deal workflow. Not connected to live DB, payments, or chat.
export default function MediatedDealPrototype({
  initialListing = 'TH16 Synthetic Listing',
  initialToken = 'BGDEMO0001',
  initialGrossInr = 13000,
  rng = Math.random,
}: {
  initialListing?: string;
  initialToken?: string;
  initialGrossInr?: number;
  rng?: () => number;
}) {
  const [deal, setDeal] = useState<MediatedDeal | null>(null);
  const [panelRole, setPanelRole] = useState<'super_admin' | 'mediator'>('super_admin');
  const [selectedSuperAdminId, setSelectedSuperAdminId] = useState(SYNTHETIC_SUPER_ADMINS[0].id);
  const [settingsState, setSettingsState] = useState<MockPaymentSettingsState>(() => createInitialMockPaymentSettings());
  const [settingsDraft, setSettingsDraft] = useState<PlaceholderSettingsDraft>(() => structuredClone(settingsState.approved));
  const [settingsError, setSettingsError] = useState('');
  const [shareMethod, setShareMethod] = useState<FakePaymentMethod>('upi');
  const [senderRole, setSenderRole] = useState<DealActorRole>('buyer');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  const activeSuperAdmin =
    SYNTHETIC_SUPER_ADMINS.find((sa) => sa.id === selectedSuperAdminId) ?? SYNTHETIC_SUPER_ADMINS[0];

  function requestPurchase() {
    setError('');
    setDeal(createSyntheticDeal({ listingLabel: initialListing, token: initialToken, grossInr: initialGrossInr, rng }));
  }

  function pickMethod(method: FakePaymentMethod) {
    if (!deal) return;
    setError('');
    setDeal(selectFakePaymentMethod(deal, method));
  }

  function saveSettingsDraft(e: FormEvent) {
    e.preventDefault();
    const res = submitPlaceholderSettingsDraft(settingsState, settingsDraft, panelRole, activeSuperAdmin.label);
    if (res.error) return setSettingsError(res.error);
    setSettingsState(res.state);
    setSettingsError('');
  }

  function approveSettings() {
    const res = approvePlaceholderSettingsDraft(settingsState, panelRole, activeSuperAdmin.label);
    if (res.error) return setSettingsError(res.error);
    setSettingsState(res.state);
    setSettingsDraft(structuredClone(res.state.approved));
    setSettingsError('');
  }

  function sharePlaceholder() {
    if (!deal) return;
    const res = shareApprovedPlaceholderInChat(deal, settingsState, shareMethod, 'mediator');
    if (res.error) return setError(res.error);
    setDeal(res.deal);
    setError('');
  }

  function sendMessage(e: FormEvent) {
    e.preventDefault();
    if (!deal) return;
    const label = senderRole === 'super_admin' ? activeSuperAdmin.label : undefined;
    const res = addMediatedMessage(deal, senderRole, draft, label);
    if (res.error) return setError(res.error);
    setDeal(res.deal);
    setDraft('');
    setError('');
  }

  const activePayment = deal ? buildPaymentInstructionFromSettings(deal.selectedPaymentMethod, settingsState.approved) : null;
  const canMediatorClose = Boolean(
    deal &&
      deal.status === 'settlement_review' &&
      deal.approvals.paymentReviewedBy &&
      deal.approvals.deliveryConfirmedBy &&
      deal.approvals.settlementReviewedBy,
  );

  return (
    <section className="section">
      <div className="container form" style={{ maxWidth: '940px' }}>
        <div className="card" role="note" style={{ borderColor: 'var(--bad)' }}>
          <p style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0, fontWeight: 700, color: 'var(--bad)' }}>
            <ShieldAlert size={18} aria-hidden="true" /> {COMPLIANCE_NOTICE}
          </p>
        </div>

        {/* Fictional staff roster — 5 admin mediators + 2 super admins */}
        <div className="card form" role="region" aria-label="Fictional staff roster">
          <h2>Fictional staff roster (demo only)</h2>
          <div>
            <small className="muted"><strong>5 Admin Mediators</strong> (one available mediator is assigned randomly on purchase request)</small>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
              {SYNTHETIC_ADMINS.map((m) => (
                <span
                  key={m.id}
                  className="role-badge"
                  data-assigned={deal?.participants.mediator.id === m.id ? 'true' : 'false'}
                  style={deal?.participants.mediator.id === m.id ? { background: 'var(--primary)', color: '#111' } : undefined}
                >
                  {m.label}{deal?.participants.mediator.id === m.id ? ' · Assigned' : ''}
                </span>
              ))}
            </div>
          </div>
          <div>
            <small className="muted"><strong>2 Super Admins</strong> (placeholder settings review, payment review &amp; separate settlement review)</small>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap', marginTop: '0.35rem' }}>
              {SYNTHETIC_SUPER_ADMINS.map((sa) => (
                <span key={sa.id} className="role-badge">{sa.label}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Mock Payment Settings panel (Super Admins edit & approve; Mediators see read-only approved values only) */}
        <div className="card form" role="region" aria-label="Payment settings mock panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', margin: 0 }}>
              <Settings2 size={18} aria-hidden="true" /> Mock Payment Settings (NOT PAYABLE)
            </h2>
            <span className="role-badge">Approved v{settingsState.approvedVersion}</span>
          </div>

          <div className="actions flex-wrap" style={{ alignItems: 'center' }}>
            <small className="muted">Preview panel as:</small>
            <button type="button" className={`btn btn-sm ${panelRole === 'super_admin' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setPanelRole('super_admin')}>
              Super Admin (can edit &amp; approve)
            </button>
            <button type="button" className={`btn btn-sm ${panelRole === 'mediator' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setPanelRole('mediator')}>
              Assigned Mediator (read-only)
            </button>
          </div>

          <label className="field" style={{ maxWidth: '380px' }}>
            Acting super admin (simulation)
            <select className="input" value={selectedSuperAdminId} onChange={(e) => setSelectedSuperAdminId(e.target.value)}>
              {SYNTHETIC_SUPER_ADMINS.map((sa) => (
                <option key={sa.id} value={sa.id}>{sa.label}</option>
              ))}
            </select>
          </label>

          {panelRole === 'super_admin' ? (
            <form className="form" onSubmit={saveSettingsDraft}>
              <p className="muted" style={{ margin: 0 }}>
                In-memory synthetic placeholders only. Real URLs, UPI handles, bank numbers, IFSCs, and QR image uploads are blocked.
              </p>

              <fieldset className="card form" style={{ padding: '0.85rem' }}>
                <legend><strong>UPI QR (fake text placeholder — no image upload)</strong></legend>
                <label className="field">Fake UPI ID (must end with .invalid)
                  <input className="input" value={settingsDraft.upi.fakeId} onChange={(e) => setSettingsDraft((d) => ({ ...d, upi: { ...d.upi, fakeId: e.target.value } }))} />
                </label>
                <label className="field">Payee label
                  <input className="input" value={settingsDraft.upi.payeeLabel} onChange={(e) => setSettingsDraft((d) => ({ ...d, upi: { ...d.upi, payeeLabel: e.target.value } }))} />
                </label>
                <label className="field">Wireframe QR caption
                  <input className="input" value={settingsDraft.upi.qrCaption} onChange={(e) => setSettingsDraft((d) => ({ ...d, upi: { ...d.upi, qrCaption: e.target.value } }))} />
                </label>
              </fieldset>

              <fieldset className="card form" style={{ padding: '0.85rem' }}>
                <legend><strong>Bank Transfer (fake placeholder)</strong></legend>
                <label className="field">Account holder placeholder
                  <input className="input" value={settingsDraft.bank_transfer.holder} onChange={(e) => setSettingsDraft((d) => ({ ...d, bank_transfer: { ...d.bank_transfer, holder: e.target.value } }))} />
                </label>
                <label className="field">Account number placeholder (FAKE/DEMO)
                  <input className="input" value={settingsDraft.bank_transfer.accountNumber} onChange={(e) => setSettingsDraft((d) => ({ ...d, bank_transfer: { ...d.bank_transfer, accountNumber: e.target.value } }))} />
                </label>
                <label className="field">IFSC placeholder (FAKE/DEMO)
                  <input className="input" value={settingsDraft.bank_transfer.ifsc} onChange={(e) => setSettingsDraft((d) => ({ ...d, bank_transfer: { ...d.bank_transfer, ifsc: e.target.value } }))} />
                </label>
              </fieldset>

              <fieldset className="card form" style={{ padding: '0.85rem' }}>
                <legend><strong>International PayPal (fake placeholder)</strong></legend>
                <label className="field">Fake PayPal handle (must end with .invalid)
                  <input className="input" value={settingsDraft.paypal_intl.fakeHandle} onChange={(e) => setSettingsDraft((d) => ({ ...d, paypal_intl: { ...d.paypal_intl, fakeHandle: e.target.value } }))} />
                </label>
                <label className="field">Currency display note
                  <input className="input" value={settingsDraft.paypal_intl.currencyNote} onChange={(e) => setSettingsDraft((d) => ({ ...d, paypal_intl: { ...d.paypal_intl, currencyNote: e.target.value } }))} />
                </label>
              </fieldset>

              {settingsError && <p role="alert" style={{ color: 'var(--bad)', margin: 0 }}>{settingsError}</p>}

              <div className="actions flex-wrap">
                <button className="btn btn-ghost btn-sm" type="submit">Save placeholder draft for review</button>
                <button className="btn btn-primary btn-sm" type="button" disabled={!settingsState.pending} onClick={approveSettings}>
                  Approve placeholder settings
                </button>
              </div>
              {settingsState.pending && (
                <small className="muted">Pending draft awaiting approval (last edited by {settingsState.lastEditedBy}).</small>
              )}
            </form>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Read-only mediator view: approved placeholder v{settingsState.approvedVersion} can be shared into the synthetic deal chat below, but cannot be edited here.
            </p>
          )}

          <div>
            <small className="muted"><strong>Placeholder settings audit &amp; review history</strong></small>
            <ol style={{ listStyle: 'none', padding: 0, margin: '0.35rem 0 0', display: 'grid', gap: '0.35rem' }}>
              {settingsState.audit.map((entry) => (
                <li key={entry.id} className="card" style={{ padding: '0.45rem 0.7rem' }}>
                  <small><strong>v{entry.version} · {entry.action}</strong> — {entry.summary} <span className="muted">({entry.actorLabel})</span></small>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {!deal ? (
          <div className="card form">
            <h1>Mediated deal prototype</h1>
            <p className="muted">
              Synthetic item: <strong>{initialListing}</strong> ({initialToken}) · Sample price: <strong>{inr(initialGrossInr)}</strong>.
            </p>
            <p className="muted">
              Requesting a purchase randomly assigns one available fictional mediator into a 3-party conversation. Direct unmediated contact is disabled.
            </p>
            <button className="btn btn-primary" type="button" onClick={requestPurchase}>
              Request purchase (synthetic)
            </button>
          </div>
        ) : (
          <>
            <div className="card form">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <div>
                  <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Deal {deal.id} · {deal.token}</h1>
                  <p className="muted" style={{ margin: '0.2rem 0 0' }}>{deal.listingLabel}</p>
                </div>
                <span className="role-badge">{STATUS_LABELS[deal.status]}</span>
              </div>

              <div role="region" aria-label="Mediated deal participants" style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <Users size={16} aria-hidden="true" />
                <span className="role-badge">{deal.participants.buyer.label}</span>
                <span className="role-badge">{deal.participants.seller.label}</span>
                <span className="role-badge">{deal.participants.mediator.label}</span>
              </div>

              <p className="notice" role="status" style={{ margin: 0 }}>{MEDIATION_NOTICE}</p>
            </div>

            <div className="card form">
              <h2>Sample commission &amp; settlement</h2>
              <small className="muted">{deal.settlement.label}</small>
              <dl className="stat-tiles">
                <div><dt>Order total (synthetic)</dt><dd>{inr(deal.settlement.grossInr)}</dd></div>
                <div><dt>Sample commission</dt><dd>{inr(deal.settlement.sampleCommissionInr)}</dd></div>
                <div><dt>Seller settlement</dt><dd>{inr(deal.settlement.sellerSettlementInr)}</dd></div>
              </dl>
            </div>

            {/* 3 fake, non-payable payment method choices (driven by approved mock settings) */}
            <div className="card form" role="region" aria-label="Simulated payment methods">
              <h2>Simulated payment method (NOT PAYABLE · Approved v{settingsState.approvedVersion})</h2>
              <div className="actions flex-wrap">
                {PAYMENT_KEYS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={`btn btn-sm ${deal.selectedPaymentMethod === k ? 'btn-primary' : 'btn-ghost'}`}
                    aria-pressed={deal.selectedPaymentMethod === k}
                    disabled={deal.status !== 'awaiting_payment'}
                    onClick={() => pickMethod(k)}
                  >
                    {FAKE_PAYMENT_METHODS[k].title}
                  </button>
                ))}
              </div>
              {activePayment && (
                <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'center', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                  {deal.selectedPaymentMethod === 'upi' && <FakeQrPlaceholder caption={settingsState.approved.upi.qrCaption} />}
                  <div style={{ flex: 1, minWidth: '240px' }}>
                    <p style={{ margin: '0 0 0.45rem', fontWeight: 700, color: 'var(--bad)' }}>
                      <AlertTriangle size={16} className="inline" aria-hidden="true" /> {activePayment.badge} — {activePayment.warning}
                    </p>
                    <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '0.25rem 0.75rem', margin: 0 }}>
                      {activePayment.fields.map((f) => (
                        <div key={f.label} style={{ display: 'contents' }}>
                          <dt className="muted">{f.label}</dt>
                          <dd style={{ margin: 0, fontFamily: 'var(--font-mono)' }}>{f.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>
              )}

              {/* Assigned mediator selects an APPROVED placeholder to share into chat (read-only; cannot edit) */}
              <div className="actions flex-wrap" style={{ marginTop: '0.5rem', alignItems: 'center' }}>
                <select className="input" aria-label="Approved placeholder to share" value={shareMethod} onChange={(e) => setShareMethod(e.target.value as FakePaymentMethod)} style={{ maxWidth: '280px' }}>
                  {PAYMENT_KEYS.map((k) => (
                    <option key={k} value={k}>{FAKE_PAYMENT_METHODS[k].title}</option>
                  ))}
                </select>
                <button className="btn btn-ghost btn-sm" type="button" onClick={sharePlaceholder}>
                  <Share2 size={14} aria-hidden="true" /> Mediator: Share approved placeholder in chat
                </button>
              </div>
            </div>

            {/* Role-separated simulated status & review gates */}
            <div className="card form" role="region" aria-label="Simulated deal workflow">
              <h2>Simulated deal status &amp; approvals</h2>
              <ol style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', listStyle: 'none', padding: 0, margin: 0 }}>
                {MAIN_STATUS_FLOW.map((s) => (
                  <li key={s}>
                    <span className={`btn btn-sm ${deal.status === s ? 'btn-primary' : 'btn-ghost'}`} aria-current={deal.status === s ? 'step' : undefined}>
                      {deal.status === s && <CheckCircle2 size={14} aria-hidden="true" />} {STATUS_LABELS[s]}
                    </span>
                  </li>
                ))}
                {deal.status === 'dispute_refund' && (
                  <li>
                    <span className="btn btn-sm btn-primary" aria-current="step">{STATUS_LABELS.dispute_refund}</span>
                  </li>
                )}
              </ol>

              <div className="actions flex-wrap">
                {deal.status === 'awaiting_payment' && (
                  <button className="btn btn-primary btn-sm" type="button" onClick={() => setDeal(advanceDealStatus(deal, 'payment_review', 'buyer', deal.participants.buyer.label))}>
                    Buyer: Mark simulated payment sent
                  </button>
                )}
                {deal.status === 'payment_review' && (
                  <button className="btn btn-primary btn-sm" type="button" onClick={() => setDeal(advanceDealStatus(deal, 'delivery_confirmation', 'super_admin', activeSuperAdmin.label))}>
                    Super Admin: Approve payment review
                  </button>
                )}
                {deal.status === 'delivery_confirmation' && (
                  <button className="btn btn-primary btn-sm" type="button" onClick={() => setDeal(advanceDealStatus(deal, 'settlement_review', 'buyer', deal.participants.buyer.label))}>
                    Buyer: Confirm delivery
                  </button>
                )}
                {deal.status === 'settlement_review' && (
                  <>
                    <button
                      className="btn btn-primary btn-sm"
                      type="button"
                      disabled={Boolean(deal.approvals.settlementReviewedBy)}
                      onClick={() => setDeal(approveSettlementReview(deal, 'super_admin', activeSuperAdmin.label))}
                    >
                      Super Admin: Approve settlement review
                    </button>
                    <button
                      className="btn btn-primary btn-sm"
                      type="button"
                      disabled={!canMediatorClose}
                      onClick={() => setDeal(advanceDealStatus(deal, 'completed', 'mediator', deal.participants.mediator.label))}
                    >
                      Mediator: Mark synthetic deal closed
                    </button>
                  </>
                )}
                {deal.status !== 'completed' && deal.status !== 'dispute_refund' && (
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => setDeal(advanceDealStatus(deal, 'dispute_refund', 'mediator', deal.participants.mediator.label))}>
                    Open dispute / refund
                  </button>
                )}
              </div>

              <small className="muted">
                Payment review: <strong>{deal.approvals.paymentReviewedBy ?? 'Pending'}</strong> ·{' '}
                Delivery confirmation: <strong>{deal.approvals.deliveryConfirmedBy ?? 'Pending'}</strong> ·{' '}
                Settlement review: <strong>{deal.approvals.settlementReviewedBy ?? 'Pending'}</strong> ·{' '}
                Closed by: <strong>{deal.approvals.closedBy ?? 'Pending'}</strong>
              </small>
            </div>

            {/* Mediated 3-party thread */}
            <div className="card form" role="region" aria-label="Mediated conversation">
              <h2>Mediated conversation (local simulation)</h2>
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.5rem' }}>
                {deal.messages.map((m) => (
                  <li key={m.id} className="card" style={{ padding: '0.65rem 0.85rem' }}>
                    <small className="muted"><strong>{m.senderLabel}</strong></small>
                    <p style={{ margin: '0.2rem 0 0' }}>{m.body}</p>
                  </li>
                ))}
              </ul>

              <form className="form" onSubmit={sendMessage}>
                <label className="field">
                  Simulate message as
                  <select className="input" value={senderRole} onChange={(e) => setSenderRole(e.target.value as DealActorRole)}>
                    <option value="buyer">Buyer</option>
                    <option value="seller">Seller</option>
                    <option value="mediator">Assigned Mediator</option>
                    <option value="super_admin">Super Admin</option>
                  </select>
                </label>
                <label className="field">
                  Message
                  <textarea className="input" rows={2} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Discuss the deal here (no phone, email, or payment handles)" />
                </label>
                {error && <p role="alert" style={{ color: 'var(--bad)', margin: 0 }}>{error}</p>}
                <button className="btn btn-primary btn-sm" type="submit">Send simulated message</button>
              </form>
            </div>

            {/* Audit / status history timeline */}
            <div className="card form" role="region" aria-label="Audit and status history">
              <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <History size={18} aria-hidden="true" /> Audit &amp; status history
              </h2>
              <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.4rem' }}>
                {deal.history.map((h) => (
                  <li key={h.id} className="card" style={{ padding: '0.55rem 0.8rem' }}>
                    <strong>{h.event}</strong>{' '}
                    <small className="muted">· {STATUS_LABELS[h.status]} · {h.actorLabel}</small>
                    {h.note && <p className="muted" style={{ margin: '0.15rem 0 0' }}>{h.note}</p>}
                  </li>
                ))}
              </ol>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
