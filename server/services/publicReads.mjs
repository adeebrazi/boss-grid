// Public read vertical slice implementing exact SQL parity with:
//   - supabase/046-listed-until-paid.sql (public.catalogue, public.clan_catalogue)
//   - supabase/002-roles-listings-chat.sql (public.catalogue_waiting)
//   - supabase/037-profile-pictures.sql (public.sellers)
//   - supabase/006-admin-listing-and-orders.sql (bg.is_admin_user)
//   - supabase/schema.sql (public.clans public column projection)
//
// Privacy invariants:
//   - Visitors (principal === null) ALWAYS receive price: null.
//   - Private fields (sellerId, expectedPrice, tagEnc, in-game name, privateNote, originalPath, email, phoneEnc, role)
//     are NEVER emitted in any public projection.
//   - Soft-deleted rows (deletedAt != null) are excluded everywhere.
//   - Malformed/private/traversal photo or avatar paths are dropped safely (never crash or leak).
import { buildPublicImageUrl } from '../cloudinary.mjs';

const LIVE_STATUSES = new Set(['listing_approved', 'availability_confirmed']);
const INACTIVE_STATUSES = new Set(['rejected', 'withheld', 'withdrawn']);
const HELD_ORDER_STATUSES = new Set(['payment_received', 'handover']);
const ITEM_ID_RE = /^[a-z0-9][a-z0-9_-]{0,99}$/i;
const HERO_KEY_RE = /^[a-z][a-z0-9_]{0,49}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_ITEMS = 1000;
const MAX_HERO_KEYS = 50;

const notDeleted = (row) => Boolean(row) && row.deletedAt == null;

// Strictly sanitizes public listing `items` (matches text[] IDs from src/lib/coc.json).
// Drops objects, non-strings, URLs/paths, control chars, and duplicates; caps length.
function sanitizeItems(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const entry of raw) {
    if (out.length >= MAX_ITEMS) break;
    if (typeof entry !== 'string' || !ITEM_ID_RE.test(entry)) continue;
    if (seen.has(entry)) continue;
    seen.add(entry);
    out.push(entry);
  }
  return out;
}

// Strictly sanitizes `heroLevels` per supabase/024-hero-levels-gems-private-sellers.sql:
// plain object only, safe hero keys only (no prototype keys), numeric values in [1, 200].
function sanitizeHeroLevels(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const proto = Object.getPrototypeOf(raw);
  if (proto !== Object.prototype && proto !== null) return {};
  /** @type {Record<string, number>} */
  const out = {};
  let count = 0;
  for (const key of Object.keys(raw)) {
    if (count >= MAX_HERO_KEYS) break;
    if (FORBIDDEN_KEYS.has(key) || !HERO_KEY_RE.test(key)) continue;
    const val = raw[key];
    if (typeof val !== 'number' || !Number.isFinite(val) || val < 1 || val > 200) continue;
    out[key] = val;
    count++;
  }
  return out;
}

// Matches bg.is_admin_user() + hardened emailVerified requirement:
// never trusts stored role === 'super_admin' (only verified email in ownerEmails grants super_admin).
function isAdminUser(profile, ownerEmails) {
  if (!notDeleted(profile)) return false;
  if (profile.role === 'admin' && profile.emailVerified === true) return true;
  const email = String(profile.email ?? '').trim().toLowerCase();
  return Boolean(email && profile.emailVerified === true && ownerEmails.has(email));
}

function websitePrice(expectedPrice, isAuthenticated) {
  if (!isAuthenticated) return null;
  if (expectedPrice == null) return null;
  const num = Number(expectedPrice);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 1.3) : null;
}

function formatReference(id) {
  return `BG-${String(id).padStart(4, '0')}`;
}

function approvedScreenshotUrls(photos, listingId, coverPhoto, mediaOpts) {
  const valid = photos
    .filter((p) => notDeleted(p) && p.listingId === listingId && p.status === 'approved' && typeof p.publicPath === 'string' && p.publicPath.length > 0)
    .sort((a, b) => {
      const aNotCover = a.id === coverPhoto ? 0 : 1;
      const bNotCover = b.id === coverPhoto ? 0 : 1;
      if (aNotCover !== bNotCover) return aNotCover - bNotCover;
      return a.id - b.id;
    });

  const urls = [];
  for (const p of valid) {
    try {
      urls.push(buildPublicImageUrl('public', p.publicPath, mediaOpts));
    } catch {
      // Skip malformed, non-UUID, traversal, or private asset paths safely.
    }
  }
  return urls;
}

