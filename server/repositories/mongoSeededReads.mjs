// Bounded read-only MongoDB queries for the imported collections (`listings`, `orders`, `sellers`).
// Enforces live status filtering, held-order exclusion (046-listed-until-paid.sql),
// strict allowlist projections, and explicit limits; zero private fields emitted.

const DEFAULT_LIMIT = 200;
const LIVE_STATUSES = ['listing_approved', 'availability_confirmed'];
const HELD_ORDER_STATUSES = ['payment_received', 'handover'];

const LISTING_PROJECTION = Object.freeze({
  _id: 0,
  kind: 1,
  legacyId: 1,
  reference: 1,
  token: 1,
  townHall: 1,
  xp: 1,
  warStars: 1,
  gems: 1,
  heroLevels: 1,
  items: 1,
  available: 1,
  checks: 1,
  sellerCode: 1,
  screenshots: 1,
  clanLevel: 1,
  league: 1,
  members: 1,
  capitalHall: 1,
  warWins: 1,
  note: 1,
  expectedPrice: 1,
});

const SELLER_PROJECTION = Object.freeze({
  _id: 0,
  sellerCode: 1,
  displayUsername: 1,
  registered: 1,
  since: 1,
  statsSnapshot: 1,
  avatarUrl: 1,
});

/** @param {import('mongodb').Db} db */
export function createMongoImportedPublicHandlers(db) {
  async function heldListingIds() {
    const held = await db
      .collection('orders')
      .find({ status: { $in: HELD_ORDER_STATUSES } }, { projection: { _id: 0, listingId: 1 } })
      .limit(DEFAULT_LIMIT)
      .toArray();
    return new Set(held.map((o) => o.listingId));
  }

  return {
    async catalogue({ includePrice = false } = {}) {
      const [docs, held] = await Promise.all([
        db.collection('listings')
          .find({ kind: 'account', status: { $in: LIVE_STATUSES } }, { projection: LISTING_PROJECTION })
          .sort({ legacyId: -1 })
          .limit(DEFAULT_LIMIT)
          .toArray(),
        heldListingIds(),
      ]);

      const profiles = docs
        .filter((d) => !held.has(d.legacyId) && Array.isArray(d.screenshots) && d.screenshots.length > 0)
        .map((d) => ({
          reference: d.reference ?? null,
          token: d.token,
          townHall: Number(d.townHall ?? 0),
          xp: Number(d.xp ?? 0),
          warStars: d.warStars ?? null,
          items: Array.isArray(d.items) ? d.items : [],
          screenshots: d.screenshots,
          checks: d.checks ?? { sellerRegistration: false, evidenceReview: false, ownership: false },
          available: Boolean(d.available),
          price: includePrice && Number(d.expectedPrice) > 0 ? Math.round(Number(d.expectedPrice) * 1.3) : null,
          heroLevels: d.heroLevels ?? {},
          gems: d.gems ?? null,
          seller: d.sellerCode ?? null,
        }));

      return { profiles, waiting: {} };
    },

    async clans({ includePrice = false } = {}) {
      const [docs, held] = await Promise.all([
        db.collection('listings')
          .find({ kind: 'clan', status: { $in: LIVE_STATUSES } }, { projection: LISTING_PROJECTION })
          .sort({ legacyId: -1 })
          .limit(DEFAULT_LIMIT)
          .toArray(),
        heldListingIds(),
      ]);

      const listedClans = docs
        .filter((d) => !held.has(d.legacyId) && Array.isArray(d.screenshots) && d.screenshots.length > 0)
        .map((d) => ({
          id: d.legacyId ?? 0,
          token: d.token,
          level: Number(d.clanLevel ?? 0),
          league: d.league ?? '',
          members: Number(d.members ?? 0),
          note: d.note ?? '',
          items: Array.isArray(d.items) ? d.items : [],
          screenshots: d.screenshots,
          checks: d.checks ?? { sellerRegistration: false, evidenceReview: false, ownership: false },
          available: Boolean(d.available),
          price: includePrice && Number(d.expectedPrice) > 0 ? Math.round(Number(d.expectedPrice) * 1.3) : null,
          seller: d.sellerCode ?? null,
          capitalHall: d.capitalHall ?? null,
          warWins: d.warWins ?? null,
        }));

      return { listedClans, teamClans: [] };
    },

    async sellers() {
      const docs = await db
        .collection('sellers')
        .find({}, { projection: SELLER_PROJECTION })
        .limit(DEFAULT_LIMIT)
        .toArray();

      return docs
        .map((s) => ({
          code: s.sellerCode,
          name: s.displayUsername ?? null,
          avatar: s.avatarUrl ?? null,
          registered: Boolean(s.registered),
          since: s.since ?? null,
          listed: Number(s.statsSnapshot?.listed ?? 0),
          live: Number(s.statsSnapshot?.live ?? 0),
          sold: Number(s.statsSnapshot?.sold ?? 0),
          rating: s.statsSnapshot?.rating ?? null,
          ratings: Number(s.statsSnapshot?.ratings ?? 0),
        }))
        .sort((a, b) => b.sold - a.sold || b.listed - a.listed);
    },
  };
}
