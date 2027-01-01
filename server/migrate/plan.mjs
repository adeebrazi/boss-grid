// Non-destructive, dry-run-first migration planner for the exported public snapshot and local media.
// Strictly read-only on source files; never connects to MongoDB, Cloudinary, or Supabase.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { buildAssetSpec, validateJpegUpload } from '../cloudinary.mjs';
import { sha256BytesHex } from '../crypto.mjs';

function readJsonArray(filePath) {
  if (!existsSync(filePath)) return [];
  const data = JSON.parse(readFileSync(filePath, 'utf8'));
  return Array.isArray(data) ? data : [];
}

/**
 * Inspects a local image file read-only without mutating it.
 * @param {string} absPath
 * @param {'public' | 'avatars'} bucket
 * @param {string} name
 * @param {string} folderPrefix
 */
function inspectMediaFile(absPath, bucket, name, folderPrefix) {
  if (!existsSync(absPath)) {
    return { ok: false, reason: 'missing_file', bucket, name };
  }
  const stat = statSync(absPath);
  const bytes = readFileSync(absPath);
  const validation = validateJpegUpload(bytes, bucket);
  if (!validation.ok) {
    return { ok: false, reason: validation.error, status: validation.status, bucket, name, bytes: stat.size };
  }
  let assetSpec;
  try {
    assetSpec = buildAssetSpec(bucket, name, { folderPrefix });
  } catch (err) {
    return { ok: false, reason: err.message, bucket, name, bytes: stat.size };
  }
  return {
    ok: true,
    bucket,
    name,
    bytes: stat.size,
    sha256: sha256BytesHex(bytes),
    target: assetSpec,
  };
}

/**
 * Builds a complete dry-run migration plan from local exports and media.
 * @param {{ snapshotDir: string, mediaDir: string, folderPrefix?: string }} opts
 */
