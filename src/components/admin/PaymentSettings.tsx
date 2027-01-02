import { Check, Edit3, Plus, Settings2, Trash2, Upload, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { toast } from 'sonner';
import { ask } from '../../lib/ask';
import { toJpeg } from '../../lib/photos';
import { report, supabase } from '../../lib/supabase';

export type PayOptionKind = 'upi' | 'bank' | 'paypal' | 'custom';

export type PayOption = {
  id: string;
  kind: PayOptionKind;
  label: string;
  enabled: boolean;
  approved: boolean;
  upi?: string;
  holder?: string;
  account?: string;
  ifsc?: string;
  branch?: string;
  handle?: string;
  instructions?: string;
  qrDataUrl?: string | null;
  updatedAt?: string;
  updatedBy?: string;
  approvedBy?: string;
};

type AuditEntry = {
  id: string;
  version: number;
  action: string;
  actorLabel: string;
  at: string;
  summary: string;
};

type PayDetailsRow = {
  approvedVersion?: number;
  options?: PayOption[];
  audit?: AuditEntry[];
  upi?: string;
  account?: string;
  ifsc?: string;
  holder?: string;
  branch?: string;
  paypal_qr?: string | null;
};

type Draft = {
  id?: string;
  kind: PayOptionKind;
  label: string;
  upi: string;
  holder: string;
  account: string;
  ifsc: string;
  branch: string;
  handle: string;
  instructions: string;
  qrDataUrl: string | null;
};

const EMPTY_DRAFT: Draft = {
  kind: 'upi',
  label: '',
  upi: '',
  holder: '',
  account: '',
  ifsc: '',
  branch: '',
  handle: '',
  instructions: '',
  qrDataUrl: null,
};

const KIND_LABELS: Record<PayOptionKind, string> = {
  upi: 'UPI / QR',
  bank: 'Bank transfer',
  paypal: 'PayPal',
  custom: 'Custom method',
};

const MAX_QR_DATA_URL_LEN = 120_000;

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read the QR image.'));
    reader.readAsDataURL(blob);
  });
}

function normalizeLegacy(row: PayDetailsRow): PayOption[] {
  if (Array.isArray(row.options)) return row.options;
  const out: PayOption[] = [];
  if (row.upi) out.push({ id: 'legacy_upi', kind: 'upi', label: 'UPI', enabled: true, approved: true, upi: row.upi });
  if (row.account || row.holder) {
    out.push({ id: 'legacy_bank', kind: 'bank', label: 'Bank transfer', enabled: true, approved: true, holder: row.holder ?? '', account: row.account ?? '', ifsc: row.ifsc ?? '', branch: row.branch ?? '' });
  }
  if (row.paypal_qr) out.push({ id: 'legacy_paypal', kind: 'paypal', label: 'PayPal', enabled: true, approved: true, qrDataUrl: row.paypal_qr });
  return out;
}

