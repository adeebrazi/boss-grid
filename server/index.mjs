// Entrypoint for the Boss Grid Node API (MongoDB Atlas + Cloudinary + Firebase JWT).
// Works both locally (`node --env-file=server/.env server/index.mjs`) and on Vercel via `api/[...path].mjs`.
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { MongoClient } from 'mongodb';
import { clearGateCookie, hasValidGateCookie, issueGateCookie, verifyGatePinWithDb } from './adminGate.mjs';
import { isSessionActive, resolveEffectiveRole } from './auth.mjs';
import { readBodyLimited } from './app.mjs';
import { createCloudinaryAdapter } from './cloudinaryLive.mjs';
import { loadConfig, readinessSummary } from './config.mjs';
import { createFirebaseSessionVerifier } from './firebaseAuth.mjs';
import { deleteClan, createDataQueryHandler, insertClan } from './queries.mjs';
import { createMongoImportedPublicHandlers } from './repositories/mongoSeededReads.mjs';
import { createRpcHandlers, PUBLIC_RPCS } from './rpc.mjs';

const MAX_MEDIA_BYTES = 4 * 1024 * 1024;
const MAX_JSON_BYTES = 256 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:\.jpg)?$/i;

const config = loadConfig();
const cloud = createCloudinaryAdapter(config);

// Cached across warm Vercel serverless invocations to reuse the MongoDB connection pool.
const apiState = (globalThis.__bgApiState ??= {
  mongoClient: /** @type {MongoClient | null} */ (null),
  db: null,
  reads: null,
  queryTable: null,
  rpcs: null,
  verifySession: async () => null,
  initPromise: null,
});

async function ensureReady() {
  if (apiState.db) return apiState;
  if (!config.mongodb.uri) return apiState;
  if (!apiState.initPromise) {
    apiState.initPromise = (async () => {
      const client = new MongoClient(config.mongodb.uri, { serverSelectionTimeoutMS: 10_000 });
      await client.connect();
      const database = client.db(config.mongodb.dbName);
      await database.collection('profiles').createIndex({ firebaseUid: 1 }, { unique: true, sparse: true }).catch(() => {});
      await database.collection('admin_gate_attempts').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => {});
      apiState.mongoClient = client;
      apiState.db = database;
      apiState.reads = createMongoImportedPublicHandlers(database);
      apiState.queryTable = createDataQueryHandler(database, apiState.reads);
      apiState.rpcs = createRpcHandlers(database, config, cloud);
      if (config.firebase.projectId) {
        apiState.verifySession = createFirebaseSessionVerifier({
          projectId: config.firebase.projectId,
          db: database,
          ownerEmails: config.auth.ownerEmails,
          maxDays: config.auth.sessionMaxDays,
        });
      }
      console.log(`Connected to MongoDB database "${config.mongodb.dbName}" (full API active).`);
    })().catch((err) => {
      apiState.initPromise = null;
      throw err;
    });
  }
  await apiState.initPromise;
  return apiState;
}

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
}

function applyCors(req, res) {
  const origin = req.headers.origin;
  if (!origin) return true;
  // Allow exact same-origin requests (e.g., https://<project>.vercel.app or https://market.bossgrid.in)
  let sameOrigin = false;
  try {
    const reqHost = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '').split(',')[0].trim();
    sameOrigin = Boolean(reqHost) && new URL(origin).host === reqHost;
  } catch {
    sameOrigin = false;
  }
  if (!sameOrigin && !config.corsOrigins.includes(origin)) return false;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  return true;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  res.end(body);
}

async function resolvePrincipal(req, verifyFn) {
  try {
    const authResult = await verifyFn(req);
    if (authResult && isSessionActive(authResult.session, config.auth.sessionMaxDays)) {
      const role = resolveEffectiveRole(authResult.user, config.auth.ownerEmails);
      return { id: authResult.user.id, emailVerified: authResult.user.emailVerified === true, role };
    }
  } catch {
    return null;
  }
  return null;
}

async function readJson(req) {
  const buf = await readBodyLimited(req, MAX_JSON_BYTES);
  if (buf.length === 0) return {};
  return JSON.parse(buf.toString('utf8'));
}

