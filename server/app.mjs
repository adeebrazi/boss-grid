// Isolated zero-dependency Node HTTP server foundation.
// Security posture: strict headers, CORS allowlist, body cap, redacted /health,
// fail-closed auth (401/403) and 501 Not Implemented for all planned endpoints.
import http from 'node:http';
import { authorize, failClosedSessionVerifier, isSessionActive, resolveEffectiveRole } from './auth.mjs';
import { loadConfig, readinessSummary } from './config.mjs';
import { API_ROUTE_MAPPINGS } from './mappings.mjs';
import { getCatalogue, getClans, getSellers } from './services/publicReads.mjs';

const MAX_JSON_BYTES = 128 * 1024;

function compilePattern(pattern) {
  const paramNames = [];
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/:([a-zA-Z0-9_]+)/g, (_, name) => {
      paramNames.push(name);
      return '([^/]+)';
    });
  return { regex: new RegExp(`^${escaped}$`), paramNames };
}

const COMPILED_ROUTES = API_ROUTE_MAPPINGS.map((route) => ({
  ...route,
  ...compilePattern(route.path),
}));

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', Buffer.byteLength(body));
  res.end(body);
}

function applyCors(req, res, allowedOrigins) {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (!allowedOrigins.includes(origin)) return false;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  return true;
}

function matchRoute(method, pathname) {
  let pathMatched = false;
  for (const route of COMPILED_ROUTES) {
    const match = route.regex.exec(pathname);
    if (match) {
      pathMatched = true;
      if (route.method === method) {
        /** @type {Record<string, string>} */
        const params = {};
        for (let i = 0; i < route.paramNames.length; i++) {
          params[route.paramNames[i]] = decodeURIComponent(match[i + 1]);
        }
        return { route, params, pathMatched: true };
      }
    }
  }
  return { route: null, params: {}, pathMatched };
}

/**
 * Reads request body up to maxBytes to prevent memory abuse.
 * @param {http.IncomingMessage} req
 * @param {number} [maxBytes]
 */
