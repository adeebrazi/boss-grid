// Cloudinary media contract & local signing helpers (zero network calls).
// Replaces Cloudflare R2 + Cloudflare Images while preserving exact public vs. private boundaries.
import { createHash } from 'node:crypto';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CLOUD_NAME_RE = /^[a-z0-9_-]{2,64}$/i;
const FOLDER_PREFIX_RE = /^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i;

function normalizeFolderPrefix(raw) {
  const prefix = String(raw ?? 'bossgrid').trim().replace(/^\/+|\/+$/g, '');
  if (!FOLDER_PREFIX_RE.test(prefix)) {
    throw new Error('Invalid Cloudinary folderPrefix.');
  }
  return prefix;
}
const MAX_LISTING_BYTES = 4 * 1024 * 1024;
const MAX_SMALL_BYTES = 1024 * 1024;

export const MEDIA_POLICIES = Object.freeze({
  public: Object.freeze({ folder: 'public', deliveryType: 'upload', maxBytes: MAX_LISTING_BYTES, requiresAuthRead: false }),
  avatars: Object.freeze({ folder: 'avatars', deliveryType: 'upload', maxBytes: MAX_SMALL_BYTES, requiresAuthRead: false }),
  originals: Object.freeze({ folder: 'originals', deliveryType: 'authenticated', maxBytes: MAX_LISTING_BYTES, requiresAuthRead: true }),
  chat: Object.freeze({ folder: 'chat', deliveryType: 'authenticated', maxBytes: MAX_SMALL_BYTES, requiresAuthRead: true }),
});

/**
 * Checks JPEG magic bytes (FF D8 FF) and size cap matching worker/index.ts.
 * @param {Uint8Array | Buffer} bytes
 * @param {keyof typeof MEDIA_POLICIES} bucket
 */
export function validateJpegUpload(bytes, bucket) {
  const policy = MEDIA_POLICIES[bucket];
  if (!policy) return { ok: false, status: 400, error: 'Unknown media bucket.' };
  if (!bytes || bytes.byteLength === 0) return { ok: false, status: 400, error: 'Empty file.' };
  if (bytes.byteLength > policy.maxBytes) {
    return {
      ok: false,
      status: 413,
      error: policy.maxBytes === MAX_LISTING_BYTES ? 'Photos can be at most 4 MB.' : 'The picture must be under 1 MB.',
    };
  }
  if (bytes.byteLength < 3 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) {
    return { ok: false, status: 415, error: 'Only JPEG pictures can be stored.' };
  }
  return { ok: true, status: 200 };
}

/**
 * Maps legacy R2 keys/names to deterministic Cloudinary public_id and delivery type.
 * Rejects path traversal and non-UUID names.
 * @param {keyof typeof MEDIA_POLICIES} bucket
 * @param {string} id UUID (with or without .jpg)
 * @param {{ folderPrefix?: string, ownerId?: string }} [opts]
 */
export function buildAssetSpec(bucket, id, opts = {}) {
  const policy = MEDIA_POLICIES[bucket];
  if (!policy) throw new Error(`Unknown media bucket: ${bucket}`);
  const cleanId = String(id).replace(/\.jpg$/i, '').toLowerCase();
  if (!UUID_RE.test(cleanId)) throw new Error('Asset identifier must be a valid UUID.');
  const prefix = normalizeFolderPrefix(opts.folderPrefix);
  if (bucket === 'originals') {
    const owner = String(opts.ownerId ?? '').toLowerCase();
    if (!UUID_RE.test(owner)) throw new Error('ownerId must be a valid UUID for originals.');
    return {
      publicId: `${prefix}/originals/${owner}/${cleanId}`,
      deliveryType: policy.deliveryType,
      resourceType: 'image',
      format: 'jpg',
      requiresAuthRead: policy.requiresAuthRead,
      maxBytes: policy.maxBytes,
    };
  }
  return {
    publicId: `${prefix}/${policy.folder}/${cleanId}`,
    deliveryType: policy.deliveryType,
    resourceType: 'image',
    format: 'jpg',
    requiresAuthRead: policy.requiresAuthRead,
    maxBytes: policy.maxBytes,
  };
}

