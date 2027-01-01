// Server-verified 6-digit Admin Gate (/admin) with HMAC-signed HttpOnly cookie and brute-force rate limit.
// Never hardcodes a PIN in frontend or backend source.
import { createHmac } from 'node:crypto';
import { safeEqual, sha256Hex } from './crypto.mjs';

const COOKIE_NAME = 'bg_admin_gate';
const GATE_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours
const MAX_WRONG_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes

/** @type {Map<string, number[]>} */
const failuresByIp = new Map();

function getClientIp(req) {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

function isGateConfigured(config) {
  return Boolean(/^\d{6}$/.test(config.adminGate?.pin ?? '') && (config.adminGate?.secret ?? '').length >= 16);
}

function signPayload(payload, secret) {
  return createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

function parseCookies(header) {
  /** @type {Record<string, string>} */
  const out = {};
  if (typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

/**
 * Verifies a 6-digit gate PIN with per-IP brute-force protection.
 * @param {string} pin
 * @param {ReturnType<typeof import('./config.mjs').loadConfig>} config
 * @param {import('node:http').IncomingMessage | string} ipOrReq
 * @param {number} [nowMs]
 */
export function verifyGatePin(pin, config, ipOrReq, nowMs = Date.now()) {
  if (!isGateConfigured(config)) {
    return { ok: false, status: 503, error: 'Admin gate is not configured on the server.' };
  }
  const ip = typeof ipOrReq === 'string' ? ipOrReq : getClientIp(ipOrReq);
  const recent = (failuresByIp.get(ip) ?? []).filter((t) => nowMs - t < WINDOW_MS);
  if (recent.length >= MAX_WRONG_ATTEMPTS) {
    failuresByIp.set(ip, recent);
    return { ok: false, status: 429, error: 'Too many wrong attempts. Try again in 15 minutes.' };
  }

  const candidate = String(pin ?? '').trim();
  if (!/^\d{6}$/.test(candidate)) {
    recent.push(nowMs);
    failuresByIp.set(ip, recent);
    return { ok: false, status: 400, error: 'Enter a valid 6-digit code.' };
  }

  const matches = safeEqual(sha256Hex(candidate), sha256Hex(config.adminGate.pin));
  if (!matches) {
    recent.push(nowMs);
    failuresByIp.set(ip, recent);
    return { ok: false, status: 401, error: 'Incorrect code.' };
  }

  failuresByIp.delete(ip);
  return { ok: true, status: 200 };
}

/**
 * Serverless-safe PIN verifier backed by MongoDB (persists 5-attempt lockout across Vercel cold starts).
 * Falls back to in-memory `verifyGatePin` when `db` is unavailable.
 * @param {string} pin
 * @param {ReturnType<typeof import('./config.mjs').loadConfig>} config
 * @param {import('node:http').IncomingMessage | string} ipOrReq
 * @param {import('mongodb').Db | null} db
 * @param {number} [nowMs]
 */
export async function verifyGatePinWithDb(pin, config, ipOrReq, db, nowMs = Date.now()) {
  if (!db) return verifyGatePin(pin, config, ipOrReq, nowMs);
  if (!isGateConfigured(config)) {
    return { ok: false, status: 503, error: 'Admin gate is not configured on the server.' };
  }
  const ip = typeof ipOrReq === 'string' ? ipOrReq : getClientIp(ipOrReq);
  const col = db.collection('admin_gate_attempts');
  const cutoff = nowMs - WINDOW_MS;
  const doc = await col.findOne({ _id: ip });
  const recent = (Array.isArray(doc?.attempts) ? doc.attempts : []).filter((t) => typeof t === 'number' && t > cutoff);

  if (recent.length >= MAX_WRONG_ATTEMPTS) {
    return { ok: false, status: 429, error: 'Too many wrong attempts. Try again in 15 minutes.' };
  }

  const recordFailure = async () => {
    recent.push(nowMs);
    await col.updateOne(
      { _id: ip },
      { $set: { attempts: recent, expiresAt: new Date(nowMs + WINDOW_MS) } },
      { upsert: true },
    );
  };

  const candidate = String(pin ?? '').trim();
  if (!/^\d{6}$/.test(candidate)) {
    await recordFailure();
    return { ok: false, status: 400, error: 'Enter a valid 6-digit code.' };
  }

  const matches = safeEqual(sha256Hex(candidate), sha256Hex(config.adminGate.pin));
  if (!matches) {
    await recordFailure();
    return { ok: false, status: 401, error: 'Incorrect code.' };
  }

  await col.deleteOne({ _id: ip });
  return { ok: true, status: 200 };
}

/**
 * Generates an HMAC-signed Set-Cookie header valid for 4 hours.
 * @param {ReturnType<typeof import('./config.mjs').loadConfig>} config
 * @param {number} [nowMs]
 */
export function issueGateCookie(config, nowMs = Date.now()) {
  const expiresAt = nowMs + GATE_TTL_MS;
  const payload = String(expiresAt);
  const sig = signPayload(payload, config.adminGate.secret);
  const secure = config.nodeEnv === 'production' ? '; Secure' : '';
  return `${COOKIE_NAME}=${payload}.${sig}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(GATE_TTL_MS / 1000)}${secure}`;
}

/** Returns a cookie-clearing header to lock /admin immediately. */
export function clearGateCookie() {
  return `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
}

/**
 * Verifies whether the incoming request carries a valid, unexpired admin-gate cookie.
 * @param {import('node:http').IncomingMessage} req
 * @param {ReturnType<typeof import('./config.mjs').loadConfig>} config
 * @param {number} [nowMs]
 */
export function hasValidGateCookie(req, config, nowMs = Date.now()) {
  if (!isGateConfigured(config)) return false;
  const cookies = parseCookies(req.headers?.cookie);
  const token = cookies[COOKIE_NAME];
  if (!token) return false;
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  if (!/^\d+$/.test(payload) || !/^[0-9a-f]{64}$/i.test(sig)) return false;
  const expiresAt = Number(payload);
  if (!Number.isFinite(expiresAt) || nowMs >= expiresAt) return false;
  const expected = signPayload(payload, config.adminGate.secret);
  return safeEqual(sig, expected);
}
