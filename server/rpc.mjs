// Complete allowlisted RPC handlers ported from supabase/schema.sql and 002..054 to MongoDB + Cloudinary.
// Enforces auth, role, verified-email, rate limits, contact blocking, and AES-256-GCM field encryption.
import { randomUUID } from 'node:crypto';
import {
  auditLog, blockedReason, cleanPhone, decryptOrNull, encryptOrNull, hmacTagHash,
  isAdminRole, isSellerRole, isSuperAdminRole, limitRate, need, newChatNumber, newToken, nextId, normalizeTag, payoutOf,
} from './lib/rules.mjs';

export const PUBLIC_RPCS = new Set(['super_admin_list', 'is_admin', 'is_super_admin', 'stop_alerts']);

export function createRpcHandlers(db, config, cloud) {
  const uidOf = (p) => { need(Boolean(p?.id), 'Please sign in first.', 401); return p.id; };
  const staffOf = (p) => { const id = uidOf(p); need(isAdminRole(p.role), 'Not allowed.', 403); return id; };
  const superOf = (p) => { const id = uidOf(p); need(isSuperAdminRole(p.role), 'Super admin only.', 403); return id; };
  const forbidAdminTrade = (p) => need(!isAdminRole(p?.role), 'Admin accounts cannot buy or sell on Boss Grid. Create a separate buyer/seller account.', 403);
  const assertNotRestricted = async (uid) => {
    const prof = await db.collection('profiles').findOne({ legacyId: uid }, { projection: { restricted: 1, buyerBlocked: 1 } });
    need(!prof?.restricted && !prof?.buyerBlocked, 'Your account is restricted from buying and selling on Boss Grid.', 403);
  };

  // Automatic lifecycle role computation (never manually overridden by admins):
  // - completed buy AND (completed sell OR approved seller) -> trader
  // - completed sell OR approved seller (without buying) -> seller
  // - completed buy (without selling / registering as seller) -> buyer
  // - otherwise -> member
  async function syncUserRole(userId) {
    if (!userId) return null;
    const prof = await db.collection('profiles').findOne({ legacyId: userId }, { projection: { role: 1 } });
    if (!prof || isAdminRole(prof.role)) return prof?.role ?? null;
    const [hasBought, hasSold, isApprovedSeller] = await Promise.all([
      db.collection('orders').countDocuments({ buyerId: userId, status: 'completed' }, { limit: 1 }),
      db.collection('orders').countDocuments({ sellerId: userId, status: 'completed' }, { limit: 1 }),
      db.collection('seller_applications').countDocuments({ userId, status: 'approved' }, { limit: 1 }),
    ]);
    const bought = hasBought > 0;
    const sold = hasSold > 0;
    const registeredSeller = isApprovedSeller > 0;
    let next = 'member';
    if (bought && (sold || registeredSeller)) next = 'trader';
    else if (sold || registeredSeller) next = 'seller';
    else if (bought) next = 'buyer';
    if (next !== prof.role) {
      await db.collection('profiles').updateOne({ legacyId: userId }, { $set: { role: next, updatedAt: new Date() } });
      await auditLog(db, 'system', 'role.auto', userId, `${prof.role} -> ${next}`);
    }
    return next;
  }

  async function canReadChat(conv, p) {
    if (!conv || !p) return false;
    if (isAdminRole(p.role) || conv.userId === p.id) return true;
    if (!conv.listingId) return false;
    const l = await db.collection('listings').findOne({ legacyId: conv.listingId }, { projection: { sellerId: 1 } });
    return l?.sellerId === p.id;
  }

  async function whoWrites(conv, p) {
    const uid = uidOf(p);
    if (isSuperAdminRole(p.role)) return 'staff';
    need(conv.status === 'open', 'This chat is closed.');
    if (isAdminRole(p.role)) {
      need(!conv.listingId || conv.teamInvited, 'The team can reply after being invited into this chat.', 403);
      return 'staff';
    }
    if (conv.userId === uid) return 'user';
    if (conv.listingId) {
      const l = await db.collection('listings').findOne({ legacyId: conv.listingId }, { projection: { sellerId: 1 } });
      if (l?.sellerId === uid) return 'seller';
    }
    throw Object.assign(new Error('Not allowed.'), { status: 403 });
  }

  async function bumpChat(convId, who) {
    const inc = who === 'user' ? { sellerUnread: 1, staffUnread: 1 } : who === 'seller' ? { userUnread: 1, staffUnread: 1 } : { userUnread: 1, sellerUnread: 1 };
    await db.collection('conversations').updateOne(
      { legacyId: convId },
      { $set: { updatedAt: new Date(), ...(who === 'staff' ? { status: 'open' } : {}) }, $inc: inc },
    );
  }

  return {
    my_role: async (_args, p) => p?.role ?? 'visitor',
    is_admin: async (_args, p) => isAdminRole(p?.role),
    is_super_admin: async (_args, p) => isSuperAdminRole(p?.role),

    super_admin_list: async () => {
      const owners = config.auth.ownerEmails ?? [];
      const rows = [];
      for (const email of owners) {
        const doc = await db.collection('profiles').findOne({ email: email.toLowerCase() }, { projection: { name: 1, sellerName: 1 } });
        rows.push({ name: doc?.name || doc?.sellerName || 'Cybernetic Crusaders Labs', email: email.toLowerCase() });
      }
      return rows;
    },

    super_admin_ids: async (_args, p) => {
      staffOf(p);
      const owners = config.auth.ownerEmails ?? [];
      const docs = await db.collection('profiles').find({ email: { $in: owners.map((e) => e.toLowerCase()) } }, { projection: { legacyId: 1 } }).toArray();
      return docs.map((d) => d.legacyId);
    },

    set_my_name: async ({ p_name }, p) => {
      const uid = uidOf(p);
      const name = String(p_name ?? '').trim();
      need(name.length >= 2 && name.length <= 40, 'Use 2 to 40 characters.');
      await db.collection('profiles').updateOne({ legacyId: uid }, { $set: { name, updatedAt: new Date() } });
      return null;
    },

    set_avatar: async ({ p_name }, p) => {
      const uid = uidOf(p);
      const next = p_name ? String(p_name).trim() : null;
      const cur = await db.collection('profiles').findOne({ legacyId: uid }, { projection: { avatar: 1, avatarUrl: 1 } });
      const avatarUrl = next && config.cloudinary.cloudName
        ? `https://res.cloudinary.com/${config.cloudinary.cloudName}/image/upload/${config.cloudinary.folderPrefix}/avatars/${next.replace(/\.jpg$/i, '')}.jpg`
        : next;
      await db.collection('profiles').updateOne({ legacyId: uid }, { $set: { avatar: next, avatarUrl, updatedAt: new Date() } });
      if (cur?.avatar && cur.avatar !== next) {
        await db.collection('old_avatars').updateOne(
          { name: cur.avatar },
          { $set: { name: cur.avatar, userId: uid, createdAt: new Date() } },
          { upsert: true },
        );
        if (cloud.ready) await cloud.deleteAsset('avatars', cur.avatar).catch(() => {});
      }
      return null;
    },

    my_contact: async (_args, p) => {
      const uid = uidOf(p);
      const doc = await db.collection('profiles').findOne({ legacyId: uid }, { projection: { phoneEnc: 1, country: 1 } });
      return [{ phone: decryptOrNull(doc?.phoneEnc, config), country: doc?.country ?? null }];
    },

    save_contact: async ({ p_phone, p_country }, p) => {
      const uid = uidOf(p);
      const phone = cleanPhone(p_phone);
      const country = String(p_country ?? '').trim();
      need(country.length >= 2 && country.length <= 60, 'Enter a valid country.');
      await db.collection('profiles').updateOne({ legacyId: uid }, { $set: { phoneEnc: encryptOrNull(phone, config), country, updatedAt: new Date() } });
      await auditLog(db, uid, 'contact.saved', uid);
      return null;
    },

    claim_seller_name: async ({ p_name }, p) => {
      const uid = uidOf(p);
      need(isSellerRole(p.role), 'Only sellers can claim a username.', 403);
      const name = String(p_name ?? '').trim();
      need(/^[a-zA-Z0-9_]{3,20}$/.test(name), 'Use 3 to 20 letters, numbers or underscores.');
      const clash = await db.collection('profiles').findOne({ sellerName: new RegExp(`^${name}$`, 'i'), legacyId: { $ne: uid } });
      need(!clash, 'That username is already taken.');
      await db.collection('profiles').updateOne({ legacyId: uid }, { $set: { sellerName: name, updatedAt: new Date() } });
      return null;
    },

    apply_seller: async ({ p_display_name, p_whatsapp, p_country, p_accept }, p) => {
      const uid = uidOf(p);
      forbidAdminTrade(p);
      await assertNotRestricted(uid);
      need(Boolean(p_accept), 'Accept the rules first.');
      const displayName = String(p_display_name ?? '').trim();
      const country = String(p_country ?? '').trim();
      const whatsapp = cleanPhone(p_whatsapp);
      need(displayName.length >= 2 && displayName.length <= 40, 'Use 2 to 40 characters for display name.');
      need(country.length >= 2 && country.length <= 60, 'Enter a valid country.');
      const open = await db.collection('seller_applications').findOne({ userId: uid, status: { $in: ['pending', 'approved'] } });
      need(!open, 'You already have an open or approved seller application.');
      const id = await nextId(db, 'seller_applications');
      await db.collection('seller_applications').insertOne({
        legacyId: id, userId: uid, displayName, whatsappEnc: encryptOrNull(whatsapp, config), country, status: 'pending', reason: null, createdAt: new Date(),
      });
      await auditLog(db, uid, 'seller.applied', id);
      return id;
    },

    staff_applications: async (_args, p) => {
      staffOf(p);
      const docs = await db.collection('seller_applications').find({}).sort({ createdAt: -1 }).limit(300).toArray();
      return docs.map((a) => ({
        id: a.legacyId, user_id: a.userId, display_name: a.displayName,
        whatsapp: isSuperAdminRole(p.role) ? decryptOrNull(a.whatsappEnc, config) : null,
        country: a.country, status: a.status, reason: a.reason ?? null, created_at: a.createdAt,
      }));
    },

    review_seller: async ({ p_id, p_approve, p_reason }, p) => {
      const adminId = staffOf(p);
      const app = await db.collection('seller_applications').findOne({ legacyId: Number(p_id) });
      need(Boolean(app), 'Application not found.', 404);
      const status = p_approve ? 'approved' : 'rejected';
      await db.collection('seller_applications').updateOne({ legacyId: app.legacyId }, { $set: { status, reason: p_approve ? null : String(p_reason ?? '').trim() || null } });
      if (p_approve) {
        const code = `S${randomUUID().slice(0, 6).toUpperCase()}`;
        await db.collection('profiles').updateOne({ legacyId: app.userId, sellerCode: null }, { $set: { sellerCode: code } });
      } else {
        await db.collection('listings').updateMany({ sellerId: app.userId, status: { $nin: ['rejected', 'withdrawn'] } }, { $set: { status: 'withheld', reviewerNote: String(p_reason ?? '').trim() || 'Seller removed.' } });
      }
      await syncUserRole(app.userId);
      await auditLog(db, adminId, p_approve ? 'seller.approved' : 'seller.rejected', app.userId);
      return null;
    },

    staff_contacts: async (_args, p) => {
      superOf(p);
      const docs = await db.collection('profiles').find({ phoneEnc: { $ne: null } }, { projection: { legacyId: 1, phoneEnc: 1 } }).toArray();
      return docs.map((d) => ({ id: d.legacyId, phone: decryptOrNull(d.phoneEnc, config) })).filter((x) => x.phone);
    },

    seller_contact: async ({ p_code }, p) => {
      staffOf(p);
      const prof = await db.collection('profiles').findOne({ sellerCode: String(p_code ?? '') });
      return prof ? [{ phone: decryptOrNull(prof.phoneEnc, config), name: prof.name, email: prof.email }] : [];
    },

    pending_admins: async (_args, p) => {
      superOf(p);
      const docs = await db.collection('admin_invites').find({}, { projection: { email: 1 } }).toArray();
      return docs.map((d) => d.email);
    },

    add_admin: async ({ p_email }, p) => {
      const uid = superOf(p);
      const email = String(p_email ?? '').trim().toLowerCase();
      need(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email), 'Enter a valid email.');
      need(email.endsWith('@bossgrid.in'), 'Admin and Super Admin accounts must use an @bossgrid.in email.');
      const existing = await db.collection('profiles').findOne({ email });
      if (existing) {
        await db.collection('profiles').updateOne({ legacyId: existing.legacyId }, { $set: { role: 'admin', updatedAt: new Date() } });
        await auditLog(db, uid, 'admin.added', existing.legacyId, email);
        return 'added';
      }
      await db.collection('admin_invites').updateOne({ email }, { $set: { email, createdAt: new Date() } }, { upsert: true });
      await auditLog(db, uid, 'admin.invited', email);
      return 'invited';
    },

    cancel_admin_invite: async ({ p_email }, p) => {
      const uid = superOf(p);
      await db.collection('admin_invites').deleteOne({ email: String(p_email ?? '').trim().toLowerCase() });
      await auditLog(db, uid, 'admin.invite_removed', p_email);
      return null;
    },

    set_role: async ({ p_user, p_role }, p) => {
      const actor = staffOf(p);
      need(p_role === 'admin', 'Member, Buyer, Seller, and Trader roles are assigned automatically by the system.', 403);
      need(isSuperAdminRole(p.role), 'Only super admins can grant admin.', 403);
      need(p_user !== actor, 'Cannot change your own role.');
      const target = await db.collection('profiles').findOne({ legacyId: p_user }, { projection: { email: 1 } });
      need(Boolean(target), 'User not found.', 404);
      need(String(target.email ?? '').toLowerCase().endsWith('@bossgrid.in'), 'Admin accounts must use an @bossgrid.in email.');
      await db.collection('profiles').updateOne({ legacyId: p_user }, { $set: { role: 'admin', updatedAt: new Date() } });
      await auditLog(db, actor, 'role.changed', p_user, 'admin');
      return null;
    },

    set_verified: async ({ p_user, p_ok }, p) => {
      const actor = superOf(p);
      const ok = Boolean(p_ok);
      const me = await db.collection('profiles').findOne({ legacyId: actor }, { projection: { email: 1 } });
      const res = await db.collection('profiles').updateOne(
        { legacyId: String(p_user ?? '') },
        { $set: { buyerVerifiedAt: ok ? new Date() : null, verifiedBy: ok ? actor : null, updatedAt: new Date() } },
      );
      need(res.matchedCount > 0, 'User not found.', 404);
      await auditLog(db, actor, ok ? 'user.verified' : 'user.unverified', String(p_user), `${ok ? 'Verified by ' : 'Unverified by '}${me?.email ?? 'super admin'}`);
      return null;
    },

    set_buyer_verified: async ({ p_user, p_ok }, p) => {
      const actor = staffOf(p);
      const ok = Boolean(p_ok);
      const res = await db.collection('profiles').updateOne(
        { legacyId: String(p_user ?? '') },
        { $set: { buyerBlocked: !ok, restricted: !ok, updatedAt: new Date() } },
      );
      need(res.matchedCount > 0, 'User not found.', 404);
      await auditLog(db, actor, ok ? 'user.unrestricted' : 'user.restricted', String(p_user));
      return null;
    },

    set_user_flag: async ({ p_user, p_flag, p_reason }, p) => {
      const actor = staffOf(p);
      const targetId = String(p_user ?? '');
      const target = await db.collection('profiles').findOne({ legacyId: targetId }, { projection: { role: 1 } });
      need(Boolean(target), 'User not found.', 404);
      need(!isAdminRole(target.role), 'Cannot flag admin or super admin accounts.', 403);
      const flag = Boolean(p_flag);
      const reason = flag ? String(p_reason ?? '').trim().slice(0, 200) || null : null;
      await db.collection('profiles').updateOne(
        { legacyId: targetId },
        { $set: { flagged: flag, flagReason: reason, flaggedAt: flag ? new Date() : null, flaggedBy: flag ? actor : null, updatedAt: new Date() } },
      );
      await auditLog(db, actor, flag ? 'user.flagged' : 'user.unflagged', targetId, reason ?? undefined);
      return null;
    },

    set_user_restricted: async ({ p_user, p_restrict, p_reason }, p) => {
      const actor = staffOf(p);
      const targetId = String(p_user ?? '');
      const target = await db.collection('profiles').findOne({ legacyId: targetId }, { projection: { role: 1 } });
      need(Boolean(target), 'User not found.', 404);
      need(!isAdminRole(target.role), 'Cannot restrict admin or super admin accounts.', 403);
      const restrict = Boolean(p_restrict);
      const reason = restrict ? String(p_reason ?? '').trim().slice(0, 200) || null : null;
      await db.collection('profiles').updateOne(
        { legacyId: targetId },
        { $set: { restricted: restrict, buyerBlocked: restrict, restrictReason: reason, restrictedAt: restrict ? new Date() : null, restrictedBy: restrict ? actor : null, updatedAt: new Date() } },
      );
      await auditLog(db, actor, restrict ? 'user.restricted' : 'user.unrestricted', targetId, reason ?? undefined);
      return null;
    },

    save_listing: async ({ p_id, p_tag, p: payload }, p) => {
      const uid = uidOf(p);
      forbidAdminTrade(p);
      await assertNotRestricted(uid);
      const isStaff = false;
      const approved = Boolean(await db.collection('seller_applications').findOne({ userId: uid, status: 'approved' }));
      need(approved, 'Only approved sellers can list.', 403);
      await limitRate(db, uid, 'listing.save', 20, 86_400_000, isStaff);
      const data = payload && typeof payload === 'object' ? payload : {};
      need(!blockedReason([data.name, data.clan_league, data.notes].filter(Boolean).join(' | '), { isStaff }), 'Remove contact, payment or tag details from the text.');
      const kind = data.kind === 'clan' ? 'clan' : 'account';
      const prof = await db.collection('profiles').findOne({ legacyId: uid }, { projection: { sellerCode: 1 } });

      if (p_id == null) {
        need(Boolean(config.encryption.keyBase64), 'Encryption key is not configured.', 503);
        const cleanTag = normalizeTag(p_tag);
        if (kind === 'clan') need(Boolean(cleanTag), 'A clan tag is required to publish a clan.');
        const tagHash = hmacTagHash(kind, cleanTag, config.encryption.keyBase64);
        const id = await nextId(db, 'listings');
        const token = newToken();
        await db.collection('listings').insertOne({
          legacyId: id, reference: `BG-${String(id).padStart(4, '0')}`, token, kind, sellerId: uid, sellerCode: prof?.sellerCode ?? null,
          tagHash, tagEnc: cleanTag ? encryptOrNull(cleanTag, config) : null, hasLegacyTagEnc: false,
          name: String(data.name ?? '').slice(0, 40), townHall: data.town_hall ? Number(data.town_hall) : null,
          xp: data.xp != null ? Number(data.xp) : null, warStars: data.war_stars != null ? Number(data.war_stars) : null,
          clanLevel: data.clan_level != null ? Number(data.clan_level) : null, league: String(data.clan_league ?? ''),
          members: data.clan_members != null ? Number(data.clan_members) : null, capitalHall: data.capital_hall != null ? Number(data.capital_hall) : null,
          warWins: data.war_wins != null ? Number(data.war_wins) : null, items: Array.isArray(data.items) ? data.items : [],
          notes: String(data.notes ?? ''), expectedPrice: data.expected_price ? Number(data.expected_price) : null,
          heroLevels: data.hero_levels ?? {}, gems: data.gems != null ? Number(data.gems) : null,
          status: 'submitted', reviewerNote: null, duplicate: false, evidenceOk: false, ownershipOk: false,
          coverPhoto: null, screenshots: [], available: false,
          checks: { sellerRegistration: true, evidenceReview: false, ownership: false },
          createdAt: new Date(), updatedAt: new Date(),
        });
        await auditLog(db, uid, 'listing.save', id);
        return id;
      }

      const id = Number(p_id);
      const res = await db.collection('listings').findOneAndUpdate(
        { legacyId: id, sellerId: uid, status: { $nin: ['rejected', 'withheld', 'withdrawn'] } },
        {
          $set: {
            name: String(data.name ?? '').slice(0, 40), townHall: data.town_hall ? Number(data.town_hall) : null,
            xp: data.xp != null ? Number(data.xp) : null, warStars: data.war_stars != null ? Number(data.war_stars) : null,
            clanLevel: data.clan_level != null ? Number(data.clan_level) : null, league: String(data.clan_league ?? ''),
            members: data.clan_members != null ? Number(data.clan_members) : null, capitalHall: data.capital_hall != null ? Number(data.capital_hall) : null,
            warWins: data.war_wins != null ? Number(data.war_wins) : null, items: Array.isArray(data.items) ? data.items : [],
            notes: String(data.notes ?? ''), expectedPrice: data.expected_price ? Number(data.expected_price) : null,
            heroLevels: data.hero_levels ?? {}, gems: data.gems != null ? Number(data.gems) : null,
            updatedAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      );
      need(Boolean(res), 'This listing cannot be edited.', 403);
      await auditLog(db, uid, 'listing.save', id);
      return id;
    },

    add_tag: async ({ p_id, p_tag }, p) => {
      const uid = uidOf(p);
      const cleanTag = normalizeTag(p_tag);
      need(Boolean(cleanTag), 'Enter a valid player tag.');
      const l = await db.collection('listings').findOne({ legacyId: Number(p_id), sellerId: uid });
      need(Boolean(l), 'Listing not found.', 404);
      need(Boolean(config.encryption.keyBase64), 'Encryption key is not configured.', 503);
      await db.collection('listings').updateOne({ legacyId: l.legacyId }, {
        $set: { tagEnc: encryptOrNull(cleanTag, config), tagHash: hmacTagHash(l.kind, cleanTag, config.encryption.keyBase64), hasLegacyTagEnc: false },
      });
      await auditLog(db, uid, 'listing.tag_added', l.legacyId);
      return null;
    },

    listing_tag: async ({ p_id }, p) => {
      const adminId = staffOf(p);
      const l = await db.collection('listings').findOne({ legacyId: Number(p_id) }, { projection: { tagEnc: 1 } });
      await auditLog(db, adminId, 'listing.tag_viewed', p_id);
      return decryptOrNull(l?.tagEnc, config);
    },

    set_note: async ({ p_id, p_note }, p) => {
      const uid = uidOf(p);
      const l = await db.collection('listings').findOne({ legacyId: Number(p_id), sellerId: uid });
      need(Boolean(l), 'Listing not found.', 404);
      const note = String(p_note ?? '').trim();
      if (!note) await db.collection('listing_notes').deleteOne({ listingId: l.legacyId });
      else await db.collection('listing_notes').updateOne({ listingId: l.legacyId }, { $set: { listingId: l.legacyId, sellerId: uid, note } }, { upsert: true });
      return null;
    },

    set_cover: async ({ p_listing, p_photo }, p) => {
      const uid = uidOf(p);
      const l = await db.collection('listings').findOne({ legacyId: Number(p_listing), sellerId: uid });
      need(Boolean(l), 'Listing not found.', 404);
      await db.collection('listings').updateOne({ legacyId: l.legacyId }, { $set: { coverPhoto: Number(p_photo) } });
      await refreshListingShots(db, l.legacyId);
      return null;
    },

    set_listing_status: async ({ p_id, p_status, p_note }, p) => {
      const adminId = staffOf(p);
      const allowed = ['submitted', 'listing_approved', 'availability_confirmed', 'changes_requested', 'rejected', 'withheld'];
      need(allowed.includes(p_status), 'Invalid status.');
      await db.collection('listings').updateOne({ legacyId: Number(p_id) }, {
        $set: { status: p_status, available: p_status === 'availability_confirmed', reviewerNote: p_note ? String(p_note) : null, updatedAt: new Date() },
      });
      await auditLog(db, adminId, 'listing.status', p_id, p_status);
      return null;
    },

    set_check: async ({ p_id, p_check, p_done }, p) => {
      const adminId = staffOf(p);
      const field = p_check === 'evidence' ? 'evidenceOk' : p_check === 'ownership' ? 'ownershipOk' : null;
      need(Boolean(field), 'Invalid check.');
      await db.collection('listings').updateOne({ legacyId: Number(p_id) }, {
        $set: { [field]: Boolean(p_done), [`checks.${p_check === 'evidence' ? 'evidenceReview' : 'ownership'}`]: Boolean(p_done) },
      });
      await auditLog(db, adminId, 'listing.check', p_id, `${p_check}=${p_done}`);
      return null;
    },

    mark_sold: async ({ p_id }, p) => {
      const uid = uidOf(p);
      await db.collection('listings').updateOne({ legacyId: Number(p_id), sellerId: uid }, { $set: { status: 'withdrawn', available: false, reviewerNote: 'Sold by seller', updatedAt: new Date() } });
      await auditLog(db, uid, 'listing.sold', p_id);
      return null;
    },

    withdraw_listing: async ({ p_id }, p) => {
      const uid = uidOf(p);
      await db.collection('listings').updateOne({ legacyId: Number(p_id), sellerId: uid }, { $set: { status: 'withdrawn', available: false, updatedAt: new Date() } });
      await auditLog(db, uid, 'listing.withdrawn', p_id);
      return null;
    },

    delete_listing: async ({ p_id }, p) => {
      const uid = uidOf(p);
      const l = await db.collection('listings').findOne({ legacyId: Number(p_id), ...(isAdminRole(p.role) ? {} : { sellerId: uid }) });
      need(Boolean(l), 'Listing not found.', 404);
      const photos = await db.collection('photos').find({ listingId: l.legacyId }).toArray();
      await db.collection('listings').deleteOne({ legacyId: l.legacyId });
      await db.collection('photos').deleteMany({ listingId: l.legacyId });
      await db.collection('listing_notes').deleteMany({ listingId: l.legacyId });
      await db.collection('conversations').deleteMany({ listingId: l.legacyId });
      for (const ph of photos) {
        if (ph.publicPath) {
          await db.collection('removed_photos').updateOne(
            { publicPath: ph.publicPath },
            { $set: { publicPath: ph.publicPath, sellerId: l.sellerId, createdAt: new Date() } },
            { upsert: true },
          );
          if (cloud.ready) await cloud.deleteAsset('public', ph.publicPath).catch(() => {});
        }
      }
      await auditLog(db, uid, 'listing.deleted', l.legacyId);
      return null;
    },

    add_photo: async ({ p_listing, p_category, p_original_path, p_path, p_public_path, p_public }, p) => {
      const uid = uidOf(p);
      const l = await db.collection('listings').findOne({ legacyId: Number(p_listing), sellerId: uid });
      need(Boolean(l), 'Listing not found.', 404);
      const existingCount = await db.collection('photos').countDocuments({ listingId: l.legacyId });
      need(existingCount < 8, 'A listing can have at most 8 screenshots.');
      const id = await nextId(db, 'photos');
      const originalName = p_original_path ?? p_path;
      const rawPublic = p_public_path ?? p_public;
      const publicName = rawPublic ? String(rawPublic) : null;
      const cloudinaryUrl = publicName && config.cloudinary.cloudName
        ? `https://res.cloudinary.com/${config.cloudinary.cloudName}/image/upload/${config.cloudinary.folderPrefix}/public/${publicName.replace(/\.jpg$/i, '')}.jpg`
        : null;
      await db.collection('photos').insertOne({
        legacyId: id, listingId: l.legacyId, category: String(p_category ?? 'Other'),
        originalPath: String(originalName ?? ''), publicPath: publicName,
        cloudinaryUrl, status: publicName ? 'approved' : 'pending',
      });
      if (publicName && l.status === 'submitted') {
        await db.collection('listings').updateOne({ legacyId: l.legacyId }, { $set: { status: 'listing_approved', updatedAt: new Date() } });
      }
      await refreshListingShots(db, l.legacyId);
      return id;
    },

    delete_photo: async ({ p_id }, p) => {
      const uid = uidOf(p);
      const ph = await db.collection('photos').findOne({ legacyId: Number(p_id) });
      need(Boolean(ph), 'Photo not found.', 404);
      const l = await db.collection('listings').findOne({ legacyId: ph.listingId, ...(isAdminRole(p.role) ? {} : { sellerId: uid }) });
      need(Boolean(l), 'Not allowed.', 403);
      await db.collection('photos').deleteOne({ legacyId: ph.legacyId });
      if (ph.publicPath) {
        await db.collection('removed_photos').updateOne(
          { publicPath: ph.publicPath },
          { $set: { publicPath: ph.publicPath, sellerId: l.sellerId, createdAt: new Date() } },
          { upsert: true },
        );
      }
      await refreshListingShots(db, l.legacyId);
      return null;
    },

    review_photo: async ({ p_id, p_approve, p_public_path }, p) => {
      staffOf(p);
      const ph = await db.collection('photos').findOne({ legacyId: Number(p_id) });
      need(Boolean(ph), 'Photo not found.', 404);
      const pub = p_approve ? String(p_public_path ?? ph.publicPath ?? '') : null;
      const cloudinaryUrl = pub && config.cloudinary.cloudName
        ? `https://res.cloudinary.com/${config.cloudinary.cloudName}/image/upload/${config.cloudinary.folderPrefix}/public/${pub.replace(/\.jpg$/i, '')}.jpg`
        : null;
      await db.collection('photos').updateOne({ legacyId: ph.legacyId }, {
        $set: { status: p_approve ? 'approved' : 'rejected', publicPath: pub, cloudinaryUrl },
      });
      await refreshListingShots(db, ph.listingId);
      return null;
    },

    start_chat: async ({ p_token }, p) => {
      const uid = uidOf(p);
      if (!p_token) {
        const existing = await db.collection('conversations').findOne({ userId: uid, listingId: null, status: 'open' });
        if (existing) return existing.legacyId;
        const id = await newChatNumber(db);
        await db.collection('conversations').insertOne({ legacyId: id, userId: uid, listingId: null, status: 'open', flagged: false, userUnread: 0, staffUnread: 0, sellerUnread: 0, updatedAt: new Date(), teamInvited: false });
        return id;
      }
      const l = await db.collection('listings').findOne({ token: String(p_token) });
      need(Boolean(l), 'Listing not found.', 404);
      const existing = await db.collection('conversations').findOne({ userId: uid, listingId: l.legacyId, status: 'open' });
      if (existing) return existing.legacyId;
      const id = await newChatNumber(db);
      await db.collection('conversations').insertOne({ legacyId: id, userId: uid, listingId: l.legacyId, status: 'open', flagged: false, userUnread: 0, staffUnread: 0, sellerUnread: 0, updatedAt: new Date(), teamInvited: false });
      return id;
    },

    send_message: async ({ p_id, p_body, p_image }, p) => {
      const uid = uidOf(p);
      const body = String(p_body ?? '').trim();
      need(body.length >= 1 && body.length <= 1000, 'Write 1 to 1000 characters.');
      await limitRate(db, uid, 'chat.send', 1, 5000, false);
      let convId = p_id ? Number(p_id) : null;
      if (!convId) {
        const team = await db.collection('conversations').findOne({ userId: uid, listingId: null, status: 'open' });
        convId = team ? team.legacyId : await newChatNumber(db);
        if (!team) await db.collection('conversations').insertOne({ legacyId: convId, userId: uid, listingId: null, status: 'open', flagged: false, userUnread: 0, staffUnread: 0, sellerUnread: 0, updatedAt: new Date(), teamInvited: false });
      }
      const conv = await db.collection('conversations').findOne({ legacyId: convId });
      need(Boolean(conv), 'Chat not found.', 404);
      const who = await whoWrites(conv, p);
      await auditLog(db, uid, 'chat.send', convId);
      const why = blockedReason(body, { isStaff: isAdminRole(p.role) });
      if (why) {
        await db.collection('conversations').updateOne({ legacyId: convId }, { $set: { flagged: true, updatedAt: new Date() }, $inc: { staffUnread: 1 } });
        await auditLog(db, uid, 'chat.blocked', convId, body);
        return why;
      }
      const msgId = await nextId(db, 'messages');
      await db.collection('messages').insertOne({
        legacyId: msgId, conversationId: convId, senderId: uid, fromStaff: who === 'staff', body, image: p_image ?? null, createdAt: new Date(),
      });
      await db.collection('chat_archive').deleteOne({ conversationId: convId, userId: uid });
      await bumpChat(convId, who);
      return null;
    },

    mark_read: async ({ p_id }, p) => {
      const uid = uidOf(p);
      const conv = await db.collection('conversations').findOne({ legacyId: Number(p_id) });
      if (!conv || !(await canReadChat(conv, p))) return null;
      const set = isAdminRole(p.role) ? { staffUnread: 0 } : conv.userId === uid ? { userUnread: 0 } : { sellerUnread: 0 };
      await db.collection('conversations').updateOne({ legacyId: conv.legacyId }, { $set: set });
      return null;
    },

    close_chat: async ({ p_id }, p) => {
      const conv = await db.collection('conversations').findOne({ legacyId: Number(p_id) });
      need(Boolean(conv) && (await canReadChat(conv, p)), 'Not allowed.', 403);
      await db.collection('conversations').updateOne({ legacyId: conv.legacyId }, { $set: { status: 'closed', closedAt: new Date() } });
      return null;
    },

    archive_chat: async ({ p_id, p_archive }, p) => {
      const uid = uidOf(p);
      const convId = Number(p_id);
      if (p_archive) await db.collection('chat_archive').updateOne({ conversationId: convId, userId: uid }, { $set: { conversationId: convId, userId: uid } }, { upsert: true });
      else await db.collection('chat_archive').deleteOne({ conversationId: convId, userId: uid });
      return null;
    },

    delete_chat: async ({ p_id }, p) => {
      const uid = superOf(p);
      const convId = Number(p_id);
      await db.collection('messages').deleteMany({ conversationId: convId });
      await db.collection('chat_archive').deleteMany({ conversationId: convId });
      await db.collection('conversations').deleteOne({ legacyId: convId });
      await auditLog(db, uid, 'chat.deleted', convId);
      return null;
    },

    moderate_chat: async ({ p_id, p_close, p_clear }, p) => {
      staffOf(p);
      await db.collection('conversations').updateOne({ legacyId: Number(p_id) }, {
        $set: { ...(p_close ? { status: 'closed', closedAt: new Date() } : {}), ...(p_clear ? { flagged: false } : {}) },
      });
      return null;
    },

    invite_team: async ({ p_id }, p) => {
      const conv = await db.collection('conversations').findOne({ legacyId: Number(p_id) });
      need(Boolean(conv) && (await canReadChat(conv, p)), 'Not allowed.', 403);
      await db.collection('conversations').updateOne({ legacyId: conv.legacyId }, { $set: { teamInvited: true, flagged: true } });
      return null;
    },

    make_offer: async ({ p_id, p_amount }, p) => {
      const uid = uidOf(p);
      forbidAdminTrade(p);
      await assertNotRestricted(uid);
      const amount = Math.round(Number(p_amount));
      need(Number.isFinite(amount) && amount > 0, 'Enter a valid offer amount.');
      const conv = await db.collection('conversations').findOne({ legacyId: Number(p_id) });
      need(Boolean(conv) && Boolean(conv.listingId), 'Offers are for listing chats only.');
      const who = await whoWrites(conv, p);
      await db.collection('messages').updateMany({ conversationId: conv.legacyId, offerStatus: { $in: ['pending', 'accepted'] } }, { $set: { offerStatus: 'replaced' } });
      const msgId = await nextId(db, 'messages');
      await db.collection('messages').insertOne({ legacyId: msgId, conversationId: conv.legacyId, senderId: uid, fromStaff: who === 'staff', body: `Offer: ₹${amount.toLocaleString('en-IN')}`, offerAmount: amount, offerStatus: 'pending', createdAt: new Date() });
      await bumpChat(conv.legacyId, who);
      return null;
    },

    answer_offer: async ({ p_message, p_accept }, p) => {
      const uid = uidOf(p);
      const msg = await db.collection('messages').findOne({ legacyId: Number(p_message) });
      need(Boolean(msg) && msg.offerStatus === 'pending', 'Offer is no longer pending.');
      const conv = await db.collection('conversations').findOne({ legacyId: msg.conversationId });
      need(Boolean(conv) && (await canReadChat(conv, p)), 'Not allowed.', 403);
      need(msg.senderId !== uid, 'You cannot answer your own offer.');
      await db.collection('messages').updateOne({ legacyId: msg.legacyId }, { $set: { offerStatus: p_accept ? 'accepted' : 'declined' } });
      if (p_accept && conv.listingId) {
        const l = await db.collection('listings').findOne({ legacyId: conv.listingId });
        if (l) {
          const id = await nextId(db, 'orders');
          await db.collection('orders').insertOne({
            legacyId: id, listingId: l.legacyId, conversationId: conv.legacyId, buyerId: conv.userId, sellerId: l.sellerId,
            token: l.token, amount: msg.offerAmount, payout: payoutOf(msg.offerAmount), status: 'agreed', createdAt: new Date(), updatedAt: new Date(),
          });
        }
      }
      return null;
    },

    buy_listing: async ({ p_token }, p) => buyListing(db, p_token, p),

    buy_cart: async ({ p_tokens }, p) => {
      const ids = [];
      for (const tok of Array.isArray(p_tokens) ? p_tokens : []) {
        ids.push(await buyListing(db, tok, p));
      }
      return ids;
    },

    set_order_status: async ({ p_id, p_status, p_note }, p) => {
      const adminId = staffOf(p);
      const allowed = ['agreed', 'paid', 'payment_received', 'handover', 'completed', 'cancelled'];
      need(allowed.includes(p_status), 'Invalid order status.');
      const o = await db.collection('orders').findOne({ legacyId: Number(p_id) });
      need(Boolean(o), 'Order not found.', 404);
      const prevStatus = o.status;
      await db.collection('orders').updateOne({ legacyId: o.legacyId }, { $set: { status: p_status, note: p_note ? String(p_note) : o.note, updatedAt: new Date(), ...(p_status === 'payment_received' ? { paidAt: new Date() } : {}) } });
      if (p_status === 'completed') {
        await db.collection('listings').updateOne({ legacyId: o.listingId }, { $set: { status: 'withdrawn', available: false, reviewerNote: `Sold: order #${o.legacyId}` } });
      }
      if (p_status === 'completed' || prevStatus === 'completed') {
        await Promise.all([syncUserRole(o.buyerId), syncUserRole(o.sellerId)]);
      }
      await auditLog(db, adminId, 'order.status', o.legacyId, p_status);
      return null;
    },

    pay_order_info: async ({ p_id }, p) => {
      const uid = uidOf(p);
      const o = await db.collection('orders').findOne({ legacyId: Number(p_id) });
      if (!o || (o.buyerId !== uid && !isAdminRole(p.role))) return [];
      return [{ id: o.legacyId, token: o.token, amount: o.amount, status: o.status }];
    },

    pay_orders_info: async ({ p_ids }, p) => {
      const uid = uidOf(p);
      const ids = Array.isArray(p_ids) ? p_ids.map(Number) : [];
      const docs = await db.collection('orders').find({ legacyId: { $in: ids }, ...(isAdminRole(p.role) ? {} : { buyerId: uid }) }).toArray();
      return docs.map((o) => ({ id: o.legacyId, token: o.token, amount: o.amount, status: o.status }));
    },

    rate_seller: async ({ p_order, p_stars }, p) => {
      const uid = uidOf(p);
      const stars = Number(p_stars);
      need(Number.isInteger(stars) && stars >= 1 && stars <= 5, 'Pick 1 to 5 stars.');
      const o = await db.collection('orders').findOne({ legacyId: Number(p_order), buyerId: uid, status: 'completed' });
      need(Boolean(o), 'You can rate only a completed order.');
      const id = await nextId(db, 'ratings');
      await db.collection('ratings').updateOne({ orderId: o.legacyId }, { $set: { legacyId: id, orderId: o.legacyId, sellerId: o.sellerId, buyerId: uid, stars } }, { upsert: true });
      return null;
    },

    set_payout_details: async ({ p_upi, p_account, p_ifsc, p_holder }, p) => {
      const uid = uidOf(p);
      forbidAdminTrade(p);
      await assertNotRestricted(uid);
      await db.collection('payout_details').updateOne(
        { sellerId: uid },
        { $set: { sellerId: uid, upi: String(p_upi ?? '').trim(), account: String(p_account ?? '').trim(), ifsc: String(p_ifsc ?? '').trim(), holder: String(p_holder ?? '').trim(), updatedAt: new Date() } },
        { upsert: true },
      );
      return null;
    },

    record_payout: async ({ p_id, p_ref }, p) => {
      const adminId = superOf(p);
      await db.collection('orders').updateOne({ legacyId: Number(p_id), status: 'completed' }, { $set: { payoutRef: String(p_ref ?? '').trim(), paidOutAt: new Date(), updatedAt: new Date() } });
      await auditLog(db, adminId, 'order.payout', p_id);
      return null;
    },

    set_pay_details: async (args, p) => {
      superOf(p);
      await db.collection('pay_details').updateOne({ _id: 'singleton' }, { $set: { ...args, updatedAt: new Date() } }, { upsert: true });
      return null;
    },

    chat_payment: async () => null,
    share_payment: async (_args, p) => { staffOf(p); return null; },
    confirm_payment: async (_args, p) => { uidOf(p); return null; },
    pay_qr: async () => null,

    add_alert: async ({ p_hall, p_price }, p) => {
      const uid = uidOf(p);
      const id = await nextId(db, 'alerts');
      await db.collection('alerts').insertOne({ legacyId: id, userId: uid, minHall: Number(p_hall ?? 1), maxPrice: p_price ? Number(p_price) : null, createdAt: new Date() });
      return id;
    },

    stop_alerts: async () => null,
  };
}

async function buyListing(db, p_token, p) {
  need(Boolean(p?.id), 'Please sign in first.', 401);
  need(!isAdminRole(p.role), 'Admin accounts cannot buy or sell on Boss Grid. Create a separate buyer/seller account.', 403);
  const uid = p.id;
  const buyerProf = await db.collection('profiles').findOne({ legacyId: uid }, { projection: { restricted: 1, buyerBlocked: 1 } });
  need(!buyerProf?.restricted && !buyerProf?.buyerBlocked, 'Your account is restricted from buying and selling on Boss Grid.', 403);
  const l = await db.collection('listings').findOne({ token: String(p_token), status: { $in: ['listing_approved', 'availability_confirmed'] } });
  need(Boolean(l) && Number(l.expectedPrice) > 0, 'Listing is not available for instant buy.');
  need(l.sellerId !== uid, 'You cannot buy your own listing.');
  const amount = Math.round(Number(l.expectedPrice) * 1.3);
  const id = await nextId(db, 'orders');
  await db.collection('orders').insertOne({
    legacyId: id, listingId: l.legacyId, conversationId: null, buyerId: uid, sellerId: l.sellerId,
    token: l.token, amount, payout: payoutOf(amount), status: 'agreed', createdAt: new Date(), updatedAt: new Date(),
  });
  await auditLog(db, uid, 'order.buy', id, l.token);
  return id;
}

async function refreshListingShots(db, listingId) {
  const l = await db.collection('listings').findOne({ legacyId: listingId }, { projection: { coverPhoto: 1 } });
  const photos = await db.collection('photos').find({ listingId, status: 'approved', cloudinaryUrl: { $ne: null } }).toArray();
  const urls = photos
    .sort((a, b) => ((a.legacyId === l?.coverPhoto ? 0 : 1) - (b.legacyId === l?.coverPhoto ? 0 : 1)) || (a.legacyId - b.legacyId))
    .map((p) => p.cloudinaryUrl);
  await db.collection('listings').updateOne({ legacyId: listingId }, { $set: { screenshots: urls } });
}
