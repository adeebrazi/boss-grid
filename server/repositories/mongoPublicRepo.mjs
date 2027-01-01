// MongoDB-compatible public-read repository adapter (zero runtime dependency on `mongodb`).
// Accepts any MongoDB `Db`-like object providing `collection(name).find(filter, { projection }).toArray()`.
// Enforces explicit allowlist projections and soft-delete filters AT THE QUERY LAYER so private fields
// (tagEnc, phoneEnc, whatsappEnc, privateNote, originalPath, team-clan price, etc.) are never even fetched.

const NOT_DELETED = Object.freeze({ deletedAt: null });

export const PUBLIC_PROJECTIONS = Object.freeze({
  profiles: Object.freeze({
    _id: 0, id: 1, role: 1, email: 1, emailVerified: 1, sellerCode: 1, sellerName: 1, avatar: 1,
  }),
  listingsPublic: Object.freeze({
    _id: 0, id: 1, kind: 1, sellerId: 1, token: 1, status: 1, townHall: 1, xp: 1, warStars: 1,
    items: 1, coverPhoto: 1, evidenceOk: 1, ownershipOk: 1, heroLevels: 1, gems: 1,
    clanLevel: 1, clanLeague: 1, clanMembers: 1, notes: 1, capitalHall: 1, warWins: 1, createdAt: 1,
  }),
  listingsWithPrice: Object.freeze({
    _id: 0, id: 1, kind: 1, sellerId: 1, token: 1, status: 1, townHall: 1, xp: 1, warStars: 1,
    items: 1, coverPhoto: 1, evidenceOk: 1, ownershipOk: 1, expectedPrice: 1, heroLevels: 1, gems: 1,
    clanLevel: 1, clanLeague: 1, clanMembers: 1, notes: 1, capitalHall: 1, warWins: 1, createdAt: 1,
  }),
  photos: Object.freeze({ _id: 0, id: 1, listingId: 1, status: 1, publicPath: 1 }),
  orders: Object.freeze({ _id: 0, id: 1, listingId: 1, sellerId: 1, status: 1 }),
  sellerApplications: Object.freeze({ _id: 0, userId: 1, status: 1 }),
  ratings: Object.freeze({ _id: 0, sellerId: 1, stars: 1 }),
  clans: Object.freeze({ _id: 0, id: 1, name: 1, level: 1, league: 1, members: 1, note: 1 }),
  ownerEmails: Object.freeze({ _id: 0, email: 1 }),
});

/**
 * Wraps a MongoDB `Db` (or compatible test fake) with strict public-read allowlist projections.
 * @param {{ collection: (name: string) => { find: (filter: Record<string, unknown>, opts: { projection: Record<string, number> }) => { toArray: () => Promise<Record<string, unknown>[]> } } }} db
 */
export function createMongoPublicRepository(db) {
  if (!db || typeof db.collection !== 'function') {
    throw new Error('A MongoDB Db-compatible object with collection() is required.');
  }

  const query = (name, filter, projection) =>
    db.collection(name).find({ ...NOT_DELETED, ...filter }, { projection }).toArray();

  return Object.freeze({
    async listProfiles() {
      return query('profiles', {}, PUBLIC_PROJECTIONS.profiles);
    },
    async listListings(opts = {}) {
      const projection = opts.includePrice === true ? PUBLIC_PROJECTIONS.listingsWithPrice : PUBLIC_PROJECTIONS.listingsPublic;
      return query('listings', { status: { $nin: ['rejected', 'withheld', 'withdrawn'] } }, projection);
    },
    async listPhotos() {
      return query('photos', { status: 'approved' }, PUBLIC_PROJECTIONS.photos);
    },
    async listOrders() {
      return query('orders', { status: { $in: ['payment_received', 'handover', 'completed'] } }, PUBLIC_PROJECTIONS.orders);
    },
    async listSellerApplications() {
      return query('seller_applications', { status: 'approved' }, PUBLIC_PROJECTIONS.sellerApplications);
    },
    async listRatings() {
      return query('ratings', {}, PUBLIC_PROJECTIONS.ratings);
    },
    async listTeamClans() {
      return query('clans', {}, PUBLIC_PROJECTIONS.clans);
    },
    async listOwnerEmails() {
      const docs = await db.collection('owner_emails').find({}, { projection: PUBLIC_PROJECTIONS.ownerEmails }).toArray();
      return docs.map((d) => String(d.email ?? '').trim().toLowerCase()).filter(Boolean);
    },
  });
}
