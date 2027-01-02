// @vitest-environment node
// Synthetic-data test suite for the isolated MongoDB + Cloudinary migration foundation.
// Does not touch real exports, source images, credentials, or external services.
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateKeyPairSync, randomBytes, sign as cryptoSign } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { clearGateCookie, hasValidGateCookie, issueGateCookie, verifyGatePin } from './adminGate.mjs';
import { createApp } from './app.mjs';
import { authorize, isSessionActive, resolveEffectiveRole, verifyTurnstile } from './auth.mjs';
import { buildAssetSpec, buildPublicImageUrl, buildSignedReadSpec, signCloudinaryParams, validateJpegUpload } from './cloudinary.mjs';
import { loadConfig, readinessSummary } from './config.mjs';
import { decryptField, encryptField, safeEqual, sha256BytesHex, sha256Hex } from './crypto.mjs';
import { buildReceiptEmail, sendOrderReceipt } from './email.mjs';
import { createRpcHandlers } from './rpc.mjs';
import { API_ROUTE_MAPPINGS, COLLECTION_MAPPINGS, PERMISSION_MATRIX } from './mappings.mjs';
import { verifyFirebaseIdToken } from './firebaseAuth.mjs';
import { buildMigrationPlan } from './migrate/plan.mjs';
import { createInMemoryPublicRepository } from './repositories/interfaces.mjs';
import { createMongoPublicRepository, PUBLIC_PROJECTIONS } from './repositories/mongoPublicRepo.mjs';
import { getCatalogue, getClans, getSellers } from './services/publicReads.mjs';

const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const KEY_V1 = randomBytes(32).toString('base64');
const KEY_V2 = randomBytes(32).toString('base64');