// Super-admin-only panel for adding, editing, approving, toggling, and removing live payment options.
export default function PaymentSettings() {
  const [version, setVersion] = useState(0);
  const [options, setOptions] = useState<PayOption[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    const res = await supabase.from('pay_details').select('*');
    if (res.error) return;
    const row = (Array.isArray(res.data) ? res.data[0] : res.data) as PayDetailsRow | undefined;
    if (!row) {
      setVersion(0);
      setOptions([]);
      setAudit([]);
      return;
    }
    setVersion(Number(row.approvedVersion ?? 0));
    setOptions(normalizeLegacy(row));
    setAudit(Array.isArray(row.audit) ? [...row.audit].reverse() : []);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  function openNew() {
    setEditing({ ...EMPTY_DRAFT, label: 'UPI' });
  }

  function openEdit(opt: PayOption) {
    setEditing({
      id: opt.id,
      kind: opt.kind,
      label: opt.label,
      upi: opt.upi ?? '',
      holder: opt.holder ?? '',
      account: opt.account ?? '',
      ifsc: opt.ifsc ?? '',
      branch: opt.branch ?? '',
      handle: opt.handle ?? '',
      instructions: opt.instructions ?? '',
      qrDataUrl: opt.qrDataUrl ?? null,
    });
  }

  async function onPickQr(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editing) return;
    try {
      let jpeg = await toJpeg(file, 600);
      let dataUrl = await blobToDataUrl(jpeg);
      if (dataUrl.length > MAX_QR_DATA_URL_LEN) {
        jpeg = await toJpeg(file, 360);
        dataUrl = await blobToDataUrl(jpeg);
      }
      if (dataUrl.length > MAX_QR_DATA_URL_LEN) {
        return void toast.error('QR image is too large. Please upload a smaller image.');
      }
      setEditing((d) => (d ? { ...d, qrDataUrl: dataUrl } : d));
    } catch {
      toast.error('Could not read that QR image.');
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!supabase || !editing) return;
    setBusy(true);
    const res = await supabase.rpc('save_payment_option', { p_option: editing });
    setBusy(false);
    if (!report(res, editing.id ? 'Payment option saved for approval.' : 'Payment option added for approval.')) return;
    setEditing(null);
    void load();
  }

  async function approve(opt: PayOption) {
    if (!supabase) return;
    setBusy(true);
    const res = await supabase.rpc('approve_payment_option', { p_id: opt.id });
    setBusy(false);
    if (report(res, `"${opt.label}" approved.`)) void load();
  }

  async function toggle(opt: PayOption) {
    if (!supabase) return;
    setBusy(true);
    const res = await supabase.rpc('toggle_payment_option', { p_id: opt.id, p_enabled: !opt.enabled });
    setBusy(false);
    if (report(res, opt.enabled ? `"${opt.label}" disabled.` : `"${opt.label}" enabled.`)) void load();
  }

  async function remove(opt: PayOption) {
    if (!(await ask({ title: `Remove "${opt.label}"?`, message: 'Admins will no longer be able to share this payment option in deal chats.', confirm: 'Remove', danger: true }))) return;
    if (!supabase) return;
    setBusy(true);
    const res = await supabase.rpc('remove_payment_option', { p_id: opt.id });
    setBusy(false);
    if (report(res, `"${opt.label}" removed.`)) void load();
  }

  return (
    <section className="card form mb-6" aria-label="Payment settings">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', margin: 0 }}>
          <Settings2 size={18} aria-hidden="true" /> Payment settings
        </h2>
        <div className="actions">
          <span className="role-badge">Approved v{version}</span>
          {!editing && (
            <button className="btn btn-primary btn-sm" type="button" onClick={openNew}>
              <Plus size={14} aria-hidden="true" /> Add payment option
            </button>
          )}
        </div>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        Only super admins can add, edit, approve, or remove payment options. Assigned admin mediators can only share approved options inside a deal chat.
      </p>

      {editing && (
        <form className="card form" onSubmit={save} style={{ padding: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h3 style={{ margin: 0 }}>{editing.id ? 'Edit payment option' : 'Add payment option'}</h3>
            <button className="icon-btn" type="button" aria-label="Close form" onClick={() => setEditing(null)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <label className="field">
            Type
            <select
              className="input"
              value={editing.kind}
              onChange={(e) => {
                const kind = e.target.value as PayOptionKind;
                setEditing((d) => (d ? { ...d, kind, label: d.label || KIND_LABELS[kind] } : d));
              }}
            >
              {Object.entries(KIND_LABELS).map(([k, name]) => (
                <option key={k} value={k}>{name}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Display label
            <input className="input" required minLength={2} maxLength={60} value={editing.label} placeholder="e.g. Boss Grid UPI" onChange={(e) => setEditing((d) => (d ? { ...d, label: e.target.value } : d))} />
          </label>

          {editing.kind === 'upi' && (
            <label className="field">
              UPI ID
              <input className="input" maxLength={120} value={editing.upi} placeholder="merchant@bank" onChange={(e) => setEditing((d) => (d ? { ...d, upi: e.target.value } : d))} />
            </label>
          )}

          {editing.kind === 'bank' && (
            <>
              <label className="field">
                Account holder
                <input className="input" required maxLength={120} value={editing.holder} onChange={(e) => setEditing((d) => (d ? { ...d, holder: e.target.value } : d))} />
              </label>
              <label className="field">
                Account number
                <input className="input" required maxLength={80} value={editing.account} onChange={(e) => setEditing((d) => (d ? { ...d, account: e.target.value } : d))} />
              </label>
              <label className="field">
                IFSC
                <input className="input" required maxLength={40} value={editing.ifsc} onChange={(e) => setEditing((d) => (d ? { ...d, ifsc: e.target.value } : d))} />
              </label>
              <label className="field">
                Branch (optional)
                <input className="input" maxLength={120} value={editing.branch} onChange={(e) => setEditing((d) => (d ? { ...d, branch: e.target.value } : d))} />
              </label>
            </>
          )}

          {editing.kind === 'paypal' && (
            <label className="field">
              PayPal email / handle
              <input className="input" maxLength={120} value={editing.handle} placeholder="payments@bossgrid.in" onChange={(e) => setEditing((d) => (d ? { ...d, handle: e.target.value } : d))} />
            </label>
          )}

          <label className="field">
            Instructions / note {editing.kind === 'custom' ? '(required)' : '(optional)'}
            <textarea className="input" rows={2} maxLength={500} required={editing.kind === 'custom' && !editing.qrDataUrl} value={editing.instructions} onChange={(e) => setEditing((d) => (d ? { ...d, instructions: e.target.value } : d))} />
          </label>

          <div className="field">
            <span>QR code image (optional)</span>
            <div className="actions flex-wrap" style={{ alignItems: 'center' }}>
              <label className="btn btn-ghost btn-sm">
                <Upload size={14} aria-hidden="true" /> {editing.qrDataUrl ? 'Replace QR image' : 'Upload QR image'}
                <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" onChange={onPickQr} />
              </label>
              {editing.qrDataUrl && (
                <>
                  <img className="pay-qr" src={editing.qrDataUrl} alt="Payment QR preview" style={{ width: '72px', height: '72px', objectFit: 'contain' }} />
                  <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing((d) => (d ? { ...d, qrDataUrl: null } : d))}>Remove QR</button>
                </>
              )}
            </div>
          </div>

          <div className="actions flex-wrap">
            <button className="btn btn-primary btn-sm" type="submit" disabled={busy}>Save payment option</button>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setEditing(null)}>Cancel</button>
          </div>
          <small className="muted">Saved options stay pending until a super admin approves them.</small>
        </form>
      )}

      {options.length === 0 ? (
        <p className="muted" style={{ margin: 0 }}>No payment options configured yet.</p>
      ) : (
        <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '0.6rem' }}>
          {options.map((opt) => (
            <li key={opt.id} className="card form" style={{ padding: '0.8rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div>
                  <strong>{opt.label}</strong> <small className="muted">({KIND_LABELS[opt.kind]})</small>
                </div>
                <span className="role-badge">
                  {!opt.approved ? 'Pending approval' : opt.enabled ? 'Approved · Live' : 'Approved · Disabled'}
                </span>
              </div>
              <small className="muted">
                {opt.kind === 'upi' && opt.upi && `UPI: ${opt.upi}`}
                {opt.kind === 'bank' && `${opt.holder ?? ''} · A/c ${opt.account ?? ''} · IFSC ${opt.ifsc ?? ''}${opt.branch ? ` · ${opt.branch}` : ''}`}
                {opt.kind === 'paypal' && (opt.handle ? `PayPal: ${opt.handle}` : 'PayPal QR')}
                {opt.kind === 'custom' && (opt.instructions ?? '')}
                {opt.qrDataUrl ? ' · QR attached' : ''}
              </small>
              <div className="actions flex-wrap">
                {!opt.approved && (
                  <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => approve(opt)}>
                    <Check size={14} aria-hidden="true" /> Approve
                  </button>
                )}
                <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => openEdit(opt)}>
                  <Edit3 size={14} aria-hidden="true" /> Edit
                </button>
                {opt.approved && (
                  <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => toggle(opt)}>
                    {opt.enabled ? 'Disable' : 'Enable'}
                  </button>
                )}
                <button className="btn btn-ghost btn-sm" type="button" disabled={busy} onClick={() => remove(opt)}>
                  <Trash2 size={14} aria-hidden="true" /> Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {audit.length > 0 && (
        <details>
          <summary><small className="muted"><strong>Payment settings audit history ({audit.length})</strong></small></summary>
          <ol style={{ listStyle: 'none', padding: 0, margin: '0.45rem 0 0', display: 'grid', gap: '0.3rem' }}>
            {audit.map((entry) => (
              <li key={entry.id} className="card" style={{ padding: '0.4rem 0.65rem' }}>
                <small><strong>v{entry.version} · {entry.action}</strong> — {entry.summary} <span className="muted">({entry.actorLabel})</span></small>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