export async function readBodyLimited(req, maxBytes = MAX_JSON_BYTES) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > maxBytes) {
      const err = new Error('Payload too large.');
      err.status = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Creates the isolated HTTP server. Inject verifySession / publicRepo / handlers in tests or future stages.
 * @param {{
 *   config?: ReturnType<typeof loadConfig>,
 *   verifySession?: (req: http.IncomingMessage) => Promise<{ user: { id: string, email?: string, emailVerified?: boolean, storedRole?: string }, session: { issuedAt?: string | number | Date, expiresAt?: string | number | Date } } | null>,
 *   verifyInternal?: (req: http.IncomingMessage) => Promise<boolean>,
 *   publicRepo?: ReturnType<typeof import('./repositories/interfaces.mjs').createInMemoryPublicRepository>,
 *   handlers?: Record<string, (ctx: { req: http.IncomingMessage, res: http.ServerResponse, principal: unknown, pathname: string, params: Record<string, string>, url: URL }) => Promise<void>>,
 * }} [deps]
 */
export function createApp(deps = {}) {
  const config = deps.config ?? loadConfig();
  const verifySession = deps.verifySession ?? failClosedSessionVerifier;
  const verifyInternal = deps.verifyInternal ?? (async () => false);
  const publicRepo = deps.publicRepo ?? null;
  const mediaOpts = config.cloudinary.cloudName
    ? { cloudName: config.cloudinary.cloudName, folderPrefix: config.cloudinary.folderPrefix }
    : {};

  /** @type {NonNullable<typeof deps.handlers>} */
  const defaultHandlers = {
    'GET /api/v1/catalogue': async ({ res, principal }) => {
      if (!publicRepo) return sendJson(res, 503, { error: 'Database repository is not configured yet.' });
      return sendJson(res, 200, await getCatalogue(publicRepo, { principal, mediaOpts }));
    },
    'GET /api/v1/clans': async ({ res, principal }) => {
      if (!publicRepo) return sendJson(res, 503, { error: 'Database repository is not configured yet.' });
      return sendJson(res, 200, await getClans(publicRepo, { principal, mediaOpts }));
    },
    'GET /api/v1/sellers': async ({ res }) => {
      if (!publicRepo) return sendJson(res, 503, { error: 'Database repository is not configured yet.' });
      return sendJson(res, 200, await getSellers(publicRepo, { mediaOpts }));
    },
  };
  const handlers = { ...defaultHandlers, ...(deps.handlers ?? {}) };

  return http.createServer(async (req, res) => {
    setSecurityHeaders(res);
    const corsOk = applyCors(req, res, config.corsOrigins);
    if (!corsOk) return sendJson(res, 403, { error: 'Origin not allowed.' });
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      return res.end();
    }

    const rawUrl = req.url ?? '/';
    if (/(?:%2f|%5c|\.\.|\/\/)/i.test(rawUrl.split('?')[0])) {
      return sendJson(res, 400, { error: 'Invalid path.' });
    }
    let url;
    try {
      url = new URL(rawUrl, 'http://localhost');
    } catch {
      return sendJson(res, 400, { error: 'Malformed URL.' });
    }
    const method = (req.method ?? 'GET').toUpperCase();
    const pathname = url.pathname;

    if (method === 'GET' && pathname === '/health') {
      return sendJson(res, 200, {
        ok: true,
        mode: 'migration-foundation',
        services: readinessSummary(config),
      });
    }

    const contentLength = Number(req.headers['content-length'] ?? 0);
    if (contentLength > MAX_JSON_BYTES) {
      return sendJson(res, 413, { error: 'Payload too large.' });
    }

    let matched;
    try {
      matched = matchRoute(method, pathname);
    } catch {
      return sendJson(res, 400, { error: 'Invalid path encoding.' });
    }
    const { route, params, pathMatched } = matched;
    if (!route) {
      return sendJson(res, pathMatched ? 405 : 404, { error: pathMatched ? 'Method not allowed.' : 'Not found.' });
    }

    // Internal endpoints require explicit service-to-service auth and never accept browser sessions.
    if (route.allowedRoles.includes('internal_service')) {
      const ok = await verifyInternal(req);
      if (!ok) return sendJson(res, 401, { error: 'Service authentication required.' });
      return sendJson(res, 501, { error: 'Endpoint not implemented yet.', route: `${route.method} ${route.path}` });
    }

    // Resolve session: optional on public routes (so price visibility matches SQL auth.uid()),
    // mandatory and fail-closed on every non-public route.
    let principal = null;
    const isPublic = route.allowedRoles.includes('visitor');
    try {
      const authResult = await verifySession(req);
      if (authResult && isSessionActive(authResult.session, config.auth.sessionMaxDays)) {
        const role = resolveEffectiveRole(authResult.user, config.auth.ownerEmails);
        principal = { id: authResult.user.id, emailVerified: authResult.user.emailVerified === true, role };
      }
    } catch {
      principal = null;
    }

    if (!isPublic) {
      if (!principal) return sendJson(res, 401, { error: 'Authentication required.' });
      const decision = authorize(principal, route.allowedRoles, { requireEmailVerified: route.requireEmailVerified });
      if (!decision.ok) return sendJson(res, decision.status, { error: decision.error });
    }

    const handlerKey = `${route.method} ${route.path}`;
    const handler = handlers[handlerKey];
    if (!handler) {
      return sendJson(res, 501, { error: 'Endpoint not implemented yet.', route: handlerKey });
    }

    try {
      await handler({ req, res, principal, pathname, params, url });
    } catch (err) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      const message = status >= 500 ? 'Internal server error.' : String(err?.message ?? 'Request failed.');
      if (!res.headersSent) return sendJson(res, status, { error: message });
      res.end();
    }
  });
}
