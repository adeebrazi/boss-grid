// MongoDB-shaped repository interfaces + deterministic in-memory implementation for tests and local parity checks.
// Collection names match COLLECTION_MAPPINGS in ../mappings.mjs so swapping in `mongodb` Db is a 1:1 drop-in.

/**
 * @typedef {{
 *   id: string,
 *   role: 'buyer' | 'seller' | 'trader' | 'admin' | 'super_admin',
 *   email?: string,
 *   sellerCode?: string | null,
 *   sellerName?: string | null,
 *   avatar?: string | null,
 * }} ProfileRecord
 *
 * @typedef {{
 *   id: number,
 *   kind: 'account' | 'clan',
 *   sellerId: string,
 *   token: string,
 *   status: string,
 *   townHall?: number,
 *   xp?: number,
 *   warStars?: number | null,
 *   items?: string[],
 *   coverPhoto?: number | null,
 *   evidenceOk?: boolean,
 *   ownershipOk?: boolean,
 *   expectedPrice?: number | null,
 *   heroLevels?: Record<string, number>,
 *   gems?: number | null,
 *   clanLevel?: number,
 *   clanLeague?: string,
 *   clanMembers?: number,
 *   notes?: string,
 *   capitalHall?: number | null,
 *   warWins?: number | null,
 *   createdAt: string | Date,
 *   name?: string,
 *   tagEnc?: string | null,
 * }} ListingRecord
 *
 * @typedef {{ id: number, listingId: number, status: string, publicPath?: string | null, originalPath?: string | null }} PhotoRecord
 * @typedef {{ id: number, listingId: number, sellerId: string, status: string }} OrderRecord
 * @typedef {{ userId: string, status: string }} SellerApplicationRecord
 * @typedef {{ sellerId: string, stars: number }} RatingRecord
 * @typedef {{ id: number, name: string, level: number, league: string, members: number, note: string, price?: number | null }} TeamClanRecord
 */

/**
 * In-memory implementation mirroring the exact read contract a MongoDB repository must expose:
 *   - listProfiles(), listListings(), listPhotos(), listOrders(),
 *     listSellerApplications(), listRatings(), listTeamClans(), listOwnerEmails()
 *
 * Never mutates caller arrays or objects.
 * @param {{
 *   profiles?: ProfileRecord[],
 *   listings?: ListingRecord[],
 *   photos?: PhotoRecord[],
 *   orders?: OrderRecord[],
 *   sellerApplications?: SellerApplicationRecord[],
 *   ratings?: RatingRecord[],
 *   teamClans?: TeamClanRecord[],
 *   ownerEmails?: string[],
 * }} [seed]
 */
export function createInMemoryPublicRepository(seed = {}) {
  const clone = (rows) => structuredClone(rows ?? []);
  const profiles = clone(seed.profiles);
  const listings = clone(seed.listings);
  const photos = clone(seed.photos);
  const orders = clone(seed.orders);
  const sellerApplications = clone(seed.sellerApplications);
  const ratings = clone(seed.ratings);
  const teamClans = clone(seed.teamClans);
  const ownerEmails = clone(seed.ownerEmails).map((e) => String(e).trim().toLowerCase());

  return Object.freeze({
    async listProfiles() { return clone(profiles); },
    async listListings(opts = {}) {
      return clone(listings).map((l) => {
        if (opts.includePrice === true) return l;
        const copy = { ...l };
        delete copy.expectedPrice;
        return copy;
      });
    },
    async listPhotos() { return clone(photos); },
    async listOrders() { return clone(orders); },
    async listSellerApplications() { return clone(sellerApplications); },
    async listRatings() { return clone(ratings); },
    async listTeamClans() { return clone(teamClans); },
    async listOwnerEmails() { return clone(ownerEmails); },
  });
}

/**
 * Explicit contract helper documenting the MongoDB collections used by the public-read vertical slice.
 */
export const PUBLIC_READ_COLLECTIONS = Object.freeze([
  'profiles',
  'listings',
  'photos',
  'orders',
  'seller_applications',
  'ratings',
  'clans',
  'owner_emails',
]);
