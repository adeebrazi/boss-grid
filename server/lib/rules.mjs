// Core business rules ported from supabase/schema.sql and 002..054.
// Keeps chat contact blocking, tag normalization, rate limiting, audit logging, and atomic IDs.
import { createHmac, randomBytes } from 'node:crypto';
import { decryptField, encryptField } from '../crypto.mjs';

export function httpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export function need(ok, message = 'Not allowed.', status = 400) {
  if (!ok) throw httpError(message, status);
}

export const isAdminRole = (role) => role === 'admin' || role === 'super_admin';
export const isSuperAdminRole = (role) => role === 'super_admin';
export const isSellerRole = (role) => role === 'seller' || role === 'trader';
export const payoutOf = (amount) => Math.floor((Number(amount) * 10) / 13);

const DEVANAGARI_MAP = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };
const WORD_DIGITS = {
  zero: '0', oh: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9',
};

/**
 * Exact port of bg.blocked_reason() + 052-no-contacts-in-chat.sql.
 * Returns a human-readable refusal string, or null when the message is clean.
 */
export function blockedReason(body, { accountTokens = [], isStaff = false } = {}) {
  let t = String(body ?? '');
  if (isStaff) {
    t = t.replace(
      /(https?:\/\/)?market\.bossgrid\.in\b|#|(?<!@)\b(upi|gpay|google ?pay|phone ?pe|paytm|paypal|bhim|ifsc|bank account|crypto|bitcoin|btc|usdt|ethereum|password|passwd|otp|recovery code|verification code|outside (boss ?grid|the site|here)|deal direct|direct deal)\b/gi,
      ' ',
    );
  }
  t = t.toLowerCase().replace(/[०-९]/g, (c) => DEVANAGARI_MAP[c] ?? c);
  for (const tok of accountTokens) {
    if (tok) t = t.split(String(tok).toLowerCase()).join(' account ');
  }
  if (/[a-z0-9._-]+@(ok[a-z]+|ybl|upi|paytm|ibl|axl)\b/.test(t) || /\b(upi|gpay|google ?pay|phone ?pe|paytm|paypal|bhim|ifsc|bank account|crypto|bitcoin|btc|usdt|ethereum)\b/.test(t)) {
    return 'Payment details are not allowed in chat.';
  }
  if (/[a-z0-9._%+-]+\s*(@|\(at\)|\[at\])\s*[a-z0-9-]+\s*(\.|\(dot\)|\[dot\]| dot )\s*[a-z]{2,}/.test(t)) {
    return 'Email addresses are not allowed in chat.';
  }
  if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|net|org|io|me|gg|co|app|link|xyz)\b/.test(t)) {
    return 'Links are not allowed in chat.';
  }
  if (/(^|\s)@[a-z0-9_.]{3,}|\b(whats ?app|wa\.me|telegram|insta|instagram|discord|snapchat|facebook|messenger|skype)\b/.test(t)) {
    return 'Social handles and outside apps are not allowed in chat.';
  }
  if (/#\s*[0289pylqgrjcuvo]{5,}/.test(t)) {
    return 'Player tags are not allowed in chat.';
  }
  if (/\b(password|passwd|otp|recovery code|verification code)\b/.test(t)) {
    return 'Never share passwords, OTPs or recovery codes.';
  }
  if (/\b(outside (boss ?grid|the site|here)|deal direct|direct deal|dm me|call me|text me|message me on)/.test(t)) {
    return 'Deals happen only through BOSS GRID.';
  }
  // Check 10+ consecutive digits (ignoring spaces/dashes/dots/parens)
  const digits = t.replace(/[^0-9]+/g, '');
  if (digits.length >= 10 && /[0-9][\s().-]{0,3}[0-9][\s().-]{0,3}[0-9][\s().-]{0,3}[0-9]/.test(t)) {
    const runs = t.match(/(?:[0-9][\s().-]*){10,}/);
    if (runs) return 'Phone numbers are not allowed in chat.';
  }
  // Check spelled-out digit words (e.g. "nine eight seven ...")
  const words = t.split(/[^a-z]+/).filter(Boolean);
  let wordRun = 0;
  for (const w of words) {
    if (w in WORD_DIGITS) {
      wordRun++;
      if (wordRun >= 7) return 'Phone numbers are not allowed in chat.';
    } else {
      wordRun = 0;
    }
  }
  return null;
}