export function buildMigrationPlan(opts) {
  const snapshotDir = opts.snapshotDir;
  const mediaDir = opts.mediaDir;
  const folderPrefix = opts.folderPrefix ?? 'bossgrid';

  const catalogue = readJsonArray(join(snapshotDir, 'catalogue.json'));
  const clanCatalogue = readJsonArray(join(snapshotDir, 'clan_catalogue.json'));
  const sellers = readJsonArray(join(snapshotDir, 'sellers.json'));
  const waiting = readJsonArray(join(snapshotDir, 'catalogue_waiting.json'));
  const teamClans = readJsonArray(join(snapshotDir, 'clans.json'));

  const errors = [];
  const warnings = [];
  const seenTokens = new Set();
  const seenSellerCodes = new Set();
  const listings = [];
  const sellerDocs = [];
  const mediaSeen = new Set();
  const mediaPlan = [];

  const queueMedia = (bucket, name) => {
    if (!name) return;
    const key = `${bucket}:${name}`;
    if (mediaSeen.has(key)) return;
    mediaSeen.add(key);
    const filename = bucket === 'avatars' && !name.endsWith('.jpg') ? `${name}.jpg` : name;
    const baseDir = resolve(mediaDir);
    const absPath = resolve(bucket === 'avatars' ? join(mediaDir, 'avatars', filename) : join(mediaDir, filename));
    if (!absPath.startsWith(baseDir + sep)) {
      const err = { ok: false, reason: 'path_traversal_blocked', bucket, name: filename };
      errors.push({ kind: 'media', ...err });
      mediaPlan.push(err);
      return;
    }
    const inspected = inspectMediaFile(absPath, bucket, filename, folderPrefix);
    if (!inspected.ok) errors.push({ kind: 'media', ...inspected });
    mediaPlan.push(inspected);
  };

  for (const s of sellers) {
    if (!s?.code || typeof s.code !== 'string') {
      errors.push({ kind: 'seller', reason: 'missing_code', record: s });
      continue;
    }
    if (seenSellerCodes.has(s.code)) {
      errors.push({ kind: 'seller', reason: 'duplicate_code', code: s.code });
      continue;
    }
    seenSellerCodes.add(s.code);
    sellerDocs.push({
      sellerCode: s.code,
      displayUsername: s.name ?? null,
      registered: Boolean(s.registered),
      since: s.since ?? null,
      statsSnapshot: { listed: s.listed ?? 0, live: s.live ?? 0, sold: s.sold ?? 0, rating: s.rating ?? null, ratings: s.ratings ?? 0 },
      avatarAsset: s.avatar ? `${folderPrefix}/avatars/${s.avatar.toLowerCase()}` : null,
      migrationMeta: { source: 'public_snapshot', needsOwnerLinking: true },
    });
    if (s.avatar) queueMedia('avatars', s.avatar);
  }

  for (const r of catalogue) {
    if (!r?.token || typeof r.token !== 'string') {
      errors.push({ kind: 'account_listing', reason: 'missing_token', reference: r?.reference ?? null });
      continue;
    }
    if (seenTokens.has(r.token)) {
      errors.push({ kind: 'account_listing', reason: 'duplicate_token', token: r.token });
      continue;
    }
    seenTokens.add(r.token);
    const shots = Array.isArray(r.screenshots) ? r.screenshots : [];
    for (const s of shots) queueMedia('public', s);
    listings.push({
      kind: 'account',
      reference: r.reference ?? null,
      token: r.token,
      townHall: Number(r.townHall ?? 0),
      xp: Number(r.xp ?? 0),
      warStars: r.warStars ?? null,
      gems: r.gems ?? null,
      heroLevels: r.heroLevels ?? {},
      items: Array.isArray(r.items) ? r.items : [],
      available: Boolean(r.available),
      checks: r.checks ?? {},
      sellerCode: r.seller ?? null,
      screenshotKeys: shots.map((s) => `${folderPrefix}/public/${s.replace(/\.jpg$/i, '').toLowerCase()}`),
      expectedPrice: null,
      tagEnc: null,
      status: 'needs_private_reentry',
      migrationMeta: { source: 'public_snapshot', missingPrivateFields: ['sellerId', 'expectedPrice', 'tagEnc', 'name', 'notes', 'privateNote'] },
    });
  }

  for (const c of clanCatalogue) {
    if (!c?.token || typeof c.token !== 'string') {
      errors.push({ kind: 'clan_listing', reason: 'missing_token', id: c?.id ?? null });
      continue;
    }
    if (seenTokens.has(c.token)) {
      errors.push({ kind: 'clan_listing', reason: 'duplicate_token', token: c.token });
      continue;
    }
    seenTokens.add(c.token);
    const shots = Array.isArray(c.screenshots) ? c.screenshots : [];
    for (const s of shots) queueMedia('public', s);
    listings.push({
      kind: 'clan',
      legacyId: c.id ?? null,
      token: c.token,
      clanLevel: c.level ?? null,
      league: c.league ?? '',
      members: c.members ?? null,
      capitalHall: c.capitalHall ?? null,
      warWins: c.warWins ?? null,
      note: c.note ?? '',
      items: Array.isArray(c.items) ? c.items : [],
      available: Boolean(c.available),
      checks: c.checks ?? {},
      sellerCode: c.seller ?? null,
      screenshotKeys: shots.map((s) => `${folderPrefix}/public/${s.replace(/\.jpg$/i, '').toLowerCase()}`),
      expectedPrice: null,
      tagEnc: null,
      status: 'needs_private_reentry',
      migrationMeta: { source: 'public_snapshot', missingPrivateFields: ['sellerId', 'expectedPrice', 'tagEnc', 'name', 'privateNote'] },
    });
  }

  if (catalogue.length && listings.some((l) => l.status === 'needs_private_reentry')) {
    warnings.push('Public snapshot lacks private fields (sellerId, expectedPrice, tagEnc, in-game names, chats, orders, auth users).');
  }

  const validMedia = mediaPlan.filter((m) => m.ok);
  const totalBytes = validMedia.reduce((sum, m) => sum + (m.bytes ?? 0), 0);

  return {
    mode: 'dry-run',
    generatedAt: new Date().toISOString(),
    sourceSummary: {
      catalogue: catalogue.length,
      clanCatalogue: clanCatalogue.length,
      sellers: sellers.length,
      catalogueWaiting: waiting.length,
      teamClans: teamClans.length,
    },
    planSummary: {
      listings: listings.length,
      sellers: sellerDocs.length,
      mediaTotal: mediaPlan.length,
      mediaValid: validMedia.length,
      mediaInvalidOrMissing: mediaPlan.length - validMedia.length,
      mediaTotalBytes: totalBytes,
      errorCount: errors.length,
      warningCount: warnings.length,
    },
    warnings,
    errors,
    documents: { sellers: sellerDocs, listings },
    media: mediaPlan,
  };
}
