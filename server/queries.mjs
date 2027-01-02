// Strict RLS-equivalent read/clan handlers for `GET /api/v1/data/:table` and admin clan writes.
// Never exposes raw encrypted fields (phoneEnc, whatsappEnc, tagEnc), foreign user records, or clans.price.
import { httpError, isAdminRole, isSuperAdminRole, need, nextId } from './lib/rules.mjs';

const iso = (d) => (d instanceof Date ? d.toISOString() : d ?? null);

const mapProfile = (p) => ({
  id: p.legacyId,
  name: p.name ?? '',
  email: p.email ?? '',
  role: p.role ?? 'member',
  display_name: p.displayName ?? null,
  country: p.country ?? null,
  buyer_verified_at: iso(p.buyerVerifiedAt),
  buyer_blocked: Boolean(p.buyerBlocked),
  flagged: Boolean(p.flagged),
  flag_reason: p.flagReason ?? null,
  restricted: Boolean(p.restricted || p.buyerBlocked),
  restrict_reason: p.restrictReason ?? null,
  buyer_requested_at: iso(p.buyerRequestedAt),
  seller_code: p.sellerCode ?? null,
  seller_name: p.sellerName ?? null,
  avatar: p.avatarUrl ?? p.avatar ?? null,
});

const mapPhoto = (ph) => ({
  id: ph.legacyId,
  listing_id: ph.listingId,
  category: ph.category,
  original_path: ph.originalPath ?? null,
  public_path: ph.cloudinaryUrl ?? ph.publicPath ?? null,
  status: ph.status ?? 'pending',
});

const mapListing = (l, photos = []) => ({
  id: l.legacyId,
  seller_id: l.sellerId,
  token: l.token,
  kind: l.kind ?? 'account',
  name: l.name ?? '',
  town_hall: l.townHall ?? null,
  xp: l.xp ?? null,
  war_stars: l.warStars ?? null,
  clan_level: l.clanLevel ?? null,
  clan_league: l.league ?? '',
  clan_members: l.members ?? null,
  capital_hall: l.capitalHall ?? null,
  war_wins: l.warWins ?? null,
  items: Array.isArray(l.items) ? l.items : [],
  notes: l.notes ?? l.note ?? '',
  expected_price: l.expectedPrice ?? null,
  status: l.status,
  reviewer_note: l.reviewerNote ?? null,
  duplicate: Boolean(l.duplicate),
  evidence_ok: Boolean(l.evidenceOk),
  ownership_ok: Boolean(l.ownershipOk),
  cover_photo: l.coverPhoto ?? null,
  hero_levels: l.heroLevels ?? {},
  gems: l.gems ?? null,
  tag_enc: l.hasLegacyTagEnc || l.tagEnc ? 'encrypted' : null,
  created_at: iso(l.createdAt),
  photos: photos.map(mapPhoto),
});

const mapOrder = (o) => ({
  id: o.legacyId,
  listing_id: o.listingId,
  conversation_id: o.conversationId ?? null,
  buyer_id: o.buyerId,
  seller_id: o.sellerId,
  token: o.token ?? '',
  amount: o.amount ?? 0,
  status: o.status,
  note: o.note ?? null,
  created_at: iso(o.createdAt),
  updated_at: iso(o.updatedAt),
  payout: o.payout ?? 0,
  rzp_payment_id: o.rzpPaymentId ?? null,
  payout_ref: o.payoutRef ?? null,
  paid_out_at: iso(o.paidOutAt),
  mediator_id: o.mediatorId ?? null,
  mediator_name: o.mediatorName ?? null,
  payment_reviewed_by: o.paymentReviewedBy ?? null,
  payment_reviewed_at: iso(o.paymentReviewedAt),
  delivery_confirmed_by: o.deliveryConfirmedBy ?? null,
  delivery_confirmed_at: iso(o.deliveryConfirmedAt),
  settlement_reviewed_by: o.settlementReviewedBy ?? null,
  settlement_reviewed_at: iso(o.settlementReviewedAt),
  closed_by: o.closedBy ?? null,
  closed_at: iso(o.closedAt),
  history: Array.isArray(o.history) ? o.history.map((h) => ({ ...h, at: iso(h.at) })) : [],
});

const mapConversation = (c) => ({
  id: c.legacyId,
  user_id: c.userId,
  listing_id: c.listingId ?? null,
  status: c.status ?? 'open',
  flagged: Boolean(c.flagged),
  user_unread: Number(c.userUnread ?? 0),
  staff_unread: Number(c.staffUnread ?? 0),
  seller_unread: Number(c.sellerUnread ?? 0),
  updated_at: iso(c.updatedAt),
  closed_at: iso(c.closedAt),
  team_invited: Boolean(c.teamInvited),
  mediator_id: c.mediatorId ?? null,
  mediator_name: c.mediatorName ?? null,
});