describe('crypto (AES-256-GCM versioned field encryption)', () => {
  it('round-trips plaintext across key versions and detects tampering', () => {
    const enc = encryptField('#2PYLQGR', KEY_V1, 'v1');
    expect(enc.startsWith('v1:')).toBe(true);
    expect(enc).not.toContain('#2PYLQGR');
    expect(decryptField(enc, { v1: KEY_V1, v2: KEY_V2 })).toBe('#2PYLQGR');

    // Different IV per encryption
    expect(encryptField('#2PYLQGR', KEY_V1, 'v1')).not.toBe(enc);

    // Tampered ciphertext fails authentication
    const [ver, iv, tag, data] = enc.split(':');
    const tampered = Buffer.from(data, 'base64');
    tampered[0] ^= 0xff;
    expect(() => decryptField(`${ver}:${iv}:${tag}:${tampered.toString('base64')}`, { v1: KEY_V1 })).toThrow();

    // Missing key or wrong length fails closed
    expect(() => decryptField(enc, { v2: KEY_V2 })).toThrow(/Missing encryption key/);
    expect(() => encryptField('secret', '')).toThrow(/required/);
    expect(() => encryptField('secret', Buffer.from('short').toString('base64'))).toThrow(/32 bytes/);
  });

  it('provides deterministic SHA-256 and constant-time equality', () => {
    const h = sha256Hex('#2PYLQGR');
    expect(h).toHaveLength(64);
    expect(safeEqual(h, sha256Hex('#2PYLQGR'))).toBe(true);
    expect(safeEqual(h, sha256Hex('#OTHER'))).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('auth & RBAC (fail-closed)', () => {
  it('never elevates unverified or non-@bossgrid.in emails to admin or super_admin', () => {
    expect(resolveEffectiveRole(null, ['owner@bossgrid.in'])).toBe('visitor');
    expect(resolveEffectiveRole({ email: 'owner@bossgrid.in', emailVerified: false, storedRole: 'admin' }, ['owner@bossgrid.in'])).toBe('member');
    expect(resolveEffectiveRole({ email: 'owner@gmail.com', emailVerified: true, storedRole: 'admin' }, ['owner@gmail.com'])).toBe('member');
    expect(resolveEffectiveRole({ email: 'owner@bossgrid.in', emailVerified: true, storedRole: 'member' }, ['owner@bossgrid.in'])).toBe('super_admin');
    expect(resolveEffectiveRole({ email: 'admin@bossgrid.in', emailVerified: true, storedRole: 'admin' }, ['owner@bossgrid.in'])).toBe('admin');
    expect(resolveEffectiveRole({ email: 'spoof@bossgrid.in', emailVerified: true, storedRole: 'super_admin' }, ['owner@bossgrid.in'])).toBe('member');
  });

  it('enforces server-side 14-day session TTL and expiry', () => {
    const now = Date.parse('2026-12-31T00:00:00Z');
    expect(isSessionActive({ issuedAt: new Date(now - 5 * 86_400_000) }, 14, now)).toBe(true);
    expect(isSessionActive({ issuedAt: new Date(now - 15 * 86_400_000) }, 14, now)).toBe(false);
    expect(isSessionActive({ issuedAt: new Date(now - 1000), expiresAt: new Date(now - 1) }, 14, now)).toBe(false);
    expect(isSessionActive({ issuedAt: new Date(now + 120_000) }, 14, now)).toBe(false);
    expect(isSessionActive(null, 14, now)).toBe(false);
  });

  it('authorizes strictly and fails closed on Turnstile without secret', async () => {
    expect(authorize(null, ['visitor']).ok).toBe(true);
    expect(authorize(null, ['buyer']).status).toBe(401);
    expect(authorize({ role: 'buyer', emailVerified: false }, ['buyer'], { requireEmailVerified: true }).status).toBe(403);
    expect(authorize({ role: 'seller', emailVerified: true }, ['admin']).status).toBe(403);
    expect(authorize({ role: 'super_admin', emailVerified: true }, ['super_admin'], { requireEmailVerified: true }).ok).toBe(true);

    expect((await verifyTurnstile({ token: '0123456789abcdef' }, {})).status).toBe(503);
    expect((await verifyTurnstile({ token: 'short' }, { turnstileSecret: 'sec' })).status).toBe(400);
    const ok = await verifyTurnstile(
      { token: '0123456789abcdef' },
      { turnstileSecret: 'sec', fetchImpl: async () => new Response(JSON.stringify({ success: true })) },
    );
    expect(ok.ok).toBe(true);
    const fail = await verifyTurnstile(
      { token: '0123456789abcdef' },
      { turnstileSecret: 'sec', fetchImpl: async () => new Response(JSON.stringify({ success: false })) },
    );
    expect(fail.status).toBe(403);
  });
});

describe('cloudinary media contract', () => {
  it('validates JPEG magic bytes and bucket size caps', () => {
    expect(validateJpegUpload(VALID_JPEG, 'public').ok).toBe(true);
    expect(validateJpegUpload(Buffer.from('PNG-NOT-JPEG'), 'public').status).toBe(415);
    expect(validateJpegUpload(Buffer.alloc(1024 * 1024 + 1, 0xff), 'avatars').status).toBe(413);
    expect(validateJpegUpload(Buffer.alloc(0), 'chat').status).toBe(400);
  });

  it('keeps originals and chat authenticated while public and avatars use upload', () => {
    const pub = buildAssetSpec('public', `${UUID_1}.jpg`, { folderPrefix: 'test' });
    expect(pub).toMatchObject({ publicId: `test/public/${UUID_1}`, deliveryType: 'upload', requiresAuthRead: false });

    const orig = buildAssetSpec('originals', UUID_1, { folderPrefix: 'test', ownerId: UUID_2 });
    expect(orig).toMatchObject({ publicId: `test/originals/${UUID_2}/${UUID_1}`, deliveryType: 'authenticated', requiresAuthRead: true });

    const chat = buildAssetSpec('chat', UUID_3, { folderPrefix: 'test' });
    expect(chat.deliveryType).toBe('authenticated');

    expect(() => buildAssetSpec('public', '../escape.jpg')).toThrow(/UUID/);
    expect(() => buildAssetSpec('originals', UUID_1)).toThrow(/ownerId/);
  });

  it('signs parameters deterministically and caps signed read TTL at 900s', () => {
    const s1 = signCloudinaryParams({ timestamp: 1000, folder: 'test/public', api_key: 'ignored' }, 'test-secret');
    const s2 = signCloudinaryParams({ folder: 'test/public', timestamp: 1000, file: 'ignored' }, 'test-secret');
    expect(s1).toBe(s2);
    expect(s1).toHaveLength(40);

    const spec = buildAssetSpec('chat', UUID_3, { folderPrefix: 'test' });
    const signed = buildSignedReadSpec(spec, { cloudName: 'demo', apiSecret: 'test-secret', ttlSeconds: 99999, nowSeconds: 1000 });
    expect(signed.expiresAt).toBe(1900);
    expect(signed.transformation).toBeNull();

    // Public URL builder strictly rejects private buckets and supports relative fallback + Cloudinary transform
    expect(buildPublicImageUrl('public', UUID_1)).toBe(`/img/${UUID_1}.jpg`);
    expect(buildPublicImageUrl('public', UUID_1, { small: true })).toBe(`/img/${UUID_1}.jpg?small`);
    expect(buildPublicImageUrl('public', UUID_1, { cloudName: 'demo', folderPrefix: 'bg', small: true }))
      .toBe(`https://res.cloudinary.com/demo/image/upload/w_640,f_webp,q_75/bg/public/${UUID_1}.jpg`);
    expect(buildPublicImageUrl('avatars', UUID_3, { cloudName: 'demo', folderPrefix: 'bg' }))
      .toBe(`https://res.cloudinary.com/demo/image/upload/bg/avatars/${UUID_3}.jpg`);
    expect(() => buildPublicImageUrl('originals' as 'public', UUID_1, { cloudName: 'demo' })).toThrow(/Refusing/);
    expect(() => buildPublicImageUrl('chat' as 'public', UUID_3, { cloudName: 'demo' })).toThrow(/Refusing/);
  });

  it('uses locale-independent ASCII sort when signing parameters and strips wildcard CORS', () => {
    const a = signCloudinaryParams({ Z: 1, a: 2, _b: 3 }, 'sec');
    const b = signCloudinaryParams({ _b: 3, Z: 1, a: 2 }, 'sec');
    expect(a).toBe(b);
    expect(loadConfig({ CORS_ORIGINS: '*,http://ok.test' }).corsOrigins).toEqual(['http://ok.test']);
  });
});

describe('mappings completeness', () => {
  it('maps all 27 tables, 6 views, role matrix, and fail-closed planned endpoints', () => {
    expect(COLLECTION_MAPPINGS.length).toBe(33);
    expect(Object.keys(PERMISSION_MATRIX)).toEqual(['visitor', 'member', 'buyer', 'seller', 'trader', 'admin', 'super_admin']);
    expect(API_ROUTE_MAPPINGS.length).toBeGreaterThanOrEqual(70);
    const implemented = API_ROUTE_MAPPINGS.filter((r) => r.status === 'implemented_behind_repo').map((r) => `${r.method} ${r.path}`);
    expect(implemented).toEqual(['GET /api/v1/catalogue', 'GET /api/v1/clans', 'GET /api/v1/sellers', 'GET /api/v1/auth/me']);
    expect(API_ROUTE_MAPPINGS.filter((r) => r.status !== 'implemented_behind_repo').every((r) => r.status === 'planned')).toBe(true);
    expect(API_ROUTE_MAPPINGS.filter((r) => /rpc:(old_avatar|chat_photo|email_claim)\b/.test(r.legacySource)).length).toBe(3);
  });
});

describe('isolated HTTP server (fail-closed)', () => {
  let baseUrl = '';
  const server = createApp({
    config: loadConfig({ CORS_ORIGINS: 'http://allowed.test', OWNER_EMAILS: 'owner@bossgrid.in' }),
    verifySession: async (req) => {
      const auth = req.headers.authorization;
      if (auth === 'Bearer buyer') return { user: { id: UUID_1, email: 'b@synthetic.test', emailVerified: true, storedRole: 'buyer' }, session: { issuedAt: Date.now() } };
      if (auth === 'Bearer unverified-owner') return { user: { id: UUID_2, email: 'owner@bossgrid.in', emailVerified: false, storedRole: 'buyer' }, session: { issuedAt: Date.now() } };
      if (auth === 'Bearer owner') return { user: { id: UUID_2, email: 'owner@bossgrid.in', emailVerified: true, storedRole: 'buyer' }, session: { issuedAt: Date.now() } };
      if (auth === 'Bearer expired') return { user: { id: UUID_1, email: 'b@synthetic.test', emailVerified: true, storedRole: 'buyer' }, session: { issuedAt: Date.now() - 20 * 86_400_000 } };
      return null;
    },
  });

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('serves redacted /health with strict security headers and blocks unknown origins', async () => {
    const res = await fetch(`${baseUrl}/health`, { headers: { Origin: 'http://allowed.test' } });
    expect(res.status).toBe(200);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('access-control-allow-origin')).toBe('http://allowed.test');
    const body = (await res.json()) as { ok: boolean; services: ReturnType<typeof readinessSummary> };
    expect(body.ok).toBe(true);
    expect(body.services.mongodbConfigured).toBe(false);
    expect(JSON.stringify(body)).not.toContain('mongodb://');

    const badOrigin = await fetch(`${baseUrl}/health`, { headers: { Origin: 'http://evil.test' } });
    expect(badOrigin.status).toBe(403);
  });

  it('fails closed with 401/403 before 501 on protected and internal endpoints', async () => {
    expect((await fetch(`${baseUrl}/api/v1/catalogue`)).status).toBe(503); // fails closed when repo not wired
    expect((await fetch(`${baseUrl}/api/v1/listings/mine`)).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/v1/listings/mine`, { headers: { Authorization: 'Bearer expired' } })).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/v1/admin/admins`, { method: 'POST', headers: { Authorization: 'Bearer buyer' } })).status).toBe(403);
    expect((await fetch(`${baseUrl}/api/v1/admin/admins`, { method: 'POST', headers: { Authorization: 'Bearer unverified-owner' } })).status).toBe(403);
    expect((await fetch(`${baseUrl}/api/v1/admin/admins`, { method: 'POST', headers: { Authorization: 'Bearer owner' } })).status).toBe(501);
    expect((await fetch(`${baseUrl}/internal/jobs/emails/claim`, { method: 'POST' })).status).toBe(401);
    expect((await fetch(`${baseUrl}/api/v1/catalogue`, { method: 'DELETE' })).status).toBe(405);
    expect((await fetch(`${baseUrl}/api/v1/media/originals/..%2fsecret`)).status).toBe(400);
    expect((await fetch(`${baseUrl}/no-such-route`)).status).toBe(404);
  });
});

describe('dry-run migration planner (synthetic temp fixtures)', () => {
  it('validates synthetic exports and media without modifying source files', () => {
    const root = mkdtempSync(join(tmpdir(), 'bg-migrate-test-'));
    try {
      const snap = join(root, 'snap');
      const media = join(root, 'media');
      mkdirSync(join(media, 'avatars'), { recursive: true });
      mkdirSync(snap, { recursive: true });

      writeFileSync(join(media, `${UUID_1}.jpg`), VALID_JPEG);
      writeFileSync(join(media, `${UUID_2}.jpg`), Buffer.from('not-a-jpeg'));
      writeFileSync(join(media, 'avatars', `${UUID_3}.jpg`), VALID_JPEG);

      writeFileSync(join(snap, 'sellers.json'), JSON.stringify([
        { code: 'STEST01', name: 'demo_seller', registered: true, since: '2026-01-01', listed: 1, live: 1, sold: 0, avatar: UUID_3 },
      ]));
      writeFileSync(join(snap, 'catalogue.json'), JSON.stringify([
        { reference: 'BG-0001', token: 'BGTEST1', townHall: 16, xp: 200, warStars: 1000, screenshots: [`${UUID_1}.jpg`, `${UUID_2}.jpg`, 'missing-file.jpg'], seller: 'STEST01' },
        { reference: 'BG-0002', token: 'BGTEST1', townHall: 15, xp: 150, screenshots: [] }, // duplicate token
      ]));
      writeFileSync(join(snap, 'clan_catalogue.json'), JSON.stringify([
        { id: 1, token: 'BGCLAN1', level: 12, league: 'Crystal I', members: 30, screenshots: [`${UUID_1}.jpg`] },
      ]));
      writeFileSync(join(snap, 'catalogue_waiting.json'), '[]');
      writeFileSync(join(snap, 'clans.json'), '[]');

      const plan = buildMigrationPlan({ snapshotDir: snap, mediaDir: media, folderPrefix: 'synth' });
      expect(plan.mode).toBe('dry-run');
      expect(plan.planSummary.sellers).toBe(1);
      expect(plan.planSummary.listings).toBe(2); // dup skipped
      expect(plan.planSummary.mediaValid).toBe(2); // UUID_1 + UUID_3
      expect(plan.planSummary.mediaInvalidOrMissing).toBe(2); // UUID_2 bad jpeg + missing
      expect(plan.planSummary.errorCount).toBe(3); // dup token + bad jpeg + missing
      const validShot = plan.media.find((m) => m.ok && m.name === `${UUID_1}.jpg`);
      expect(validShot?.sha256).toBe(sha256BytesHex(VALID_JPEG));
      expect(plan.documents.listings[0].expectedPrice).toBeNull();
      expect(plan.documents.listings[0].tagEnc).toBeNull();
      expect(plan.documents.listings[0].status).toBe('needs_private_reentry');
      expect(plan.warnings.length).toBeGreaterThan(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('public-read vertical slice (SQL parity & privacy boundaries)', () => {
  const SHOT_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const SHOT_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const SHOT_PENDING = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const SHOT_CLAN = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const AVATAR_A = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

  const makeRepo = () => createInMemoryPublicRepository({
    ownerEmails: ['owner@synthetic.test'],
    profiles: [
      { id: UUID_1, role: 'seller', email: 'seller1@synthetic.test', emailVerified: true, sellerCode: 'SAAA111', sellerName: 'alpha_seller', avatar: AVATAR_A },
      { id: UUID_2, role: 'admin', email: 'admin@synthetic.test', emailVerified: true, sellerCode: 'SADM222', sellerName: null, avatar: null },
      { id: UUID_3, role: 'buyer', email: 'lurker@synthetic.test', emailVerified: true, sellerCode: 'SLRK333', sellerName: 'not_shown', avatar: null },
    ],
    sellerApplications: [{ userId: UUID_1, status: 'approved' }],
    listings: [
      // Live account with coverPhoto = 2 (should appear before photo 1), pending photo 3 excluded
      { id: 1, kind: 'account', sellerId: UUID_1, token: 'BGACC001', status: 'availability_confirmed', townHall: 17, xp: 240, warStars: 1800, items: ['barbarian_king'], coverPhoto: 2, evidenceOk: true, ownershipOk: true, expectedPrice: 10000, heroLevels: { barbarian_king: 95 }, gems: 1200, name: 'PRIVATE_IN_GAME_NAME', tagEnc: 'v1:SECRET', createdAt: '2026-11-01T10:00:00Z' },
      // Live account held by payment_received order -> HIDDEN from catalogue
      { id: 2, kind: 'account', sellerId: UUID_1, token: 'BGHELD02', status: 'listing_approved', townHall: 16, xp: 200, expectedPrice: 5000, createdAt: '2026-11-02T10:00:00Z' },
      // Live account with only an agreed order (not paid yet) -> STILL VISIBLE per 046-listed-until-paid.sql
      { id: 3, kind: 'account', sellerId: UUID_2, token: 'BGAGREED', status: 'listing_approved', townHall: 15, xp: 180, expectedPrice: 4000, createdAt: '2026-11-03T10:00:00Z' },
      // Waiting account (no approved photos, active status) -> counted in catalogue_waiting
      { id: 4, kind: 'account', sellerId: UUID_1, token: 'BGWAIT04', status: 'submitted', townHall: 17, xp: 150, createdAt: '2026-11-04T10:00:00Z' },
      // Withdrawn account with no approved photos -> NOT counted in catalogue_waiting
      { id: 5, kind: 'account', sellerId: UUID_1, token: 'BGWITH05', status: 'withdrawn', townHall: 17, xp: 120, createdAt: '2026-11-05T10:00:00Z' },
      // Live clan listing
      { id: 6, kind: 'clan', sellerId: UUID_2, token: 'BGCLAN06', status: 'availability_confirmed', clanLevel: 20, clanLeague: 'Master I', clanMembers: 42, notes: 'Active war clan', capitalHall: 10, warWins: 500, items: [], expectedPrice: 7000, name: 'SECRET_CLAN_NAME', tagEnc: 'v1:CLAN_SECRET', createdAt: '2026-11-06T10:00:00Z' },
    ],
    photos: [
      { id: 1, listingId: 1, status: 'approved', publicPath: `${SHOT_A}.jpg`, originalPath: `${UUID_1}/orig1.jpg` },
      { id: 2, listingId: 1, status: 'approved', publicPath: `${SHOT_B}.jpg`, originalPath: `${UUID_1}/orig2.jpg` },
      { id: 3, listingId: 1, status: 'pending', publicPath: `${SHOT_PENDING}.jpg`, originalPath: `${UUID_1}/orig3.jpg` },
      { id: 4, listingId: 2, status: 'approved', publicPath: `${SHOT_A}.jpg`, originalPath: `${UUID_1}/orig4.jpg` },
      { id: 5, listingId: 3, status: 'approved', publicPath: `${SHOT_A}.jpg`, originalPath: `${UUID_2}/orig5.jpg` },
      { id: 6, listingId: 4, status: 'pending', publicPath: `${SHOT_PENDING}.jpg`, originalPath: `${UUID_1}/orig6.jpg` },
      { id: 7, listingId: 6, status: 'approved', publicPath: `${SHOT_CLAN}.jpg`, originalPath: `${UUID_2}/orig7.jpg` },
    ],
    orders: [
      { id: 10, listingId: 2, sellerId: UUID_1, status: 'payment_received' },
      { id: 11, listingId: 3, sellerId: UUID_2, status: 'agreed' },
      { id: 12, listingId: 5, sellerId: UUID_1, status: 'completed' },
    ],
    ratings: [
      { sellerId: UUID_1, stars: 5 },
      { sellerId: UUID_1, stars: 4 },
    ],
    teamClans: [
      { id: 90, name: 'Team Clan Low', level: 10, league: 'Gold I', members: 20, note: 'Low', price: 9999 },
      { id: 91, name: 'Team Clan High', level: 22, league: 'Champion I', members: 48, note: 'High', price: 25000 },
    ],
  });

  it('enforces price privacy, cover order, held-order exclusion, waiting counts, and zero PII leaks', async () => {
    const repo = makeRepo();
    const mediaOpts = { cloudName: 'synthcloud', folderPrefix: 'bg' };

    const anon = await getCatalogue(repo, { principal: null, mediaOpts });
    expect(anon.profiles.map((p) => p.token)).toEqual(['BGACC001', 'BGAGREED']);
    expect(anon.profiles[0]).toMatchObject({
      reference: 'BG-0001',
      price: null,
      available: true,
      seller: 'SAAA111',
      checks: { sellerRegistration: true, evidenceReview: true, ownership: true },
    });
    expect(anon.profiles[0].screenshots).toEqual([
      `https://res.cloudinary.com/synthcloud/image/upload/bg/public/${SHOT_B}.jpg`, // coverPhoto first
      `https://res.cloudinary.com/synthcloud/image/upload/bg/public/${SHOT_A}.jpg`,
    ]);
    expect(anon.waiting).toEqual({ '17': 1 }); // listing 4 only; withdrawn listing 5 excluded
    const anonJson = JSON.stringify(anon);
    for (const forbidden of ['PRIVATE_IN_GAME_NAME', 'v1:SECRET', 'orig1.jpg', 'expectedPrice', 'sellerId', 'seller1@synthetic.test']) {
      expect(anonJson).not.toContain(forbidden);
    }

    const authed = await getCatalogue(repo, { principal: { id: UUID_3, role: 'buyer' }, mediaOpts });
    expect(authed.profiles[0].price).toBe(13000); // Math.round(10000 * 1.3)
    expect(authed.profiles[1].price).toBe(5200); // Math.round(4000 * 1.3)
    expect(authed.profiles[1].checks.sellerRegistration).toBe(true); // admin auto-registered

    const clansAnon = await getClans(repo, { principal: null, mediaOpts });
    expect(clansAnon.listedClans).toHaveLength(1);
    expect(clansAnon.listedClans[0].price).toBeNull();
    expect(clansAnon.teamClans.map((c) => c.id)).toEqual([91, 90]); // level desc
    expect(JSON.stringify(clansAnon)).not.toContain('SECRET_CLAN_NAME');
    expect(JSON.stringify(clansAnon)).not.toContain('v1:CLAN_SECRET');
    expect(JSON.stringify(clansAnon.teamClans)).not.toContain('price');
    expect(JSON.stringify(clansAnon.teamClans)).not.toContain('25000');

    const clansAuth = await getClans(repo, { principal: { id: UUID_3, role: 'buyer' }, mediaOpts });
    expect(clansAuth.listedClans[0].price).toBe(9100); // Math.round(7000 * 1.3)

    const sellers = await getSellers(repo, { mediaOpts });
    expect(sellers.map((s) => s.code)).toEqual(['SAAA111', 'SADM222']); // buyer UUID_3 excluded; sold desc
    expect(sellers[0]).toMatchObject({
      code: 'SAAA111',
      registered: true,
      since: '2026-11-01',
      listed: 3, // listings 1, 2, 4 (withdrawn 5 excluded)
      live: 2, // listings 1, 2
      sold: 1, // order 12 completed
      rating: 4.5,
      ratings: 2,
      name: 'alpha_seller',
      avatar: `https://res.cloudinary.com/synthcloud/image/upload/bg/avatars/${AVATAR_A}.jpg`,
    });
    expect(JSON.stringify(sellers)).not.toContain('seller1@synthetic.test');
    expect(JSON.stringify(sellers)).not.toContain(UUID_1);
  });

  it('serves public reads over HTTP with optional auth (expired token falls back to visitor price: null)', async () => {
    const repo = makeRepo();
    const srv = createApp({
      config: loadConfig({ CLOUDINARY_CLOUD_NAME: 'synthcloud', CLOUDINARY_FOLDER_PREFIX: 'bg' }),
      publicRepo: repo,
      verifySession: async (req) => {
        if (req.headers.authorization === 'Bearer ok') {
          return { user: { id: UUID_3, email: 'b@synthetic.test', emailVerified: true, storedRole: 'buyer' }, session: { issuedAt: Date.now() } };
        }
        if (req.headers.authorization === 'Bearer expired') {
          return { user: { id: UUID_3, email: 'b@synthetic.test', emailVerified: true, storedRole: 'buyer' }, session: { issuedAt: Date.now() - 20 * 86_400_000 } };
        }
        return null;
      },
    });
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
    const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    try {
      const rAnon = await (await fetch(`${base}/api/v1/catalogue`)).json() as { profiles: { price: number | null }[] };
      expect(rAnon.profiles[0].price).toBeNull();

      const rExp = await (await fetch(`${base}/api/v1/catalogue`, { headers: { Authorization: 'Bearer expired' } })).json() as { profiles: { price: number | null }[] };
      expect(rExp.profiles[0].price).toBeNull();

      const rAuth = await (await fetch(`${base}/api/v1/catalogue`, { headers: { Authorization: 'Bearer ok' } })).json() as { profiles: { price: number | null }[] };
      expect(rAuth.profiles[0].price).toBe(13000);

      const rClans = await (await fetch(`${base}/api/v1/clans`)).json() as { listedClans: { price: number | null }[]; teamClans: unknown[] };
      expect(rClans.listedClans[0].price).toBeNull();
      expect(rClans.teamClans).toHaveLength(2);

      const rSellers = await (await fetch(`${base}/api/v1/sellers`)).json() as { code: string }[];
      expect(rSellers.map((s) => s.code)).toEqual(['SAAA111', 'SADM222']);

      // Privileged routes stay strictly fail-closed even when publicRepo is wired
      expect((await fetch(`${base}/api/v1/admin/admins`, { method: 'POST', headers: { Authorization: 'Bearer ok' } })).status).toBe(403);
      expect((await fetch(`${base}/api/v1/listings`, { method: 'POST' })).status).toBe(401);
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  it('excludes hidden/soft-deleted records, drops bad media/dates/ratings, blocks spoofed badges, and ignores malicious query params', async () => {
    const GOOD_SHOT = '12345678-1234-4123-8123-1234567890ab';
    const repo = createInMemoryPublicRepository({
      ownerEmails: ['owner@synthetic.test'],
      profiles: [
        // Unverified admin MUST NOT receive registered badge
        { id: UUID_1, role: 'admin', email: 'unverified-admin@synthetic.test', emailVerified: false, sellerCode: 'SUNV001', avatar: '../etc/passwd' } as never,
        // Spoofed stored role === 'super_admin' (not in ownerEmails) MUST NOT receive registered badge
        { id: UUID_2, role: 'super_admin', email: 'spoof@synthetic.test', emailVerified: true, sellerCode: 'SSPF002', avatar: 'originals/evil' } as never,
        // Deleted seller profile
        { id: UUID_3, role: 'seller', email: 'gone@synthetic.test', emailVerified: true, sellerCode: 'SGON003', deletedAt: '2026-12-01T00:00:00Z' } as never,
      ],
      listings: [
        // Active listing with invalid createdAt, only malformed/private photos -> moves to waiting (no valid public URL!)
        { id: 1, kind: 'account', sellerId: UUID_1, token: 'BGBADSHOT', status: 'listing_approved', townHall: 14, xp: 100, expectedPrice: 0, createdAt: 'not-a-date' },
        // Valid listing with handover order -> HIDDEN
        { id: 2, kind: 'account', sellerId: UUID_1, token: 'BGHANDOV', status: 'listing_approved', townHall: 15, xp: 120, createdAt: '2026-11-01T00:00:00Z' },
        // Valid listing with cancelled order -> VISIBLE
        { id: 3, kind: 'account', sellerId: UUID_2, token: 'BGCANCEL', status: 'listing_approved', townHall: 16, xp: 150, expectedPrice: -50, warStars: 0, gems: 0, createdAt: '2026-11-02T00:00:00Z' },
        // Soft-deleted listing -> HIDDEN from both catalogue AND waiting
        { id: 4, kind: 'account', sellerId: UUID_1, token: 'BGDEL004', status: 'submitted', townHall: 14, xp: 100, deletedAt: '2026-12-01T00:00:00Z', createdAt: '2026-11-03T00:00:00Z' } as never,
        // Listing for soft-deleted seller
        { id: 5, kind: 'account', sellerId: UUID_3, token: 'BGGONE05', status: 'listing_approved', townHall: 13, xp: 90, createdAt: '2026-11-04T00:00:00Z' },
      ],
      photos: [
        { id: 1, listingId: 1, status: 'approved', publicPath: '../secret.jpg' },
        { id: 2, listingId: 1, status: 'approved', publicPath: 'chat/private.jpg' },
        { id: 3, listingId: 2, status: 'approved', publicPath: `${GOOD_SHOT}.jpg` },
        { id: 4, listingId: 3, status: 'approved', publicPath: `${GOOD_SHOT}.jpg` },
        { id: 5, listingId: 5, status: 'approved', publicPath: `${GOOD_SHOT}.jpg`, deletedAt: '2026-12-01T00:00:00Z' } as never, // soft-deleted photo
      ],
      orders: [
        { id: 1, listingId: 2, sellerId: UUID_1, status: 'handover' },
        { id: 2, listingId: 3, sellerId: UUID_2, status: 'cancelled' },
      ],
      ratings: [
        { sellerId: UUID_2, stars: 99 }, // invalid out-of-range ignored
        { sellerId: UUID_2, stars: NaN }, // invalid ignored
        { sellerId: UUID_2, stars: 4 },
      ],
    });

    const cat = await getCatalogue(repo, { principal: { id: UUID_3, role: 'buyer' }, mediaOpts: { cloudName: 'demo' } });
    // Only BGCANCEL survives (BGBADSHOT moved to waiting, BGHANDOV held, BGDEL004 deleted, BGGONE05 photo deleted)
    expect(cat.profiles.map((p) => p.token)).toEqual(['BGCANCEL']);
    expect(cat.profiles[0]).toMatchObject({
      price: null, // negative expectedPrice yields null even when authenticated
      warStars: 0, // zero preserved, not coerced to null
      gems: 0,
      checks: { sellerRegistration: false }, // spoofed super_admin does NOT earn verified badge
    });
    expect(cat.waiting).toEqual({ '14': 1 }); // soft-deleted listing 4 AND deleted-seller listing 5 excluded

    const sellers = await getSellers(repo, { mediaOpts: { cloudName: 'demo' } });
    expect(sellers.map((s) => s.code)).toEqual(['SUNV001', 'SSPF002']); // deleted UUID_3 excluded
    expect(sellers[0]).toMatchObject({ code: 'SUNV001', registered: false, since: '2026-11-01', avatar: null }); // invalid listing 1 date skipped, listing 2 date used; unverified admin & bad avatar safe
    expect(sellers[1]).toMatchObject({ code: 'SSPF002', registered: false, rating: 4, ratings: 1, avatar: null });

    // Query-string injection cannot widen results or leak private fields; bad folderPrefix rejected
    expect(() => buildPublicImageUrl('public', GOOD_SHOT, { cloudName: 'demo', folderPrefix: '../evil' })).toThrow(/folderPrefix/);
    const srv = createApp({ config: loadConfig({ CORS_ORIGINS: 'http://good.test' }), publicRepo: repo });
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
    const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    try {
      const injected = await fetch(`${base}/api/v1/catalogue?includePrivate=true&sellerId=${UUID_1}&expectedPrice=1&__proto__=pollute`);
      expect(injected.status).toBe(200);
      const body = (await injected.json()) as { profiles: { price: number | null }[] };
      expect(body.profiles[0].price).toBeNull();
      expect(JSON.stringify(body)).not.toContain('unverified-admin@synthetic.test');
      const preflight = await fetch(`${base}/api/v1/catalogue`, { method: 'OPTIONS', headers: { Origin: 'http://bad.test' } });
      expect(preflight.status).toBe(403);
      expect(preflight.headers.get('access-control-allow-origin')).toBeNull();
    } finally {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  });

  it('mongoPublicRepo enforces strict allowlist projections and soft-delete filters at the DB layer', async () => {
    const calls: { collection: string; filter: Record<string, unknown>; projection: Record<string, number> }[] = [];
    const fakeDb = {
      collection(name: string) {
        return {
          find(filter: Record<string, unknown>, opts: { projection: Record<string, number> }) {
            calls.push({ collection: name, filter, projection: opts.projection });
            return { async toArray() { return []; } };
          },
        };
      },
    };
    const mongoRepo = createMongoPublicRepository(fakeDb);
    await getCatalogue(mongoRepo, { principal: null });
    const listingCall = calls.find((c) => c.collection === 'listings')!;
    expect(listingCall.filter).toMatchObject({ deletedAt: null, status: { $nin: ['rejected', 'withheld', 'withdrawn'] } });
    expect(listingCall.projection).toEqual(PUBLIC_PROJECTIONS.listingsPublic);
    expect(listingCall.projection.expectedPrice).toBeUndefined();
    expect(listingCall.projection.tagEnc).toBeUndefined();
    expect(listingCall.projection.name).toBeUndefined();
    expect(calls.find((c) => c.collection === 'clans')!.projection.price).toBeUndefined();
    expect(calls.find((c) => c.collection === 'photos')!.projection.originalPath).toBeUndefined();
    expect(calls.find((c) => c.collection === 'profiles')!.projection.phoneEnc).toBeUndefined();

    // Authenticated request opts into expectedPrice ONLY (still never tagEnc/name/privateNote)
    calls.length = 0;
    await getCatalogue(mongoRepo, { principal: { id: UUID_1, role: 'buyer' } });
    expect(calls.find((c) => c.collection === 'listings')!.projection.expectedPrice).toBe(1);
    expect(calls.find((c) => c.collection === 'listings')!.projection.tagEnc).toBeUndefined();
    expect(() => createMongoPublicRepository({} as never)).toThrow(/collection/);
  });

  it('sanitizes nested items and heroLevels to prevent unexpected fields, objects, or prototype keys leaking', async () => {
    const GOOD_SHOT = '99999999-9999-4999-8999-999999999999';
    const poisonedHeroLevels = Object.create(null) as Record<string, unknown>;
    poisonedHeroLevels.barbarian_king = 95;
    poisonedHeroLevels.archer_queen = 201; // out of range (> 200)
    poisonedHeroLevels.grand_warden = 0; // out of range (< 1)
    poisonedHeroLevels.minion_prince = '90'; // string, not number
    poisonedHeroLevels.secret_email = { email: 'leak@synthetic.test' }; // nested object
    poisonedHeroLevels['__proto__'] = { polluted: true };
    poisonedHeroLevels.constructor = 42;
    poisonedHeroLevels['bad-key!'] = 10;

    const repo = createInMemoryPublicRepository({
      profiles: [{ id: UUID_1, role: 'seller', email: 's@synthetic.test', emailVerified: true, sellerCode: 'SSAN001' } as never],
      listings: [
        {
          id: 1, kind: 'account', sellerId: UUID_1, token: 'BGSAN001', status: 'listing_approved', townHall: 17, xp: 210,
          items: [
            'barbarian_king',
            'barbarian_king', // duplicate
            { id: 'sneaky', privateNote: 'LEAK_OBJECT' },
            'https://evil.test/track.png',
            '../traversal',
            42,
            null,
            'gear-bk_giant_gauntlet',
          ] as never,
          heroLevels: poisonedHeroLevels as never,
          createdAt: '2026-12-01T00:00:00Z',
        },
        {
          id: 2, kind: 'clan', sellerId: UUID_1, token: 'BGSANCLN', status: 'listing_approved', clanLevel: 15, clanLeague: 'Gold I', clanMembers: 25,
          items: ['capital_pekka', { secret: 'CLAN_LEAK' }, 'bad id with spaces'] as never,
          createdAt: '2026-12-01T00:00:00Z',
        },
      ],
      photos: [
        { id: 1, listingId: 1, status: 'approved', publicPath: `${GOOD_SHOT}.jpg` },
        { id: 2, listingId: 2, status: 'approved', publicPath: `${GOOD_SHOT}.jpg` },
      ],
    });

    const cat = await getCatalogue(repo, { principal: null });
    expect(cat.profiles[0].items).toEqual(['barbarian_king', 'gear-bk_giant_gauntlet']);
    expect(cat.profiles[0].heroLevels).toEqual({ barbarian_king: 95 });
    expect(Object.keys(cat.profiles[0].heroLevels)).toEqual(['barbarian_king']);
    expect(JSON.stringify(cat)).not.toContain('LEAK_OBJECT');
    expect(JSON.stringify(cat)).not.toContain('leak@synthetic.test');
    expect(JSON.stringify(cat)).not.toContain('polluted');

    const clans = await getClans(repo, { principal: null });
    expect(clans.listedClans[0].items).toEqual(['capital_pekka']);
    expect(JSON.stringify(clans)).not.toContain('CLAN_LEAK');
  });
});

describe('Firebase JWT verification (pure Node RS256)', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const makeJwt = (payload: Record<string, unknown>, kid = 'k1') => {
    const h = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid })).toString('base64url');
    const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const s = cryptoSign('RSA-SHA256', Buffer.from(`${h}.${p}`), privateKey).toString('base64url');
    return `${h}.${p}.${s}`;
  };

  it('accepts a valid token and rejects wrong aud, expired, stale auth_time, unknown kid, and tampered payload', async () => {
    const nowSec = Math.floor(Date.parse('2026-12-31T12:00:00Z') / 1000);
    const nowMs = nowSec * 1000;
    const certs = { k1: pubPem };
    const base = {
      aud: 'boss-grid-test',
      iss: 'https://securetoken.google.com/boss-grid-test',
      sub: 'fb-uid-123',
      email: 'Seller@Test.Example',
      email_verified: true,
      name: 'Test Seller',
      iat: nowSec - 60,
      auth_time: nowSec - 60,
      exp: nowSec + 3600,
    };

    const ok = await verifyFirebaseIdToken(makeJwt(base), { projectId: 'boss-grid-test', certs, nowMs });
    expect(ok).toMatchObject({ uid: 'fb-uid-123', email: 'seller@test.example', emailVerified: true, name: 'Test Seller' });

    await expect(verifyFirebaseIdToken(makeJwt({ ...base, aud: 'other' }), { projectId: 'boss-grid-test', certs, nowMs })).rejects.toThrow(/audience/);
    await expect(verifyFirebaseIdToken(makeJwt({ ...base, exp: nowSec - 1 }), { projectId: 'boss-grid-test', certs, nowMs })).rejects.toThrow(/expired/);
    await expect(verifyFirebaseIdToken(makeJwt({ ...base, auth_time: nowSec - 15 * 86_400 }), { projectId: 'boss-grid-test', certs, nowMs })).rejects.toThrow(/maximum age/);
    await expect(verifyFirebaseIdToken(makeJwt(base, 'unknown'), { projectId: 'boss-grid-test', certs, nowMs })).rejects.toThrow(/Unknown JWT/);

    const [h, , s] = makeJwt(base).split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ ...base, email: 'owner@test.example' })).toString('base64url');
    await expect(verifyFirebaseIdToken(`${h}.${forgedPayload}.${s}`, { projectId: 'boss-grid-test', certs, nowMs })).rejects.toThrow(/signature/);
  });
});

describe('admin gate (6-digit server PIN + signed HttpOnly cookie + rate limit)', () => {
  const cfg = loadConfig({ ADMIN_GATE_PIN: '482913', ADMIN_GATE_SECRET: 's'.repeat(40), NODE_ENV: 'test' });

  it('fails closed when unconfigured, rejects wrong PINs, rate-limits after 5 failures, and validates signed cookies', () => {
    expect(verifyGatePin('482913', loadConfig({}), '10.0.0.1').status).toBe(503);
    expect(verifyGatePin('12345', cfg, '10.0.0.2').status).toBe(400);
    for (let i = 0; i < 5; i++) {
      expect(verifyGatePin('000000', cfg, '10.0.0.3').status).toBe(401);
    }
    expect(verifyGatePin('482913', cfg, '10.0.0.3').status).toBe(429); // locked out even with right PIN
    expect(verifyGatePin('482913', cfg, '10.0.0.4').ok).toBe(true); // different IP works

    const cookie = issueGateCookie(cfg, 1000);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    const pair = cookie.split(';')[0];
    expect(hasValidGateCookie({ headers: { cookie: pair } } as never, cfg, 2000)).toBe(true);
    expect(hasValidGateCookie({ headers: { cookie: pair } } as never, cfg, 1000 + 5 * 3600_000)).toBe(false); // expired
    expect(hasValidGateCookie({ headers: { cookie: `${pair}0` } } as never, cfg, 2000)).toBe(false); // tampered
    expect(clearGateCookie()).toContain('Max-Age=0');
  });
});

describe('transactional email (Resend receipts)', () => {
  it('skips safely when RESEND_API_KEY is unset and escapes HTML when sending receipt@bossgrid.in', async () => {
    const emptyCfg = loadConfig({});
    const skipped = await sendOrderReceipt(
      { order: { legacyId: 42, token: 'BG12345678', amount: 12500 }, buyer: { email: 'buyer@example.com', name: 'Test' } },
      emptyCfg,
    );
    expect(skipped).toMatchObject({ ok: false, skipped: true });

    const built = buildReceiptEmail({
      orderId: 42,
      token: 'BG12345678',
      amount: 12500,
      buyerName: '<script>alert(1)</script>',
      listingName: 'TH16 Max',
    });
    expect(built.html).not.toContain('<script>');
    expect(built.html).toContain('₹12,500');

    let capturedBody = '';
    let capturedAuth = '';
    const okCfg = loadConfig({ RESEND_API_KEY: 're_test_key' });
    const sent = await sendOrderReceipt(
      { order: { legacyId: 42, token: 'BG12345678', amount: 12500 }, buyer: { email: 'buyer@example.com', name: 'Ravi' }, listing: { name: 'TH16 Max' } },
      okCfg,
      async (_url, init) => {
        capturedAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
        capturedBody = String(init?.body ?? '');
        return new Response(JSON.stringify({ id: 'em_123' }), { status: 200 });
      },
    );
    expect(sent).toEqual({ ok: true, id: 'em_123' });
    expect(capturedAuth).toBe('Bearer re_test_key');
    expect(JSON.parse(capturedBody)).toMatchObject({
      from: 'Boss Grid <receipt@bossgrid.in>',
      reply_to: 'support@bossgrid.in',
      to: ['buyer@example.com'],
    });
  });
});

describe('mediated deal workflow & dynamic payment settings (RPC)', () => {
  function makeFakeDb() {
    const store = new Map<string, Record<string, unknown>[]>();
    const col = (name: string) => {
      if (!store.has(name)) store.set(name, []);
      return store.get(name)!;
    };
    const match = (doc: Record<string, unknown>, filter: Record<string, unknown> = {}) =>
      Object.entries(filter).every(([k, v]) => {
        if (k === '$or' && Array.isArray(v)) return v.some((f) => match(doc, f as Record<string, unknown>));
        if (v && typeof v === 'object' && !Array.isArray(v)) {
          const ops = v as Record<string, unknown>;
          if ('$in' in ops && Array.isArray(ops.$in)) return ops.$in.includes(doc[k]);
          if ('$ne' in ops) return doc[k] !== ops.$ne;
          if ('$gt' in ops) return Number(doc[k]) > Number(ops.$gt);
        }
        return doc[k] === v;
      });
    const setNested = (doc: Record<string, unknown>, set: Record<string, unknown>) => Object.assign(doc, set);
    const applyUpdate = (doc: Record<string, unknown>, update: Record<string, unknown>) => {
      if (update.$set) setNested(doc, update.$set as Record<string, unknown>);
      if (update.$inc) {
        for (const [k, v] of Object.entries(update.$inc as Record<string, number>)) doc[k] = Number(doc[k] ?? 0) + v;
      }
      if (update.$push) {
        for (const [k, v] of Object.entries(update.$push as Record<string, unknown>)) {
          if (!Array.isArray(doc[k])) doc[k] = [];
          const arr = doc[k] as unknown[];
          if (v && typeof v === 'object' && '$each' in (v as Record<string, unknown>)) {
            const spec = v as { $each: unknown[]; $slice?: number };
            arr.push(...spec.$each);
            if (typeof spec.$slice === 'number' && spec.$slice < 0) doc[k] = arr.slice(spec.$slice);
          } else {
            arr.push(v);
          }
        }
      }
    };
    const cursor = (docs: Record<string, unknown>[]) => {
      const api = {
        sort: (s: Record<string, number>) => {
          const [k, dir] = Object.entries(s)[0];
          docs.sort((a, b) => (Number(a[k] ?? 0) - Number(b[k] ?? 0)) * dir);
          return api;
        },
        limit: (n: number) => {
          docs = docs.slice(0, n);
          return api;
        },
        toArray: async () => docs,
      };
      return api;
    };
    return {
      store,
      collection: (name: string) => ({
        findOne: async (filter: Record<string, unknown>) => col(name).find((d) => match(d, filter)) ?? null,
        find: (filter: Record<string, unknown> = {}) => cursor(col(name).filter((d) => match(d, filter))),
        countDocuments: async (filter: Record<string, unknown> = {}) => col(name).filter((d) => match(d, filter)).length,
        insertOne: async (doc: Record<string, unknown>) => { col(name).push(doc); return { insertedId: doc.legacyId ?? doc._id }; },
        updateOne: async (filter: Record<string, unknown>, update: Record<string, unknown>, opts?: { upsert?: boolean }) => {
          let doc = col(name).find((d) => match(d, filter));
          if (!doc && opts?.upsert) {
            doc = { ...filter, ...(update.$setOnInsert as Record<string, unknown> | undefined) };
            col(name).push(doc);
          }
          if (doc) applyUpdate(doc, update);
        },
        updateMany: async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
          for (const d of col(name).filter((x) => match(x, filter))) applyUpdate(d, update);
        },
        deleteOne: async (filter: Record<string, unknown>) => {
          const i = col(name).findIndex((d) => match(d, filter));
          if (i >= 0) col(name).splice(i, 1);
        },
        findOneAndUpdate: async (filter: Record<string, unknown>, update: Record<string, unknown>, opts?: { upsert?: boolean }) => {
          let doc = col(name).find((d) => match(d, filter));
          if (!doc && opts?.upsert) { doc = { ...filter }; col(name).push(doc); }
          if (doc) applyUpdate(doc, update);
          return doc ?? null;
        },
      }),
    };
  }

  it('enforces super-admin payment management, hides seller details, assigns a mediator, and gates deal closure', async () => {
    const db = makeFakeDb();
    await db.collection('profiles').insertOne({ legacyId: 'buyer', role: 'buyer', name: 'Asha', email: 'asha@test.local' });
    await db.collection('profiles').insertOne({ legacyId: 'seller', role: 'seller', name: 'Ravi', email: 'ravi@test.local' });
    await db.collection('profiles').insertOne({ legacyId: 'med1', role: 'admin', name: 'Mediator One', email: 'med1@bossgrid.in' });
    await db.collection('profiles').insertOne({ legacyId: 'sa1', role: 'super_admin', name: 'Super One', email: 'sa1@bossgrid.in' });
    await db.collection('listings').insertOne({ legacyId: 10, token: 'BGTOKEN1', sellerId: 'seller', expectedPrice: 10000, status: 'listing_approved' });

    const rpcs = createRpcHandlers(db as never, loadConfig({}), { ready: false });
    const buyer = { id: 'buyer', role: 'buyer' };
    const seller = { id: 'seller', role: 'seller' };
    const admin = { id: 'med1', role: 'admin' };
    const superAdmin = { id: 'sa1', role: 'super_admin' };

    // Only super_admin can add/approve/remove payment options
    await expect(rpcs.save_payment_option({ p_option: { kind: 'upi', label: 'Main UPI', upi: 'bg@upi' } }, admin)).rejects.toThrow(/Super admin only/);
    const added = await rpcs.save_payment_option({ p_option: { kind: 'upi', label: 'Main UPI', upi: 'bg@upi' } }, superAdmin);

    // Buying creates a mediated 3-party conversation & assigns an admin mediator
    const orderId = await rpcs.buy_listing({ p_token: 'BGTOKEN1' }, buyer);
    const order = await db.collection('orders').findOne({ legacyId: orderId }) as Record<string, unknown>;
    expect(order.mediatorId).toBe('med1');
    expect(order.amount).toBe(13000);
    expect(order.payout).toBe(10000);
    const convId = Number(order.conversationId);

    // Unapproved payment option cannot be shared or exposed
    expect(await rpcs.chat_payment({ p_id: convId }, buyer)).toMatchObject({ options: [] });
    await expect(rpcs.share_payment({ p_id: convId, p_via: 'upi', p_orders: [orderId], p_option_id: added.id }, admin)).rejects.toThrow(/not approved/);

    // Approve option -> buyer/staff see it, seller gets null, mediator can share it
    await rpcs.approve_payment_option({ p_id: added.id }, superAdmin);
    expect(await rpcs.chat_payment({ p_id: convId }, seller)).toBeNull();
    const payForBuyer = await rpcs.chat_payment({ p_id: convId }, buyer) as { options: { id: string }[] };
    expect(payForBuyer.options).toHaveLength(1);
    await rpcs.share_payment({ p_id: convId, p_via: 'upi', p_orders: [orderId], p_option_id: added.id }, admin);

    // Full gated deal flow: mediator cannot close before all 3 approvals
    await rpcs.mark_payment_sent({ p_id: orderId, p_note: 'UTR123' }, buyer);
    await expect(rpcs.confirm_payment({ p_id: orderId, p_ref: 'UTR123', p_hold: false }, admin)).rejects.toThrow(/Super admin only/);
    await rpcs.confirm_payment({ p_id: orderId, p_ref: 'UTR123', p_hold: false }, superAdmin);
    await expect(rpcs.set_order_status({ p_id: orderId, p_status: 'completed' }, admin)).rejects.toThrow(/delivery confirmation/i);
    await rpcs.confirm_delivery({ p_id: orderId }, buyer);
    await expect(rpcs.approve_settlement({ p_id: orderId }, admin)).rejects.toThrow(/Super admin only/);
    await expect(rpcs.set_order_status({ p_id: orderId, p_status: 'completed' }, admin)).rejects.toThrow(/settlement review/i);
    await rpcs.approve_settlement({ p_id: orderId }, superAdmin);
    await rpcs.set_order_status({ p_id: orderId, p_status: 'completed' }, admin);

    const closed = await db.collection('orders').findOne({ legacyId: orderId }) as Record<string, unknown>;
    expect(closed.status).toBe('completed');
    expect(closed.closedBy).toBe('Mediator One');
    expect((closed.history as unknown[]).length).toBeGreaterThanOrEqual(6);

    // Remove payment option
    await rpcs.remove_payment_option({ p_id: added.id }, superAdmin);
    const payDoc = await db.collection('pay_details').findOne({ _id: 'singleton' }) as { options: unknown[] };
    expect(payDoc.options).toHaveLength(0);
  });
});