export function normalizeTag(raw) {
  const clean = String(raw ?? '').replace(/[\s#]/g, '').toUpperCase().replace(/O/g, '0');
  if (!clean) return '';
  need(/^[0289PYLQGRJCUV]{3,12}$/.test(clean), 'Invalid tag. Allowed characters: 0 2 8 9 P Y L Q G R J C U V.');
  return clean;
}

export function hmacTagHash(kind, cleanTag, keyBase64) {
  if (!cleanTag) return `none:${randomBytes(12).toString('hex')}`;
  const msg = `${kind === 'clan' ? 'clan:' : ''}${cleanTag}`;
  return createHmac('sha256', keyBase64).update(msg, 'utf8').digest('hex');
}

export function newToken() {
  return `BG${randomBytes(4).toString('hex').toUpperCase()}`;
}

export function cleanPhone(raw) {
  const v = String(raw ?? '').trim();
  const digits = v.replace(/\D/g, '');
  need(digits.length >= 7 && digits.length <= 15 && /^[+0-9()\s-]+$/.test(v), 'Enter a valid contact number.');
  return v;
}

export function encryptOrNull(val, config) {
  const s = val == null ? '' : String(val).trim();
  if (!s) return null;
  need(Boolean(config.encryption.keyBase64), 'Encryption key is not configured.', 503);
  return encryptField(s, config.encryption.keyBase64, config.encryption.keyVersion || 'v1');
}

export function decryptOrNull(envelope, config) {
  if (!envelope || typeof envelope !== 'string') return null;
  try {
    const version = envelope.split(':')[0];
    return decryptField(envelope, { [version]: config.encryption.keyBase64 });
  } catch {
    return null;
  }
}

export async function auditLog(db, actor, action, target = null, detail = null) {
  const id = await nextId(db, 'audit_log');
  await db.collection('audit_log').insertOne({
    legacyId: id,
    actor: actor ?? null,
    action,
    target: target != null ? String(target) : null,
    detail: detail != null ? String(detail) : null,
    at: new Date(),
  });
}

export async function limitRate(db, actor, action, max, windowMs, isStaff = false) {
  if (isStaff) return;
  const since = new Date(Date.now() - windowMs);
  const count = await db.collection('audit_log').countDocuments({ actor, action, at: { $gt: since } });
  need(count < max, 'Too many requests. Please wait and try again.', 429);
}

/**
 * Atomic sequential integer ID generator that auto-seeds above the collection's existing max `legacyId`.
 */
export async function nextId(db, name) {
  const counters = db.collection('counters');
  const existing = await counters.findOne({ _id: name });
  if (!existing) {
    const top = await db.collection(name).find({}, { projection: { _id: 0, legacyId: 1 } }).sort({ legacyId: -1 }).limit(1).toArray();
    const seed = Number(top[0]?.legacyId ?? 0);
    await counters.updateOne({ _id: name }, { $setOnInsert: { seq: seed } }, { upsert: true });
  }
  const updated = await counters.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true },
  );
  return Number(updated?.seq ?? updated?.value?.seq ?? 1);
}

export async function newChatNumber(db) {
  for (let i = 0; i < 8; i++) {
    const n = 1000000 + Math.floor(Math.random() * 8999999);
    if (!(await db.collection('conversations').findOne({ legacyId: n }, { projection: { _id: 1 } }))) return n;
  }
  return nextId(db, 'conversations');
}
