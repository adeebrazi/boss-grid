// Firebase Auth JWT verification (pure Node crypto — zero `firebase-admin` / service-account JSON needed)
// + safe MongoDB profile auto-linking for returning Supabase users/sellers/admins.
// Follows Firebase's official ID token verification spec:
//   - RS256 signature verified against Google's official x509 certs (cached per Cache-Control max-age)
//   - Validates alg, kid, aud, iss, exp, iat, auth_time (server-side 14-day max session), and sub
//   - Auto-links existing MongoDB profiles strictly when email_verified === true and firebaseUid is null
import { createVerify, randomUUID } from 'node:crypto';
import { resolveEffectiveRole } from './auth.mjs';

const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let certCache = { certs: /** @type {Record<string, string>} */ ({}), expiresAtMs: 0 };

function base64UrlDecode(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(str.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

async function fetchGoogleCerts(fetchImpl = fetch, nowMs = Date.now()) {
  if (certCache.expiresAtMs > nowMs && Object.keys(certCache.certs).length > 0) {
    return certCache.certs;
  }
  const res = await fetchImpl(CERTS_URL);
  if (!res.ok) throw new Error('Could not fetch Firebase signing certificates.');
  const cc = res.headers.get('cache-control') ?? '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const ttlSec = maxAgeMatch ? Math.min(Math.max(Number(maxAgeMatch[1]), 60), 86400) : 3600;
  const certs = /** @type {Record<string, string>} */ (await res.json());
  certCache = { certs, expiresAtMs: nowMs + ttlSec * 1000 };
  return certs;
}

/**
 * Pure verifier for Firebase ID token (JWT). Exported for unit testing with synthetic keys.
 * @param {string} token
 * @param {{ projectId: string, certs?: Record<string, string>, fetchImpl?: typeof fetch, nowMs?: number, maxDays?: number }} opts
 */
export async function verifyFirebaseIdToken(token, opts) {
  if (!opts.projectId) throw new Error('FIREBASE_PROJECT_ID is required.');
  if (typeof token !== 'string') throw new Error('Token must be a string.');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed JWT.');
  const [headerB64, payloadB64, sigB64] = parts;

  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8'));
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8'));
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') {
    throw new Error('Invalid JWT header.');
  }

  const nowMs = opts.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const certs = opts.certs ?? (await fetchGoogleCerts(opts.fetchImpl, nowMs));
  const pem = certs[header.kid];
  if (!pem) throw new Error('Unknown JWT signing key.');

  const verifier = createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(pem, base64UrlDecode(sigB64))) {
    throw new Error('Invalid JWT signature.');
  }

  const expectedIss = `https://securetoken.google.com/${opts.projectId}`;
  if (payload.aud !== opts.projectId) throw new Error('Invalid JWT audience.');
  if (payload.iss !== expectedIss) throw new Error('Invalid JWT issuer.');
  if (typeof payload.sub !== 'string' || !payload.sub || payload.sub.length > 128) throw new Error('Invalid JWT subject.');
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) throw new Error('JWT expired.');
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) throw new Error('Invalid JWT iat.');
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : payload.iat;
  if (authTime > nowSec + 60) throw new Error('Invalid JWT auth_time.');
  const maxDays = opts.maxDays ?? 14;
  if (nowSec - authTime > maxDays * 86_400) throw new Error('Session exceeded maximum age.');

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '',
    emailVerified: payload.email_verified === true,
    name: typeof payload.name === 'string' ? payload.name.trim() : '',
    authTime,
    exp: payload.exp,
  };
}

/**
 * Extracts Bearer token from Authorization header.
 * @param {import('node:http').IncomingMessage} req
 */
function extractBearer(req) {
  const raw = req.headers?.authorization;
  if (typeof raw !== 'string' || !raw.startsWith('Bearer ')) return null;
  const token = raw.slice(7).trim();
  return token.length > 20 ? token : null;
}

/**
 * Links or creates a MongoDB `profiles` doc for a verified Firebase principal.
 * NEVER auto-links an unverified email (prevents account takeover of existing seller/admin emails).
 * @param {import('mongodb').Db} db
 * @param {{ uid: string, email: string, emailVerified: boolean, name: string, ownerEmails: readonly string[] }} decoded
 */