function safeAvatarUrl(avatar, mediaOpts) {
  if (typeof avatar !== 'string' || !avatar.trim()) return null;
  try {
    return buildPublicImageUrl('avatars', avatar, mediaOpts);
  } catch {
    return null;
  }
}

function safeIsoDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : null;
}

function isSellerRegistered(sellerId, profileById, approvedSellerIds, ownerEmails) {
  return approvedSellerIds.has(sellerId) || isAdminUser(profileById.get(sellerId), ownerEmails);
}

// CUTOVER BLOCKER: loadSnapshot performs unbounded whole-collection reads across all 8 collections.
// Acceptable ONLY for local parity tests / small snapshots. Before production cutover, replace with
// bounded, indexed MongoDB aggregation pipelines with explicit pagination ($limit/$skip or cursor).
async function loadSnapshot(repo, { includePrice = false } = {}) {
  const [rawProfiles, rawListings, rawPhotos, rawOrders, rawApps, rawRatings, rawTeamClans, ownerEmailsList] = await Promise.all([
    repo.listProfiles(),
    repo.listListings({ includePrice }),
    repo.listPhotos(),
    repo.listOrders(),
    repo.listSellerApplications(),
    repo.listRatings(),
    repo.listTeamClans(),
    repo.listOwnerEmails(),
  ]);
  const profiles = rawProfiles.filter(notDeleted);
  const listings = rawListings.filter(notDeleted);
  const photos = rawPhotos.filter(notDeleted);
  const orders = rawOrders.filter(notDeleted);
  const sellerApplications = rawApps.filter(notDeleted);
  const ratings = rawRatings.filter(notDeleted);
  const teamClans = rawTeamClans.filter(notDeleted);

  const profileById = new Map(profiles.map((p) => [p.id, p]));
  const approvedSellerIds = new Set(sellerApplications.filter((a) => a.status === 'approved').map((a) => a.userId));
  const heldListingIds = new Set(orders.filter((o) => HELD_ORDER_STATUSES.has(o.status)).map((o) => o.listingId));
  const ownerEmails = new Set((ownerEmailsList ?? []).map((e) => String(e).trim().toLowerCase()));
  return { profiles, listings, photos, orders, ratings, teamClans, profileById, approvedSellerIds, heldListingIds, ownerEmails };
}

/**
 * Returns { profiles, waiting } matching public.catalogue + public.catalogue_waiting.
 * @param {ReturnType<import('../repositories/interfaces.mjs').createInMemoryPublicRepository>} repo
 * @param {{ principal?: { id: string, role: string } | null, mediaOpts?: { cloudName?: string, folderPrefix?: string } }} [opts]
 */
export async function getCatalogue(repo, opts = {}) {
  const isAuthenticated = Boolean(opts.principal && opts.principal.role !== 'visitor');
  const mediaOpts = opts.mediaOpts ?? {};
  const { listings, photos, profileById, approvedSellerIds, heldListingIds, ownerEmails } = await loadSnapshot(repo, { includePrice: isAuthenticated });

  const profiles = [];
  /** @type {Record<string, number>} */
  const waiting = {};

  for (const l of listings) {
    if (l.kind !== 'account') continue;
    if (!profileById.has(l.sellerId)) continue; // cascade: deleted seller hides listing & waiting count
    const shots = approvedScreenshotUrls(photos, l.id, l.coverPhoto ?? null, mediaOpts);

    if (shots.length === 0) {
      if (!INACTIVE_STATUSES.has(l.status) && l.townHall != null) {
        const key = String(l.townHall);
        waiting[key] = (waiting[key] ?? 0) + 1;
      }
      continue;
    }

    if (!LIVE_STATUSES.has(l.status)) continue;
    if (heldListingIds.has(l.id)) continue;

    const sellerProfile = profileById.get(l.sellerId);
    profiles.push({
      reference: formatReference(l.id),
      token: l.token,
      townHall: l.townHall,
      xp: l.xp,
      warStars: l.warStars ?? null,
      items: sanitizeItems(l.items),
      screenshots: shots,
      checks: {
        sellerRegistration: isSellerRegistered(l.sellerId, profileById, approvedSellerIds, ownerEmails),
        evidenceReview: Boolean(l.evidenceOk),
        ownership: Boolean(l.ownershipOk),
      },
      available: l.status === 'availability_confirmed',
      price: websitePrice(l.expectedPrice, isAuthenticated),
      heroLevels: sanitizeHeroLevels(l.heroLevels),
      gems: l.gems ?? null,
      seller: sellerProfile?.sellerCode ?? null,
    });
  }

  return { profiles, waiting };
}

