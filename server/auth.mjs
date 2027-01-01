// Fail-closed authentication & RBAC primitives for the Node backend.
// Enforces server-side session expiry (14d default) and verified-email requirement before staff/owner elevation.

export const ROLES = Object.freeze(['visitor', 'member', 'buyer', 'seller', 'trader', 'admin', 'super_admin']);
export const STAFF_ROLES = new Set(['admin', 'super_admin']);
export const SELLING_ROLES = new Set(['seller', 'trader']);
export const ADMIN_EMAIL_DOMAIN = '@bossgrid.in';

/** @param {string} email */
export const isAdminDomainEmail = (email) => String(email ?? '').trim().toLowerCase().endsWith(ADMIN_EMAIL_DOMAIN);

/**
 * Resolves effective role strictly on the server.
 * Admin and super_admin ALWAYS require BOTH emailVerified === true AND an @bossgrid.in email.
 * @param {{ email?: string, emailVerified?: boolean, storedRole?: string } | null} user
 * @param {readonly string[]} ownerEmails
 */
export function resolveEffectiveRole(user, ownerEmails = []) {
  if (!user) return 'visitor';
  const email = String(user.email ?? '').trim().toLowerCase();
  const hasAdminDomain = isAdminDomainEmail(email);
  const owners = new Set(ownerEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));
  if (email && user.emailVerified === true && hasAdminDomain && owners.has(email)) return 'super_admin';
  const stored = String(user.storedRole ?? 'member');
  if (!ROLES.includes(stored) || stored === 'visitor' || stored === 'super_admin') return 'member';
  if (stored === 'admin' && (user.emailVerified !== true || !hasAdminDomain)) return 'member';
  return stored;
}

/**
 * Checks whether a session is still within server-enforced TTL.
 * Unlike the legacy frontend shortcut, expiry is enforced here on the server.
 * @param {{ issuedAt?: string | number | Date, expiresAt?: string | number | Date } | null} session
 * @param {number} maxDays
 * @param {number} [nowMs]
 */
export function isSessionActive(session, maxDays = 14, nowMs = Date.now()) {
  if (!session) return false;
  const issuedMs = session.issuedAt ? new Date(session.issuedAt).getTime() : NaN;
  const expiresMs = session.expiresAt ? new Date(session.expiresAt).getTime() : NaN;
  if (!Number.isFinite(issuedMs) || issuedMs > nowMs + 60_000) return false;
  if (nowMs - issuedMs > maxDays * 86_400_000) return false;
  if (Number.isFinite(expiresMs) && nowMs >= expiresMs) return false;
  return true;
}

/**
 * Checks whether an authenticated principal satisfies route role requirements.
 * @param {{ role: string, emailVerified?: boolean } | null} principal
 * @param {readonly string[]} allowedRoles
 * @param {{ requireEmailVerified?: boolean }} [opts]
 */
export function authorize(principal, allowedRoles, opts = {}) {
  if (allowedRoles.includes('visitor')) return { ok: true, status: 200 };
  if (!principal || principal.role === 'visitor') {
    return { ok: false, status: 401, error: 'Authentication required.' };
  }
  if (opts.requireEmailVerified && principal.emailVerified !== true) {
    return { ok: false, status: 403, error: 'Verify your email address first.' };
  }
  if (!allowedRoles.includes(principal.role)) {
    return { ok: false, status: 403, error: 'Insufficient permissions.' };
  }
  return { ok: true, status: 200 };
}

/**
 * Fail-closed Turnstile verification contract.
 * Never skips or fakes success when secret key is missing.
 * @param {{ token?: string, remoteIp?: string }} input
 * @param {{ turnstileSecret?: string, fetchImpl?: typeof fetch }} deps
 */
export async function verifyTurnstile(input, deps = {}) {
  if (!deps.turnstileSecret) {
    return { ok: false, status: 503, error: 'Human verification is not configured.' };
  }
  if (!input?.token || typeof input.token !== 'string' || input.token.length < 10) {
    return { ok: false, status: 400, error: 'Complete the human verification check.' };
  }
  if (!deps.fetchImpl) {
    return { ok: false, status: 503, error: 'Verification transport is not wired yet.' };
  }
  const body = new URLSearchParams({ secret: deps.turnstileSecret, response: input.token });
  if (input.remoteIp) body.set('remoteip', input.remoteIp);
  const res = await deps.fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body,
  });
  if (!res.ok) return { ok: false, status: 502, error: 'Could not verify human check.' };
  const data = /** @type {{ success?: boolean }} */ (await res.json());
  return data.success === true
    ? { ok: true, status: 200 }
    : { ok: false, status: 403, error: 'Human verification failed.' };
}

/**
 * Default session verifier that always fails closed until the real auth adapter is wired.
 */
export async function failClosedSessionVerifier() {
  return null;
}