export async function handleApiRequest(req, res) {
  setSecurityHeaders(res);
  if (!applyCors(req, res)) return sendJson(res, 403, { error: 'Origin not allowed.' });
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    return res.end();
  }

  const rawUrl = req.url ?? '/';
  if (/(?:%2f|%5c|\.\.|\/\/)/i.test(rawUrl.split('?')[0])) return sendJson(res, 400, { error: 'Invalid path.' });
  let url;
  try { url = new URL(rawUrl, 'http://localhost'); } catch { return sendJson(res, 400, { error: 'Malformed URL.' }); }

  const method = (req.method ?? 'GET').toUpperCase();
  const { pathname } = url;

  try {
    if (method === 'GET' && (pathname === '/health' || pathname === '/api/v1/health')) {
      return sendJson(res, 200, { ok: true, mode: 'mongodb-cloudinary-firebase', services: readinessSummary(config) });
    }

    const { db, reads, queryTable, rpcs, verifySession } = await ensureReady();

    // Admin gate (verified server-side with 6-digit PIN + HMAC HttpOnly cookie + MongoDB lockout)
    if (method === 'GET' && pathname === '/api/v1/admin/gate/status') {
      return sendJson(res, 200, { unlocked: hasValidGateCookie(req, config) });
    }
    if (method === 'POST' && pathname === '/api/v1/admin/gate') {
      const body = await readJson(req);
      const check = await verifyGatePinWithDb(body.pin, config, req, db);
      if (!check.ok) return sendJson(res, check.status, { error: check.error });
      res.setHeader('Set-Cookie', issueGateCookie(config));
      return sendJson(res, 200, { ok: true });
    }
    if (method === 'POST' && pathname === '/api/v1/admin/gate/lock') {
      res.setHeader('Set-Cookie', clearGateCookie());
      return sendJson(res, 200, { ok: true });
    }
    if (!db || !reads || !queryTable || !rpcs) {
      return sendJson(res, 503, { error: 'Database is not configured.' });
    }

    const principal = await resolvePrincipal(req, verifySession);

    // Core public reads (optional auth unlocks prices)
    if (method === 'GET' && pathname === '/api/v1/catalogue') return sendJson(res, 200, await reads.catalogue({ includePrice: Boolean(principal) }));
    if (method === 'GET' && pathname === '/api/v1/clans') return sendJson(res, 200, await reads.clans({ includePrice: Boolean(principal) }));
    if (method === 'GET' && pathname === '/api/v1/sellers') return sendJson(res, 200, await reads.sellers());

    // Current authenticated user profile
    if (method === 'GET' && pathname === '/api/v1/auth/me') {
      if (!principal) return sendJson(res, 401, { error: 'Authentication required.' });
      const doc = await db.collection('profiles').findOne(
        { legacyId: principal.id },
        { projection: { _id: 0, legacyId: 1, email: 1, name: 1, displayName: 1, sellerCode: 1, sellerName: 1, avatarUrl: 1 } },
      );
      return sendJson(res, 200, {
        id: principal.id, email: doc?.email ?? '', emailVerified: principal.emailVerified, name: doc?.name ?? '',
        displayName: doc?.displayName ?? null, sellerCode: doc?.sellerCode ?? null, sellerName: doc?.sellerName ?? null,
        avatarUrl: doc?.avatarUrl ?? null, role: principal.role,
      });
    }

    // Strict allowlisted RPC endpoint: POST /api/v1/rpc/:name
    const rpcMatch = /^\/api\/v1\/rpc\/([a-z0-9_]+)$/.exec(pathname);
    if (method === 'POST' && rpcMatch) {
      const name = rpcMatch[1];
      const fn = rpcs[name];
      if (!fn) return sendJson(res, 404, { error: `Unknown RPC: ${name}` });
      if (!PUBLIC_RPCS.has(name) && !principal) return sendJson(res, 401, { error: 'Authentication required.' });
      const args = await readJson(req);
      const result = await fn(args, principal);
      return sendJson(res, 200, { data: result });
    }

    // Strict RLS-equivalent table reads + admin clan writes: /api/v1/data/:table
    const clanDelMatch = /^\/api\/v1\/data\/clans\/([0-9]+)$/.exec(pathname);
    if (method === 'DELETE' && clanDelMatch) {
      return sendJson(res, 200, { data: await deleteClan(db, clanDelMatch[1], principal) });
    }
    if (method === 'POST' && pathname === '/api/v1/data/clans') {
      return sendJson(res, 201, { data: await insertClan(db, await readJson(req), principal) });
    }
    const dataMatch = /^\/api\/v1\/data\/([a-z0-9_]+)$/.exec(pathname);
    if (method === 'GET' && dataMatch) {
      const rows = await queryTable(dataMatch[1], url, principal);
      return sendJson(res, 200, { data: rows });
    }

    // Cloudinary media proxy/upload/delete: /api/v1/media/{public|avatars|chat|originals}/...
    const mediaOrig = /^\/api\/v1\/media\/originals\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (mediaOrig) {
      if (!principal) return sendJson(res, 401, { error: 'Authentication required.' });
      const [, ownerId, name] = mediaOrig;
      if (!UUID_RE.test(ownerId) || !UUID_RE.test(name)) return sendJson(res, 400, { error: 'Invalid asset path.' });
      const staff = principal.role === 'admin' || principal.role === 'super_admin';
      if (principal.id !== ownerId && !staff) return sendJson(res, 403, { error: 'Not allowed.' });
      if (method === 'PUT') {
        const bytes = await readBodyLimited(req, MAX_MEDIA_BYTES);
        await cloud.uploadJpeg('originals', name, bytes, { ownerId });
        return sendJson(res, 201, { ok: true });
      }
      if (method === 'GET') {
        const signed = cloud.signedPrivateUrl('originals', name, { ownerId });
        res.statusCode = 302;
        res.setHeader('Location', signed);
        return res.end();
      }
      if (method === 'DELETE' && principal.id === ownerId) {
        await cloud.deleteAsset('originals', name, { ownerId });
        return sendJson(res, 200, { ok: true });
      }
      return sendJson(res, 403, { error: 'Not allowed.' });
    }

    const mediaSimple = /^\/api\/v1\/media\/(public|avatars|chat)\/([^/]+)$/.exec(pathname);
    if (mediaSimple) {
      if (!principal) return sendJson(res, 401, { error: 'Authentication required.' });
      const [, bucket, name] = mediaSimple;
      if (!UUID_RE.test(name)) return sendJson(res, 400, { error: 'Invalid asset name.' });
      const bare = name.replace(/\.jpg$/i, '');
      const staff = principal.role === 'admin' || principal.role === 'super_admin';
      if (method === 'PUT') {
        if (bucket === 'public' && !['seller', 'trader', 'admin', 'super_admin'].includes(principal.role)) {
          return sendJson(res, 403, { error: 'Not allowed.' });
        }
        const bytes = await readBodyLimited(req, MAX_MEDIA_BYTES);
        const uploaded = await cloud.uploadJpeg(bucket, name, bytes);
        return sendJson(res, 201, { ok: true, url: uploaded.secureUrl });
      }
      if (method === 'GET' && bucket === 'chat') {
        // Mirror supabase/053 chat_photo(): only staff or a participant in the conversation referencing this image.
        const msg = await db.collection('messages').findOne({ image: { $in: [name, bare] } }, { projection: { conversationId: 1 } });
        let allowed = false;
        if (msg) {
          const conv = await db.collection('conversations').findOne({ legacyId: msg.conversationId }, { projection: { userId: 1, listingId: 1 } });
          if (conv) {
            if (staff || conv.userId === principal.id) allowed = true;
            else if (conv.listingId) {
              const listing = await db.collection('listings').findOne({ legacyId: conv.listingId }, { projection: { sellerId: 1 } });
              allowed = listing?.sellerId === principal.id;
            }
          }
        }
        if (!allowed) return sendJson(res, 403, { error: 'Not allowed.' });
        const signed = cloud.signedPrivateUrl('chat', name);
        res.statusCode = 302;
        res.setHeader('Location', signed);
        return res.end();
      }
      if (method === 'DELETE') {
        if (bucket === 'public') {
          // Mirror supabase/018 removed_photo(): removed by owner/staff AND no longer referenced by any listing photo.
          const removed = await db.collection('removed_photos').findOne({ publicPath: { $in: [name, bare, `${bare}.jpg`] } });
          const stillUsed = await db.collection('photos').findOne({ publicPath: { $in: [name, bare, `${bare}.jpg`] } }, { projection: { _id: 1 } });
          if (!removed || stillUsed || (!staff && removed.sellerId !== principal.id)) {
            return sendJson(res, 403, { error: 'Not allowed.' });
          }
          await cloud.deleteAsset('public', name);
          return sendJson(res, 200, { ok: true });
        }
        if (bucket === 'avatars') {
          // Mirror supabase/037 old_avatar(): was previously owned by caller AND not currently used as an active avatar.
          const old = await db.collection('old_avatars').findOne({ name: { $in: [name, bare, `${bare}.jpg`] }, userId: principal.id });
          const active = await db.collection('profiles').findOne({ avatar: { $in: [name, bare, `${bare}.jpg`] } }, { projection: { _id: 1 } });
          if (!old || active) return sendJson(res, 403, { error: 'Not allowed.' });
          await cloud.deleteAsset('avatars', name);
          return sendJson(res, 200, { ok: true });
        }
        return sendJson(res, 403, { error: 'Not allowed.' });
      }
      return sendJson(res, 405, { error: 'Method not allowed.' });
    }

    return sendJson(res, 404, { error: 'Not found.' });
  } catch (err) {
    const status = typeof err?.status === 'number' ? err.status : 500;
    const message = status >= 500 ? 'Internal server error.' : String(err?.message ?? 'Request failed.');
    if (status >= 500) console.error('API error:', err?.message ?? err);
    if (!res.headersSent) return sendJson(res, status, { error: message });
    res.end();
  }
}

const isDirectRun = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  await ensureReady().catch((err) => {
    console.error('Startup connection error:', err?.message ?? err);
    process.exit(1);
  });
  const server = http.createServer(handleApiRequest);
  const shutdown = async () => {
    server.close();
    await apiState.mongoClient?.close().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  server.listen(config.port, config.host, () => {
    console.log(`Boss Grid Node API listening on http://${config.host}:${config.port} (health: /health)`);
  });
}
