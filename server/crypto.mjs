// Field-level encryption (AES-256-GCM) with versioned envelopes and constant-time comparison helpers.
// Replaces Postgres pgcrypto + Supabase Vault (bg_key). Never accepts or returns hardcoded keys.
import { createCipheriv, createHash, createDecipheriv, randomBytes, timingSafeEqual } from 'node:crypto';

const IV_BYTES = 12;
const KEY_BYTES = 32;
const TAG_BYTES = 16;

/** @param {string} keyBase64 */
export function decodeMasterKey(keyBase64) {
  if (typeof keyBase64 !== 'string' || !keyBase64.trim()) {
    throw new Error('FIELD_ENCRYPTION_KEY is required.');
  }
  const key = Buffer.from(keyBase64.trim(), 'base64');
  if (key.length !== KEY_BYTES) {
    throw new Error(`FIELD_ENCRYPTION_KEY must decode to exactly ${KEY_BYTES} bytes.`);
  }
  return key;
}

/**
 * Encrypts UTF-8 text into a versioned envelope: `<version>:<ivB64>:<tagB64>:<cipherB64>`.
 * @param {string} plaintext
 * @param {string} keyBase64
 * @param {string} [version]
 */
export function encryptField(plaintext, keyBase64, version = 'v1') {
  if (typeof plaintext !== 'string') throw new TypeError('plaintext must be a string');
  if (!/^[a-z0-9_-]{1,16}$/i.test(version)) throw new Error('Invalid key version label.');
  const key = decodeMasterKey(keyBase64);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${version}:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts a versioned AES-256-GCM envelope. Fails closed on malformed input or authentication tag mismatch.
 * @param {string} envelope
 * @param {Record<string, string>} keyRing Map of keyVersion -> base64 32-byte key
 */
export function decryptField(envelope, keyRing) {
  if (typeof envelope !== 'string') throw new Error('Encrypted value must be a string.');
  const parts = envelope.split(':');
  if (parts.length !== 4) throw new Error('Malformed encrypted envelope.');
  const [version, ivB64, tagB64, cipherB64] = parts;
  const keyBase64 = keyRing?.[version];
  if (!keyBase64) throw new Error(`Missing encryption key for version "${version}".`);
  const key = decodeMasterKey(keyBase64);
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const data = Buffer.from(cipherB64, 'base64');
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new Error('Invalid IV or auth tag length.');
  const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: TAG_BYTES });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

/**
 * Deterministic SHA-256 hex digest of UTF-8 text (used for deduplication like tag_hash, never for passwords).
 * @param {string} value
 */
export function sha256Hex(value) {
  return createHash('sha256').update(String(value), 'utf8').digest('hex');
}

/**
 * Deterministic SHA-256 hex digest of raw bytes (matches standard sha256sum output for files).
 * @param {Uint8Array | Buffer} bytes
 */
export function sha256BytesHex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Constant-time string comparison for webhook/internal secret digests.
 * @param {string} a
 * @param {string} b
 */
export function safeEqual(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}
