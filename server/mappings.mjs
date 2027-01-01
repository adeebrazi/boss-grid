// Explicit schema, permission, and API mappings from Supabase Postgres + Cloudflare R2
// to MongoDB Atlas + Cloudinary. Every endpoint stays fail-closed (`status: 'planned'`) until parity-tested.

const ALL_AUTHENTICATED = Object.freeze(['member', 'buyer', 'seller', 'trader', 'admin', 'super_admin']);
const SELLERS_AND_STAFF = Object.freeze(['seller', 'trader', 'admin', 'super_admin']);
const STAFF = Object.freeze(['admin', 'super_admin']);
const SUPER_ADMIN = Object.freeze(['super_admin']);
const PUBLIC = Object.freeze(['visitor', ...ALL_AUTHENTICATED]);
const INTERNAL = Object.freeze(['internal_service']);

export const PERMISSION_MATRIX = Object.freeze({
  visitor: Object.freeze(['catalogue:read', 'clans:read', 'sellers:read', 'alerts:stop_by_key']),
  member: Object.freeze(['catalogue:read_price', 'profile:self', 'chat:participant', 'orders:buyer', 'alerts:manage', 'seller:apply']),
  buyer: Object.freeze(['catalogue:read_price', 'profile:self', 'chat:participant', 'orders:buyer', 'alerts:manage', 'seller:apply', 'ratings:create']),
  seller: Object.freeze(['listings:own_manage', 'photos:own_upload', 'chat:participant', 'orders:seller', 'payouts:own']),
  trader: Object.freeze(['listings:own_manage', 'photos:own_upload', 'chat:participant', 'orders:both', 'payouts:own', 'alerts:manage']),
  admin: Object.freeze(['listings:review', 'photos:review', 'sellers:review', 'buyers:moderate', 'chats:team_and_moderate', 'orders:manage', 'clans:manage', 'contacts:read']),
  super_admin: Object.freeze(['admins:manage', 'notes:read_all', 'chats:delete_any', 'payouts:record', 'pay_details:manage', 'audit:read']),
});

