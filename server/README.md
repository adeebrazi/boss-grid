# Boss Grid — Isolated Node Backend Foundation (MongoDB + Cloudinary)

This directory is an **isolated, zero-dependency** Node.js foundation for migrating Boss Grid off Supabase + Cloudflare R2 to **MongoDB Atlas + Cloudinary** under Cybernetic Crusaders Labs.

The existing Vite app (`src/`), Cloudflare Worker (`worker/`), SQL migrations (`supabase/`), public backups (`supabase-public-export/`), and local media (`public/img/`) remain **untouched** until parity is verified.

## Files

| File | Purpose |
| --- | --- |
| `env.example` | Placeholder-only environment variable template (no secrets). |
| `config.mjs` | Loads config from `process.env` and produces a redacted `/health` readiness summary. |
| `crypto.mjs` | AES-256-GCM versioned field encryption (`<version>:<iv>:<tag>:<ciphertext>`), SHA-256 helper, constant-time compare. |
| `auth.mjs` | Role resolution (never elevates unverified emails to `admin`/`super_admin`), server-side 14-day session TTL enforcement, fail-closed Turnstile verifier, RBAC check. |
| `cloudinary.mjs` | Legacy R2 → Cloudinary asset mapping (`public`/`avatars` as `upload`; `originals`/`chat` as `authenticated`), JPEG magic-byte & size checks, SHA-1 signing, short-TTL signed read spec (≤15 min). |
| `mappings.mjs` | Explicit manifest covering all 27 SQL tables, 6 views, 6-role permission matrix, 50 client RPCs, 18 `.from()` query surfaces, media endpoints, and 11 Worker internal RPCs. |
| `app.mjs` | Zero-dependency Node HTTP server with strict security headers, CORS allowlist, body cap, redacted `/health`, fail-closed auth (`401`/`403`), and `501 Not Implemented` for all planned endpoints. |
| `index.mjs` | Standalone entrypoint (`127.0.0.1:8788`). |
| `repositories/interfaces.mjs` | MongoDB-shaped public-read repository contract + non-mutating in-memory implementation (`createInMemoryPublicRepository`). |
| `repositories/mongoPublicRepo.mjs` | MongoDB `Db`-compatible public-read adapter enforcing allowlist projections and soft-delete filters at the query layer. |
| `services/publicReads.mjs` | SQL-parity projections for `public.catalogue`, `public.catalogue_waiting`, `public.clan_catalogue`, `public.clans`, and `public.sellers` with strict privacy boundaries and nested `items`/`heroLevels` sanitization. |
| `migrate/plan.mjs` | Read-only dry-run migration planner validating snapshots and JPEG media into deterministic MongoDB documents and Cloudinary asset specs. |
| `migrate/dry-run.mjs` | CLI runner (refuses `--apply` until live adapters exist). |
| `server.test.ts` | Synthetic-data Vitest test suite. |

## Authentication & Private Media Design (No Password-Hash or Key Copying)

- **No copied credentials or hashes:** Users re-register or sign in via Google OAuth (verified email match) or a fresh password reset flow in the new auth provider. Old `bg_key` values are never reused; new fields are encrypted with a fresh 32-byte server-only `FIELD_ENCRYPTION_KEY`.
- **Server-side authorization:** Every route checks `isSessionActive` (14-day server-enforced TTL) and `resolveEffectiveRole` (requires `emailVerified === true` for `admin`/`super_admin`) before touching any handler.
- **Private media (`originals/`, `chat/`):** Stored in Cloudinary as `deliveryType: 'authenticated'` (never public URLs). The backend validates upload signatures/limits and issues short-lived signed read URLs (30–900 s TTL) only after verifying ownership, staff role, or chat membership.
- **Public media (`public/`, `avatars/`):** Stored as `upload`, served with `w_640,f_webp,q_75` transformation for card thumbnails.

## Exact Packages Needed Later (Official Registry Sources — Do Not Install Yet)

| Purpose | Package (npm) | Verified Version (Dec 2026) | Official Source |
| --- | --- | --- | --- |
| MongoDB driver *(minimum — pin `^7` for Better Auth peer dep)* | `mongodb` | `7.x` *(latest is `8.0.0`, check peer compatibility before installing)* | https://www.npmjs.com/package/mongodb |
| Cloudinary SDK *(minimum)* | `cloudinary` | `2.12.1` | https://www.npmjs.com/package/cloudinary |
| Auth framework *(minimum for auth slice)* | `better-auth` | `1.7.32` | https://www.npmjs.com/package/better-auth |
| Better Auth Mongo adapter *(minimum for auth slice — peer: `mongodb ^6 \|\| ^7`)* | `@better-auth/mongo-adapter` | `1.7.30` | https://better-auth.com |
| Input validation *(minimum for write routes)* | `zod` | `4.6.7` | https://www.npmjs.com/package/zod |
| SMTP mailer *(deferred until email slice)* | `nodemailer` | `11.4.1` *(Node 20+)* | https://www.npmjs.com/package/nodemailer |
| Scheduled jobs *(deferred until cron slice)* | `node-cron` | `4.7.0` | https://www.npmjs.com/package/node-cron |
| Dev env loader *(optional on Node 22+; `--env-file` is built in)* | `dotenv` | `18.0.10` | https://www.npmjs.com/package/dotenv |

## Local Verification Commands (No External Writes)

```bash
# Run synthetic-data unit tests
npx vitest run server/server.test.ts

# Run dry-run migration check against local public exports & public/img/ (read-only)
node server/migrate/dry-run.mjs

# Start isolated HTTP foundation (127.0.0.1:8788, returns 401/403/501 on planned routes)
node server/index.mjs
```

## Known Gaps Before Cutover

1. MongoDB and Cloudinary SDK adapters are not installed or wired yet (`--apply` is intentionally refused).
2. All routes in `API_ROUTE_MAPPINGS` return `501 Not Implemented` until implemented and parity-tested against `supabase/schema.test.ts`.
3. Old Supabase private data (`auth.users`, `expectedPrice`, `tagEnc`, contacts, chats, orders, payouts, audit log, original unredacted photos) is not accessible locally; the public snapshot marks listings as `needs_private_reentry`.
4. `src/` still points at Supabase/R2 and must stay unchanged until the new backend reaches parity.
5. `PrivacyPage.tsx`, `public/_headers` CSP, and `worker/site.ts` SSR metadata will need updating at cutover time.
6. **CUTOVER BLOCKER — Unbounded whole-collection reads:** `loadSnapshot()` in `services/publicReads.mjs` reads entire collections into memory. Acceptable for local parity checks only; replace with bounded, indexed MongoDB aggregation pipelines and explicit pagination before production cutover.