/**
 * Returns { listedClans, teamClans } matching public.clan_catalogue + public.clans (public columns only).
 * @param {ReturnType<import('../repositories/interfaces.mjs').createInMemoryPublicRepository>} repo
 * @param {{ principal?: { id: string, role: string } | null, mediaOpts?: { cloudName?: string, folderPrefix?: string } }} [opts]
 */
export async function getClans(repo, opts = {}) {
  const isAuthenticated = Boolean(opts.principal && opts.principal.role !== 'visitor');
  const mediaOpts = opts.mediaOpts ?? {};
  const { listings, photos, teamClans, profileById, approvedSellerIds, heldListingIds, ownerEmails } = await loadSnapshot(repo, { includePrice: isAuthenticated });

  const listedClans = [];
  for (const l of listings) {
    if (l.kind !== 'clan') continue;
    if (!profileById.has(l.sellerId)) continue; // cascade: deleted seller hides listing
    if (!LIVE_STATUSES.has(l.status)) continue;
    if (heldListingIds.has(l.id)) continue;
    const shots = approvedScreenshotUrls(photos, l.id, l.coverPhoto ?? null, mediaOpts);
    if (shots.length === 0) continue;

    const sellerProfile = profileById.get(l.sellerId);
    listedClans.push({
      id: l.id,
      token: l.token,
      level: l.clanLevel,
      league: l.clanLeague ?? '',
      members: l.clanMembers ?? 0,
      note: l.notes ?? '',
      items: sanitizeItems(l.items),
      screenshots: shots,
      checks: {
        sellerRegistration: isSellerRegistered(l.sellerId, profileById, approvedSellerIds, ownerEmails),
        evidenceReview: Boolean(l.evidenceOk),
        ownership: Boolean(l.ownershipOk),
      },
      available: l.status === 'availability_confirmed',
      price: websitePrice(l.expectedPrice, isAuthenticated),
      seller: sellerProfile?.sellerCode ?? null,
      capitalHall: l.capitalHall ?? null,
      warWins: l.warWins ?? null,
    });
  }

  // Exact public column projection of public.clans (price is intentionally never selected).
  const safeTeamClans = teamClans
    .map((c) => ({
      id: c.id,
      name: c.name,
      level: c.level,
      league: c.league ?? '',
      members: c.members ?? 0,
      note: c.note ?? '',
    }))
    .sort((a, b) => b.level - a.level);

  return { listedClans, teamClans: safeTeamClans };
}

/**
 * Returns public seller summary records matching public.sellers (037-profile-pictures.sql).
 * Sorted by sold desc, then listed desc (matching src/lib/catalogue.ts).
 * @param {ReturnType<import('../repositories/interfaces.mjs').createInMemoryPublicRepository>} repo
 * @param {{ mediaOpts?: { cloudName?: string, folderPrefix?: string } }} [opts]
 */
export async function getSellers(repo, opts = {}) {
  const mediaOpts = opts.mediaOpts ?? {};
  const { profiles, listings, orders, ratings, profileById, approvedSellerIds, ownerEmails } = await loadSnapshot(repo, { includePrice: false });

  const out = [];
  for (const p of profiles) {
    const mine = listings.filter((l) => l.sellerId === p.id);
    const activeListings = mine.filter((l) => !INACTIVE_STATUSES.has(l.status));
    const liveCount = mine.filter((l) => LIVE_STATUSES.has(l.status)).length;
    const soldCount = orders.filter((o) => o.sellerId === p.id && o.status === 'completed').length;

    if (activeListings.length === 0 && soldCount === 0) continue;

    const dates = mine.map((l) => safeIsoDate(l.createdAt)).filter(Boolean).sort();

    const sellerRatings = ratings
      .filter((r) => r.sellerId === p.id)
      .map((r) => Number(r.stars))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
    const ratingCount = sellerRatings.length;
    const avgRating = ratingCount > 0
      ? Math.round((sellerRatings.reduce((sum, n) => sum + n, 0) / ratingCount) * 10) / 10
      : null;

    out.push({
      code: p.sellerCode ?? null,
      registered: isSellerRegistered(p.id, profileById, approvedSellerIds, ownerEmails),
      since: dates[0] ?? null,
      listed: activeListings.length,
      live: liveCount,
      sold: soldCount,
      rating: avgRating,
      ratings: ratingCount,
      name: p.sellerName ?? null,
      avatar: safeAvatarUrl(p.avatar ?? null, mediaOpts),
    });
  }

  return out.sort((a, b) => b.sold - a.sold || b.listed - a.listed);
}