export async function resolveOrLinkProfile(db, decoded) {
  const profiles = db.collection('profiles');
  const email = String(decoded.email ?? '').trim().toLowerCase();
  const now = new Date();

  let profile = await profiles.findOne({ firebaseUid: decoded.uid });

  // Safe auto-link for migrated Supabase profiles: ONLY when email is verified and unbound.
  // Never create a duplicate buyer profile if an unlinked migrated profile already holds this email.
  if (!profile && email) {
    const unlinked = await profiles.findOne({ email, firebaseUid: null }, { projection: { name: 1 } });
    if (unlinked) {
      if (decoded.emailVerified !== true) {
        throw Object.assign(new Error('Please verify your email before signing in.'), { status: 403 });
      }
      profile = await profiles.findOneAndUpdate(
        { email, firebaseUid: null },
        {
          $set: {
            firebaseUid: decoded.uid,
            emailVerified: true,
            lastLoginAt: now,
            updatedAt: now,
            ...(!unlinked.name && decoded.name ? { name: decoded.name } : {}),
          },
        },
        { returnDocument: 'after' },
      );
    }
  }

  // Brand-new user: create a fresh buyer profile.
  if (!profile) {
    const legacyId = randomUUID();
    const doc = {
      legacyId,
      firebaseUid: decoded.uid,
      email,
      emailVerified: decoded.emailVerified === true,
      name: decoded.name || '',
      role: 'member',
      isLegacySuperAdmin: false,
      sellerCode: null,
      sellerName: null,
      avatar: null,
      avatarUrl: null,
      buyerBlocked: false,
      createdAt: now,
      lastLoginAt: now,
      updatedAt: now,
    };
    await profiles.insertOne(doc);
    profile = doc;
  } else {
    await profiles.updateOne(
      { firebaseUid: decoded.uid },
      { $set: { emailVerified: decoded.emailVerified === true, lastLoginAt: now, updatedAt: now } },
    );
  }

  const effectiveRole = resolveEffectiveRole(
    {
      email: profile.email || email,
      emailVerified: decoded.emailVerified === true,
      storedRole: profile.role,
    },
    decoded.ownerEmails,
  );

  return {
    id: profile.legacyId ?? decoded.uid,
    firebaseUid: decoded.uid,
    email: profile.email || email,
    emailVerified: decoded.emailVerified === true,
    name: profile.name || decoded.name || '',
    displayName: profile.displayName ?? null,
    sellerCode: profile.sellerCode ?? null,
    sellerName: profile.sellerName ?? null,
    avatarUrl: profile.avatarUrl ?? null,
    storedRole: profile.role ?? 'member',
    role: effectiveRole,
  };
}

/**
 * Creates a fail-closed `verifySession(req)` adapter for `createApp()`.
 * @param {{ projectId: string, db: import('mongodb').Db, ownerEmails: readonly string[], maxDays?: number }} opts
 */
export function createFirebaseSessionVerifier(opts) {
  if (!opts.projectId || !opts.db) {
    return async () => null;
  }
  return async (req) => {
    const token = extractBearer(req);
    if (!token) return null;
    try {
      const decoded = await verifyFirebaseIdToken(token, { projectId: opts.projectId, maxDays: opts.maxDays ?? 14 });
      const profile = await resolveOrLinkProfile(opts.db, {
        uid: decoded.uid,
        email: decoded.email,
        emailVerified: decoded.emailVerified,
        name: decoded.name,
        ownerEmails: opts.ownerEmails,
      });
      return {
        user: {
          id: profile.id,
          email: profile.email,
          emailVerified: profile.emailVerified,
          storedRole: profile.storedRole,
          name: profile.name,
          displayName: profile.displayName,
          sellerCode: profile.sellerCode,
          sellerName: profile.sellerName,
          avatarUrl: profile.avatarUrl,
        },
        session: { issuedAt: decoded.authTime * 1000, expiresAt: decoded.exp * 1000 },
      };
    } catch {
      return null;
    }
  };
}