const mapMessage = (m) => ({
  id: m.legacyId,
  conversation_id: m.conversationId,
  sender_id: m.senderId,
  from_staff: Boolean(m.fromStaff),
  body: m.body ?? '',
  created_at: iso(m.createdAt),
  offer_amount: m.offerAmount ?? null,
  offer_status: m.offerStatus ?? null,
  image: m.image ?? null,
  pay_via: m.payVia ?? null,
  pay_option_id: m.payOptionId ?? null,
  pay_option_label: m.payOptionLabel ?? null,
  pay_orders: m.payOrders ?? null,
});

export function createDataQueryHandler(db, reads) {
  return async function handleTableQuery(table, url, principal) {
    const uid = principal?.id ?? null;
    const staff = isAdminRole(principal?.role);
    const superAdmin = isSuperAdminRole(principal?.role);
    const eq = (k) => url.searchParams.get(k);

    switch (table) {
      case 'catalogue':
        return (await reads.catalogue({ includePrice: Boolean(uid) })).profiles;
      case 'catalogue_waiting':
        return Object.entries((await reads.catalogue({ includePrice: false })).waiting).map(([town_hall, waiting]) => ({ town_hall: Number(town_hall), waiting }));
      case 'clan_catalogue':
        return (await reads.clans({ includePrice: Boolean(uid) })).listedClans;
      case 'sellers':
        return reads.sellers();
      case 'clans': {
        const docs = await db.collection('clans').find({}, { projection: { _id: 0, price: 0 } }).sort({ level: -1 }).limit(200).toArray();
        return docs.map((c) => ({ id: c.legacyId ?? c.id, name: c.name, level: c.level, league: c.league ?? '', members: c.members ?? 0, note: c.note ?? '' }));
      }
      case 'profiles': {
        need(Boolean(uid), 'Authentication required.', 401);
        const filter = staff ? {} : { legacyId: uid };
        const reqId = eq('id');
        if (reqId) {
          need(staff || reqId === uid, 'Not allowed.', 403);
          filter.legacyId = reqId;
        }
        const docs = await db.collection('profiles').find(filter).sort({ email: 1 }).limit(500).toArray();
        return docs.map(mapProfile);
      }
      case 'seller_applications': {
        need(Boolean(uid), 'Authentication required.', 401);
        const filter = staff ? {} : { userId: uid };
        const docs = await db.collection('seller_applications').find(filter, { projection: { whatsappEnc: 0 } }).sort({ legacyId: -1 }).limit(200).toArray();
        return docs.map((a) => ({
          id: a.legacyId, user_id: a.userId, display_name: a.displayName, country: a.country, status: a.status, reason: a.reason ?? null, created_at: iso(a.createdAt),
        }));
      }
      case 'listings': {
        need(Boolean(uid), 'Authentication required.', 401);
        const sellerFilter = eq('seller_id');
        const filter = staff && !sellerFilter ? {} : { sellerId: staff && sellerFilter ? sellerFilter : uid };
        const docs = await db.collection('listings').find(filter, { projection: { tagEnc: 0 } }).sort({ legacyId: -1 }).limit(300).toArray();
        const ids = docs.map((d) => d.legacyId);
        const photos = ids.length ? await db.collection('photos').find({ listingId: { $in: ids } }).sort({ legacyId: 1 }).toArray() : [];
        const byListing = new Map();
        for (const ph of photos) {
          if (!byListing.has(ph.listingId)) byListing.set(ph.listingId, []);
          byListing.get(ph.listingId).push(ph);
        }
        return docs.map((l) => mapListing(l, byListing.get(l.legacyId) ?? []));
      }
      case 'listing_notes': {
        need(Boolean(uid), 'Authentication required.', 401);
        const filter = superAdmin ? {} : { sellerId: uid };
        const docs = await db.collection('listing_notes').find(filter, { projection: { _id: 0 } }).limit(300).toArray();
        return docs.map((n) => ({ listing_id: n.listingId, seller_id: n.sellerId, note: n.note ?? '' }));
      }
      case 'orders': {
        need(Boolean(uid), 'Authentication required.', 401);
        const filter = staff ? {} : { $or: [{ buyerId: uid }, { sellerId: uid }] };
        if (eq('seller_id')) {
          need(staff || eq('seller_id') === uid, 'Not allowed.', 403);
          delete filter.$or;
          filter.sellerId = eq('seller_id');
        }
        const docs = await db.collection('orders').find(filter).sort({ legacyId: -1 }).limit(300).toArray();
        return docs.map(mapOrder);
      }
      case 'conversations': {
        need(Boolean(uid), 'Authentication required.', 401);
        let filter = {};
        if (!staff) {
          const myListings = await db.collection('listings').find({ sellerId: uid }, { projection: { _id: 0, legacyId: 1 } }).toArray();
          const ids = myListings.map((l) => l.legacyId);
          filter = { $or: [{ userId: uid }, ...(ids.length ? [{ listingId: { $in: ids } }] : [])] };
        }
        const docs = await db.collection('conversations').find(filter).sort({ updatedAt: -1 }).limit(300).toArray();
        return docs.map(mapConversation);
      }
      case 'chat_archive': {
        need(Boolean(uid), 'Authentication required.', 401);
        const docs = await db.collection('chat_archive').find({ userId: uid }, { projection: { _id: 0 } }).limit(300).toArray();
        return docs.map((a) => ({ conversation_id: a.conversationId, user_id: a.userId }));
      }
      case 'messages': {
        need(Boolean(uid), 'Authentication required.', 401);
        const convId = Number(eq('conversation_id'));
        need(Number.isInteger(convId) && convId > 0, 'conversation_id is required.');
        const conv = await db.collection('conversations').findOne({ legacyId: convId });
        if (!conv) return [];
        if (!staff && conv.userId !== uid) {
          const l = conv.listingId ? await db.collection('listings').findOne({ legacyId: conv.listingId }) : null;
          need(l?.sellerId === uid, 'Not allowed.', 403);
        }
        const docs = await db.collection('messages').find({ conversationId: convId }).sort({ legacyId: 1 }).limit(500).toArray();
        return docs.map(mapMessage);
      }
      case 'ratings': {
        need(Boolean(uid), 'Authentication required.', 401);
        const filter = staff ? {} : { buyerId: uid };
        const docs = await db.collection('ratings').find(filter, { projection: { _id: 0 } }).limit(300).toArray();
        return docs.map((r) => ({ id: r.legacyId, order_id: r.orderId, seller_id: r.sellerId, buyer_id: r.buyerId, stars: r.stars }));
      }
      case 'payout_details': {
        need(Boolean(uid), 'Authentication required.', 401);
        const filter = superAdmin ? {} : { sellerId: uid };
        const reqSeller = eq('seller_id');
        if (reqSeller) {
          need(superAdmin || reqSeller === uid, 'Not allowed.', 403);
          filter.sellerId = reqSeller;
        }
        const docs = await db.collection('payout_details').find(filter, { projection: { _id: 0 } }).limit(100).toArray();
        return docs.map((d) => ({ seller_id: d.sellerId, upi: d.upi ?? '', account: d.account ?? '', ifsc: d.ifsc ?? '', holder: d.holder ?? '' }));
      }
      case 'pay_details': {
        need(superAdmin, 'Super admin only.', 403);
        const doc = await db.collection('pay_details').findOne({ _id: 'singleton' }, { projection: { _id: 0 } });
        return doc ? [doc] : [];
      }
      case 'alerts': {
        need(Boolean(uid), 'Authentication required.', 401);
        const docs = await db.collection('alerts').find({ userId: uid }, { projection: { _id: 0 } }).limit(50).toArray();
        return docs.map((a) => ({ id: a.legacyId, min_hall: a.minHall, max_price: a.maxPrice ?? null }));
      }
      case 'audit_log': {
        need(staff, 'Admin only.', 403);
        const docs = await db.collection('audit_log').find({ action: { $ne: 'chat.send' } }, { projection: { _id: 0 } }).sort({ legacyId: -1 }).limit(200).toArray();
        return docs.map((a) => ({ id: a.legacyId, actor: a.actor, action: a.action, target: a.target, detail: a.detail, at: iso(a.at) }));
      }
      default:
        throw httpError('Unknown table.', 404);
    }
  };
}

export async function insertClan() {
  throw httpError('Admins cannot publish clans. Clans must be published by verified sellers with a seller ID and clan tag.', 403);
}

export async function deleteClan(db, id, principal) {
  need(isAdminRole(principal?.role), 'Admin only.', 403);
  await db.collection('clans').deleteOne({ $or: [{ legacyId: Number(id) }, { id: Number(id) }] });
  return { ok: true };
}