/**
 * Computes Cloudinary SHA-1 API signature over sorted parameters per Cloudinary docs.
 * Server-only helper — never send apiSecret to the browser.
 * @param {Record<string, string | number | boolean>} params
 * @param {string} apiSecret
 */
export function signCloudinaryParams(params, apiSecret) {
  if (!apiSecret) throw new Error('CLOUDINARY_API_SECRET is required to sign parameters.');
  const canonical = Object.entries(params)
    .filter(([k, v]) => k !== 'file' && k !== 'signature' && k !== 'api_key' && v !== undefined && v !== null && v !== '')
    // ASCII code-unit sort avoids locale-dependent ordering differences across hosts.
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('&');
  return createHash('sha1').update(`${canonical}${apiSecret}`, 'utf8').digest('hex');
}

/**
 * Maps a public listing screenshot or seller avatar UUID to a Cloudinary delivery URL.
 * Strictly refuses private buckets (`originals`, `chat`) and non-UUID identifiers.
 * When cloudName is not configured yet, returns the legacy relative `/img/...` path.
 * @param {'public' | 'avatars'} bucket
 * @param {string} id UUID (with or without .jpg)
 * @param {{ cloudName?: string, folderPrefix?: string, small?: boolean }} [opts]
 */
export function buildPublicImageUrl(bucket, id, opts = {}) {
  if (bucket !== 'public' && bucket !== 'avatars') {
    throw new Error(`Refusing to generate public URL for private or unknown bucket "${bucket}".`);
  }
  const cleanId = String(id).replace(/\.jpg$/i, '').toLowerCase();
  if (!UUID_RE.test(cleanId)) throw new Error('Asset identifier must be a valid UUID.');
  if (!opts.cloudName) {
    const base = bucket === 'avatars' ? `/img/avatars/${cleanId}.jpg` : `/img/${cleanId}.jpg`;
    return opts.small && bucket === 'public' ? `${base}?small` : base;
  }
  if (!CLOUD_NAME_RE.test(opts.cloudName)) throw new Error('Invalid Cloudinary cloudName.');
  const prefix = normalizeFolderPrefix(opts.folderPrefix);
  const transform = opts.small ? 'w_640,f_webp,q_75/' : '';
  return `https://res.cloudinary.com/${opts.cloudName}/image/upload/${transform}${prefix}/${bucket}/${cleanId}.jpg`;
}

/**
 * Builds deterministic contract metadata for private/authenticated assets (originals, chat).
 * NOTE: Live authenticated CDN URLs must be generated by the official `cloudinary` SDK once installed;
 * `signatureHint` is only a local contract fingerprint, never a live CDN signature.
 * TTL is capped at 15 minutes (900 s) so leaked URLs expire quickly.
 * @param {ReturnType<typeof buildAssetSpec>} spec
 * @param {{ cloudName: string, apiSecret: string, ttlSeconds?: number, nowSeconds?: number }} opts
 */
export function buildSignedReadSpec(spec, opts) {
  if (!opts.cloudName || !opts.apiSecret) throw new Error('Cloudinary cloudName and apiSecret are required.');
  const ttl = Math.min(Math.max(Number(opts.ttlSeconds ?? 300), 30), 900);
  const expiresAt = Math.floor(opts.nowSeconds ?? Date.now() / 1000) + ttl;
  const path = `${spec.publicId}.${spec.format}`;
  const sigInput = `t=${expiresAt}&type=${spec.deliveryType}&public_id=${path}`;
  const token = createHash('sha1').update(`${sigInput}${opts.apiSecret}`, 'utf8').digest('hex').slice(0, 16);
  return {
    cloudName: opts.cloudName,
    deliveryType: spec.deliveryType,
    publicId: spec.publicId,
    expiresAt,
    signatureHint: token,
    transformation: spec.deliveryType === 'upload' ? 'w_640,f_webp,q_75' : null,
  };
}