// Covers all 27 SQL tables (15 public + 12 bg) and 6 views.
export const COLLECTION_MAPPINGS = Object.freeze([
  // --- public schema tables (15) ---
  { source: 'public.profiles', collection: 'profiles', indexes: ['_id (unique user UUID)', 'email (unique, lowercase)', 'seller_name (unique partial where string)', 'seller_code (unique partial)'], encryptedFields: ['phoneEnc'], migrationSource: 'old_auth_required', notes: 'No password hashes copied. New auth provider manages credentials.' },
  { source: 'public.audit_log', collection: 'audit_log', indexes: ['actor + action + at (rate-limit window)', 'at (desc)'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'public.seller_applications', collection: 'seller_applications', indexes: ['userId (unique partial where status in [pending, approved])', 'status + createdAt'], encryptedFields: ['whatsappEnc'], migrationSource: 'old_db_required' },
  { source: 'public.listings', collection: 'listings', indexes: ['token (unique)', 'reference (unique)', 'sellerId + status', 'tagHash (partial)', 'kind + status + townHall'], encryptedFields: ['tagEnc'], migrationSource: 'partial_public_snapshot', notes: '39 account + 1 clan public snapshots available without price, tag, or real sellerId.' },
  { source: 'public.photos', collection: 'photos', indexes: ['originalPath (unique)', 'listingId + status + order', 'publicPath (partial)'], encryptedFields: [], migrationSource: 'partial_public_snapshot', notes: '275 public screenshots backed up locally; originals require old R2 access.' },
  { source: 'public.conversations', collection: 'conversations', indexes: ['chatNumber (unique)', 'userId + updatedAt', 'listingId + status', 'status + closedAt'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'public.messages', collection: 'messages', indexes: ['conversationId + createdAt'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'public.clans', collection: 'clans', indexes: ['level (desc)'], encryptedFields: [], migrationSource: 'public_snapshot_empty' },
  { source: 'public.orders', collection: 'orders', indexes: ['listingId + status', 'buyerId + createdAt', 'sellerId + createdAt', 'paymentRef (unique partial)'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'public.listing_notes', collection: 'listing_notes', indexes: ['listingId (unique)', 'sellerId'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'public.ratings', collection: 'ratings', indexes: ['orderId (unique)', 'sellerId'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'public.chat_archive', collection: 'chat_archive', indexes: ['conversationId + userId (unique)'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'public.alerts', collection: 'alerts', indexes: ['userId', 'minHall + maxPrice'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'public.payout_details', collection: 'payout_details', indexes: ['sellerId (unique)'], encryptedFields: ['upiEnc', 'accountEnc', 'ifscEnc', 'holderEnc'], migrationSource: 'old_db_required', notes: 'Encrypt all bank/UPI fields server-side in MongoDB.' },
  { source: 'public.pay_details', collection: 'pay_details', indexes: ['_id (singleton)'], encryptedFields: ['detailsEnc'], migrationSource: 'old_db_required' },

  // --- bg private schema tables (12) ---
  { source: 'bg.owner_emails', collection: 'owner_emails', indexes: ['email (unique, lowercase)'], encryptedFields: [], migrationSource: 'config_env_or_admin', notes: 'Seed from Cybernetic Crusaders Labs OWNER_EMAILS env var; never old owners.' },
  { source: 'bg.accounts', collection: 'account_tokens', indexes: ['tagHash (unique)', 'token (unique)'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'bg.admin_invites', collection: 'admin_invites', indexes: ['email (unique, lowercase)'], encryptedFields: [], migrationSource: 'fresh_start' },
  { source: 'bg.removed_photos', collection: 'media_cleanup_queue', indexes: ['publicPath (unique)', 'kind + createdAt'], encryptedFields: [], migrationSource: 'fresh_start', notes: 'Unifies bg.removed_photos, bg.old_avatars, bg.old_chat_photos.' },
  { source: 'bg.old_avatars', collection: 'media_cleanup_queue', indexes: ['kind: avatar'], encryptedFields: [], migrationSource: 'fresh_start' },
  { source: 'bg.old_chat_photos', collection: 'media_cleanup_queue', indexes: ['kind: chat'], encryptedFields: [], migrationSource: 'fresh_start' },
  { source: 'bg.email_outbox', collection: 'email_outbox', indexes: ['sentAt + id', 'userId + kind + createdAt'], encryptedFields: [], migrationSource: 'fresh_start' },
  { source: 'bg.email_key', collection: 'service_keys', indexes: ['purpose (unique)'], encryptedFields: [], migrationSource: 'replaced_by_env_secret' },
  { source: 'bg.pay_key', collection: 'service_keys', indexes: ['purpose (unique)'], encryptedFields: [], migrationSource: 'replaced_by_env_secret' },
  { source: 'bg.pay_attempts', collection: 'payment_attempts', indexes: ['providerOrderRef (unique)', 'orderIds'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'bg.alert_people', collection: 'alert_unsubscribe_tokens', indexes: ['userId (unique)', 'stopKey (unique)'], encryptedFields: [], migrationSource: 'old_db_required' },
  { source: 'bg.alert_seen', collection: 'alert_seen', indexes: ['listingId + alertId (unique)'], encryptedFields: [], migrationSource: 'fresh_start' },

  // --- SQL views (6) → computed aggregation pipelines / API projections ---
  { source: 'public.catalogue', collection: 'projection:catalogue', indexes: ['uses listings + photos + orders + profiles'], encryptedFields: [], migrationSource: 'public_snapshot_available' },
  { source: 'public.catalogue_waiting', collection: 'projection:catalogue_waiting', indexes: ['aggregation on listings without approved photos'], encryptedFields: [], migrationSource: 'public_snapshot_available' },
  { source: 'public.clan_catalogue', collection: 'projection:clan_catalogue', indexes: ['uses listings(kind=clan) + photos'], encryptedFields: [], migrationSource: 'public_snapshot_available' },
  { source: 'public.sellers', collection: 'projection:sellers', indexes: ['uses profiles + listings + ratings'], encryptedFields: [], migrationSource: 'public_snapshot_available' },
  { source: 'bg.alert_matches', collection: 'job:alert_matcher', indexes: ['internal aggregation for email_outbox'], encryptedFields: [], migrationSource: 'computed' },
  { source: 'bg.unread_chats', collection: 'job:chat_reminders', indexes: ['internal aggregation for email_outbox'], encryptedFields: [], migrationSource: 'computed' },
]);

const planned = (method, path, allowedRoles, legacySource, opts = {}) =>
  Object.freeze({
    method,
    path,
    allowedRoles,
    legacySource,
    requireEmailVerified: opts.requireEmailVerified ?? STAFF.some((r) => allowedRoles.includes(r) && !allowedRoles.includes('visitor') && !allowedRoles.includes('buyer')),
    usesTransaction: opts.usesTransaction ?? false,
    status: opts.status ?? 'planned',
  });

// Maps all 50 client RPCs, 18 .from() surfaces, media endpoints, and 11 Worker internal RPCs.
export const API_ROUTE_MAPPINGS = Object.freeze([
  // --- Public catalogue / read projections ---
  planned('GET', '/api/v1/catalogue', PUBLIC, 'from:catalogue + from:catalogue_waiting', { status: 'implemented_behind_repo' }),
  planned('GET', '/api/v1/clans', PUBLIC, 'from:clans + from:clan_catalogue', { status: 'implemented_behind_repo' }),
  planned('POST', '/api/v1/clans', STAFF, 'from:clans(insert)'),
  planned('PATCH', '/api/v1/clans/:id', STAFF, 'from:clans(update)'),
  planned('DELETE', '/api/v1/clans/:id', STAFF, 'from:clans(delete)'),
  planned('GET', '/api/v1/sellers', PUBLIC, 'from:sellers', { status: 'implemented_behind_repo' }),
  planned('GET', '/api/v1/meta/super-admins', PUBLIC, 'rpc:super_admin_list'),

  // --- Auth & role ---
  planned('GET', '/api/v1/auth/me', ALL_AUTHENTICATED, 'rpc:my_role + from:profiles', { status: 'implemented_behind_repo' }),
  planned('POST', '/api/v1/auth/register', PUBLIC, 'auth:signUp (new auth adapter + Turnstile)'),
  planned('POST', '/api/v1/auth/login', PUBLIC, 'auth:signInWithPassword (new auth adapter + Turnstile)'),
  planned('POST', '/api/v1/auth/logout', ALL_AUTHENTICATED, 'auth:signOut'),
  planned('POST', '/api/v1/auth/password/forgot', PUBLIC, 'auth:resetPasswordForEmail'),
  planned('POST', '/api/v1/auth/password/reset', ALL_AUTHENTICATED, 'auth:updateUser'),
  planned('GET', '/api/v1/auth/oauth/google', PUBLIC, 'auth:signInWithOAuth'),

  // --- Profile, contact & seller identity ---
  planned('GET', '/api/v1/profile/me', ALL_AUTHENTICATED, 'from:profiles'),
  planned('PATCH', '/api/v1/profile/name', ALL_AUTHENTICATED, 'rpc:set_my_name'),
  planned('POST', '/api/v1/profile/avatar', ALL_AUTHENTICATED, 'rpc:set_avatar'),
  planned('GET', '/api/v1/profile/contact', ALL_AUTHENTICATED, 'rpc:my_contact'),
  planned('PUT', '/api/v1/profile/contact', ALL_AUTHENTICATED, 'rpc:save_contact'),
  planned('POST', '/api/v1/profile/seller-name', SELLERS_AND_STAFF, 'rpc:claim_seller_name'),
  planned('POST', '/api/v1/sellers/apply', ALL_AUTHENTICATED, 'rpc:apply_seller', { usesTransaction: true }),

  // --- Listings & photos ---
  planned('GET', '/api/v1/listings/mine', SELLERS_AND_STAFF, 'from:listings + from:photos'),
  planned('POST', '/api/v1/listings', SELLERS_AND_STAFF, 'rpc:save_listing', { usesTransaction: true }),
  planned('PUT', '/api/v1/listings/:id/tag', SELLERS_AND_STAFF, 'rpc:add_tag'),
  planned('GET', '/api/v1/listings/:id/tag', SELLERS_AND_STAFF, 'rpc:listing_tag'),
  planned('PUT', '/api/v1/listings/:id/note', SELLERS_AND_STAFF, 'rpc:set_note + from:listing_notes'),
  planned('PUT', '/api/v1/listings/:id/cover', SELLERS_AND_STAFF, 'rpc:set_cover'),
  planned('POST', '/api/v1/listings/:id/sold', SELLERS_AND_STAFF, 'rpc:mark_sold'),
  planned('POST', '/api/v1/listings/:id/withdraw', SELLERS_AND_STAFF, 'rpc:withdraw_listing'),
  planned('DELETE', '/api/v1/listings/:id', SELLERS_AND_STAFF, 'rpc:delete_listing', { usesTransaction: true }),
  planned('POST', '/api/v1/listings/:id/photos', SELLERS_AND_STAFF, 'rpc:add_photo'),
  planned('DELETE', '/api/v1/photos/:id', SELLERS_AND_STAFF, 'rpc:delete_photo', { usesTransaction: true }),

  // --- Cloudinary media signing & private delivery ---
  planned('POST', '/api/v1/media/sign-upload', ALL_AUTHENTICATED, 'r2:PUT /api/{originals,public,avatars,chat}'),
  planned('GET', '/api/v1/media/originals/:owner/:name', SELLERS_AND_STAFF, 'r2:GET /api/originals/:owner/:name'),
  planned('DELETE', '/api/v1/media/originals/:owner/:name', SELLERS_AND_STAFF, 'r2:DELETE /api/originals/:owner/:name'),
  planned('GET', '/api/v1/media/chat/:name', ALL_AUTHENTICATED, 'r2:GET /api/chat/:name + rpc:chat_photo'),
  planned('DELETE', '/api/v1/media/avatars/:name', ALL_AUTHENTICATED, 'rpc:old_avatar'),
  planned('DELETE', '/api/v1/media/public/:name', SELLERS_AND_STAFF, 'rpc:removed_photo'),

  // --- Chat & offers ---
  planned('GET', '/api/v1/chats', ALL_AUTHENTICATED, 'from:conversations + from:chat_archive'),
  planned('POST', '/api/v1/chats', ALL_AUTHENTICATED, 'rpc:start_chat'),
  planned('GET', '/api/v1/chats/:id/messages', ALL_AUTHENTICATED, 'from:messages'),
  planned('POST', '/api/v1/chats/:id/messages', ALL_AUTHENTICATED, 'rpc:send_message', { usesTransaction: true }),
  planned('POST', '/api/v1/chats/:id/read', ALL_AUTHENTICATED, 'rpc:mark_read'),
  planned('POST', '/api/v1/chats/:id/close', ALL_AUTHENTICATED, 'rpc:close_chat'),
  planned('POST', '/api/v1/chats/:id/archive', ALL_AUTHENTICATED, 'rpc:archive_chat'),
  planned('DELETE', '/api/v1/chats/:id', SUPER_ADMIN, 'rpc:delete_chat', { usesTransaction: true, requireEmailVerified: true }),
  planned('POST', '/api/v1/chats/:id/offers', ALL_AUTHENTICATED, 'rpc:make_offer', { usesTransaction: true }),
  planned('POST', '/api/v1/offers/:messageId/answer', ALL_AUTHENTICATED, 'rpc:answer_offer', { usesTransaction: true }),
  planned('POST', '/api/v1/chats/:id/invite-team', ALL_AUTHENTICATED, 'rpc:invite_team'),
  planned('GET', '/api/v1/chats/:id/payment', ALL_AUTHENTICATED, 'rpc:chat_payment'),
  planned('POST', '/api/v1/chats/:id/payment/share', STAFF, 'rpc:share_payment', { requireEmailVerified: true }),
  planned('POST', '/api/v1/chats/:id/payment/confirm', ALL_AUTHENTICATED, 'rpc:confirm_payment', { usesTransaction: true }),
  planned('GET', '/api/v1/chats/:id/payment/qr', ALL_AUTHENTICATED, 'rpc:pay_qr'),

  // --- Orders, payouts, ratings & alerts ---
  planned('GET', '/api/v1/orders', ALL_AUTHENTICATED, 'from:orders'),
  planned('POST', '/api/v1/orders/buy', ALL_AUTHENTICATED, 'rpc:buy_listing', { usesTransaction: true }),
  planned('POST', '/api/v1/orders/buy-cart', ALL_AUTHENTICATED, 'rpc:buy_cart', { usesTransaction: true }),
  planned('PATCH', '/api/v1/orders/:id/status', STAFF, 'rpc:set_order_status', { usesTransaction: true, requireEmailVerified: true }),
  planned('GET', '/api/v1/orders/:id/pay-info', ALL_AUTHENTICATED, 'rpc:pay_order_info'),
  planned('POST', '/api/v1/orders/pay-info', ALL_AUTHENTICATED, 'rpc:pay_orders_info'),
  planned('POST', '/api/v1/orders/:id/rate', ALL_AUTHENTICATED, 'rpc:rate_seller + from:ratings'),
  planned('GET', '/api/v1/payouts/details', SELLERS_AND_STAFF, 'from:payout_details'),
  planned('PUT', '/api/v1/payouts/details', SELLERS_AND_STAFF, 'rpc:set_payout_details'),
  planned('POST', '/api/v1/orders/:id/payout', SUPER_ADMIN, 'rpc:record_payout', { requireEmailVerified: true }),
  planned('GET', '/api/v1/alerts', ALL_AUTHENTICATED, 'from:alerts'),
  planned('POST', '/api/v1/alerts', ALL_AUTHENTICATED, 'rpc:add_alert'),
  planned('DELETE', '/api/v1/alerts/stop/:key', PUBLIC, 'rpc:stop_alerts'),

  // --- Admin & super admin ---
  planned('GET', '/api/v1/admin/applications', STAFF, 'rpc:staff_applications + from:seller_applications', { requireEmailVerified: true }),
  planned('GET', '/api/v1/admin/contacts', STAFF, 'rpc:staff_contacts', { requireEmailVerified: true }),
  planned('GET', '/api/v1/admin/sellers/:id/contact', STAFF, 'rpc:seller_contact', { requireEmailVerified: true }),
  planned('POST', '/api/v1/admin/photos/:id/review', STAFF, 'rpc:review_photo', { requireEmailVerified: true }),
  planned('POST', '/api/v1/admin/chats/:id/moderate', STAFF, 'rpc:moderate_chat', { requireEmailVerified: true }),
  planned('GET', '/api/v1/admin/audit-log', STAFF, 'from:audit_log', { requireEmailVerified: true }),
  planned('GET', '/api/v1/admin/pay-details', STAFF, 'from:pay_details', { requireEmailVerified: true }),
  planned('PUT', '/api/v1/admin/pay-details', SUPER_ADMIN, 'rpc:set_pay_details', { requireEmailVerified: true }),
  planned('GET', '/api/v1/admin/super-admins', STAFF, 'rpc:super_admin_ids', { requireEmailVerified: true }),
  planned('GET', '/api/v1/admin/pending-admins', SUPER_ADMIN, 'rpc:pending_admins', { requireEmailVerified: true }),
  planned('POST', '/api/v1/admin/admins', SUPER_ADMIN, 'rpc:add_admin', { requireEmailVerified: true }),

  // --- Internal jobs & payment webhooks (server-only, never browser) ---
  planned('POST', '/internal/jobs/emails/claim', INTERNAL, 'rpc:email_claim'),
  planned('POST', '/internal/jobs/emails/done', INTERNAL, 'rpc:email_done'),
  planned('POST', '/internal/jobs/chat-photos/cleanup', INTERNAL, 'rpc:old_chat_photos'),
  planned('POST', '/internal/jobs/chats/purge', INTERNAL, 'pg_cron:purge-closed-chats'),
  planned('POST', '/internal/pay/start', INTERNAL, 'rpc:pay_start_many'),
  planned('POST', '/internal/pay/attempt', INTERNAL, 'rpc:pay_save_attempt + rpc:pay_attempt'),
  planned('POST', '/internal/pay/captured', INTERNAL, 'rpc:pay_captured', { usesTransaction: true }),
  planned('POST', '/internal/pay/mark-paid', INTERNAL, 'rpc:pay_mark_paid', { usesTransaction: true }),
]);
