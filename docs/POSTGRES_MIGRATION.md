# MongoDB → PostgreSQL (Neon) migration

Status: **Phase 3 (backend on PostgreSQL) done on branch `claude/upbeat-darwin-2nfz42`, tested
against a local PostgreSQL 17 — production still runs on MongoDB Atlas.** Nothing in this
document switches production traffic. The final cutover happens only after every check
below passes **and** the owner gives explicit approval.

## Why this order

1. Schema and migration tooling first (this phase).
2. Copy the data into a **separate** Neon database and verify it row by row.
3. Rewrite the backend, tests and tooling to PostgreSQL (Prisma).
4. Test every feature against PostgreSQL; benchmark from Vercel `sin1`.
5. Cutover with a short write freeze, only with approval. MongoDB stays untouched as the
   rollback until the owner confirms the migration is successful.

## Pieces

| Piece                                                  | Where                                                                               |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Schema (tables, indexes, constraints)                  | `prisma/schema.prisma`                                                              |
| SQL migrations                                         | `prisma/migrations/` (`npm run db:migrate`)                                         |
| Prisma config (connection URL from env, never in code) | `prisma.config.ts`                                                                  |
| Runtime client, preview guard                          | `server/lib/prisma.ts`                                                              |
| Row ↔ document mapping, includes, `withTx`             | `server/lib/db.ts`                                                                  |
| Copy + verify tool                                     | `scripts/migrate-to-postgres.ts`                                                    |
| Function region switch                                 | `CC_FUNCTION_REGION` in `scripts/build-vercel.mjs` (`bom1` default, `sin1` allowed) |

### Schema decisions

- Table and column names equal the MongoDB collection and field names, so the API
  response shapes in `shared/types.ts` do not change.
- Every `_id` is kept as-is (`id TEXT`): Better Auth ObjectIds become their 24-char hex
  string, which is exactly what the app already stores in `user_id` fields.
- Money is `NUMERIC(12,2)`; commission percent `NUMERIC(5,2)`. CHECK constraints reject
  negative prices/stock and ratings outside 1–5.
- Product variants and order lines are real tables (`product_variants`, `order_items`)
  so stock is decremented atomically with `UPDATE … WHERE stock >= n`.
- Nested value objects (delivery settings, payment proof, refund history, …) are JSONB.
- References to users have no foreign keys on purpose: deleting an account keeps the
  orders, chats and reviews it took part in (same as today).
- Universities are a reference table; which ones are open still comes from
  `shared/universities.ts` (DIU only).

## Owner actions (free plan only — no payment method needed)

1. Create a Neon account and a project on the **Free** plan:
   - Region: **AWS Asia Pacific (Singapore) `aws-ap-southeast-1`**
   - Postgres version: 17
   - Database name: `campuscart`
2. Create a branch named `migration-test` (Free plan allows 10 branches). It gets its own
   connection string and is where the copy and all tests run first.
3. Put the connection strings **only** in Vercel → Project → Settings → Environment
   Variables (never in chat, code, or tickets):
   - `DATABASE_URL` = the **pooled** string (host contains `-pooler`), `sslmode=require`
   - `DIRECT_URL` = the **direct** string (used for migrations only)
   - Scope: **Preview** pointing at the `migration-test` branch for now. Production
     scope is added only at cutover.
   - For previews, the database name must **not** be `campuscart` (the app refuses it as
     a safety net); create database `campuscart_preview` on the test branch.
4. Keep `BETTER_AUTH_SECRET` set in Production. If it were missing, sessions would be
   signed with a key derived from `MONGODB_URI`, and removing that variable later would
   sign everyone out (passwords would still work).

## Running the copy (read-only on MongoDB)

The tool only calls `listCollections` and `find` on MongoDB. Writes go to PostgreSQL in
a single transaction and only into an **empty** database whose name you confirm.

```bash
npx prisma migrate deploy                          # creates the tables (uses DIRECT_URL)
npx tsx scripts/migrate-to-postgres.ts --dry-run   # reads, converts, reports; writes nothing
npx tsx scripts/migrate-to-postgres.ts --confirm-target=<dbname> --report=migration-report.json
npx tsx scripts/migrate-to-postgres.ts --verify --report=verify-report.json
```

Environment: `MONGODB_URI` (a **read-only** Atlas user is recommended), `MONGODB_DB`
(default `campuscart`), `DATABASE_URL`/`DIRECT_URL`. Reports contain counts, ids and
checksums only — no personal data, no connection strings.

`--verify` passes only when, for every table: source count = target count, every row's
copied columns are identical, the per-table SHA-256 checksums match, and money totals
(subtotal, shipping, total) match to the paisa with every order's lines adding up.

## Neon Free plan limits to watch

| Limit         | Free plan                                      | CampusCart today               |
| ------------- | ---------------------------------------------- | ------------------------------ |
| Storage       | 1 GB per project (check the Neon pricing page) | ~0.1 MB of data                |
| Compute       | 100 CU-hours / month                           | scale-to-zero after 5 min idle |
| Data transfer | 5 GB / month (then the database is suspended)  | small JSON API                 |

Exceeding a limit suspends the database; it does **not** bill. Usage is checked in the
Neon console (Billing → Usage) before cutover and weekly after.

## Cutover plan (needs explicit approval)

The step-by-step procedure, go/no-go criteria and rollback are in
[CUTOVER_RUNBOOK.md](CUTOVER_RUNBOOK.md). In short: firewall write freeze → final
encrypted MongoDB backup → schema on the empty `campuscart` database of the Neon
`production` branch → full copy and `--verify` → independent checks (all must pass) →
Production `DATABASE_URL` (DML-only `campuscart_app`, pooled) and `CC_FUNCTION_REGION=sin1`
→ deploy, smoke-test → lift the freeze. Rollback is Vercel Instant Rollback to the MongoDB
deployment; MongoDB is never modified or deleted during or after the cutover.

## Time zones

`@prisma/adapter-pg` assumes the session runs in UTC. On a session in another zone it
stores dates that zone's offset too early (it sends them without an offset) and reads
`timestamptz` values that offset too late (it replaces the offset PostgreSQL sends with
`+00:00`). Prisma's own round trips then look right while the stored instants are wrong,
and everything written correctly (`now()` defaults, raw SQL, the MongoDB copy) reads back
shifted. Measured on a local server set to Asia/Dhaka: 12:34Z was stored as 06:34Z, and the
Phase 5 copy read back 6 hours late. That would have mis-timed session expiry, the
12-hour admin re-auth, orders and messages. Neon sessions default to GMT, so nothing
stored on Neon was affected.

- Every connection the app and the scripts open pins `TimeZone=UTC` with the startup
  option `-c TimeZone=UTC` (`server/lib/pgSession.ts`), on pooled (PgBouncer) and direct
  Neon connections alike; any `options` already in the URL are kept.
- The production role also has `ALTER ROLE campuscart_app SET TimeZone = 'UTC'`.
- `requireDatabase` checks the session zone once per instance and answers 503 rather than
  serve shifted dates if it is ever not UTC.
- `server/timezone.test.ts` runs the app on a database whose default zone is Asia/Dhaka
  and checks round trips, sessions (30-day expiry, expired sessions refused), the admin
  12-hour limit at 11 h and 13 h, orders, notifications, chat messages and the expiry
  housekeeping, comparing against an independent reader. Without the pin 8 of its 10
  tests fail (dates 6 h off, and the 503 guard trips).

## Phase 3: what changed in the backend

- Every route and library module uses Prisma (`server/lib/db.ts` maps rows back to the
  document shapes the code and `shared/types.ts` already use). Better Auth runs on
  `@better-auth/prisma-adapter`; password hashes, user ids and sessions keep their format.
- Checkout, refunds, payment decisions and role changes run in `withTx` (REPEATABLE READ,
  retried on serialization conflicts). Stock is reserved with a conditional decrement
  (`UPDATE … SET stock = stock - n WHERE stock >= n`), so two buyers can never both get the
  last unit (tested with concurrent checkouts).
- MongoDB TTL indexes (rate limits, role sessions) are replaced by `purgeExpiredRows`.
- Backups: `npm run db:backup` / `db:restore` are now PostgreSQL; the MongoDB tools are
  `db:mongo-backup` / `db:mongo-restore` / `check:auth-indexes:mongo` (rollback copy).
- The `mongodb` package stays installed until MongoDB is retired.

### Null versus missing fields

MongoDB could tell a field set to `null` from a field that was never written; one NULL
column cannot. The mapping keeps the API identical:

- Fields MongoDB writes on every new record (product `category_other`, `subcategory`,
  `item_type`, `original_price`, `size_chart`; store `category_other`, `whatsapp`,
  `contact_links`, `delivery`, `setup_prompt_seen_at`, `platform_fee_acknowledged_at`;
  pre-owned `category_other`, `subcategory`, `item_type`; product variant `sku`, `volume`,
  `weight`) are always returned, as `null` when empty. Older production records that
  lack them now return `null` instead of leaving the field out; every client and server
  path treats the two the same. Products without variants return `variants: []`. The
  public catalogue still strips variant `sku`. `server/responseShape.test.ts` pins these
  shapes.
- Fields that MongoDB writes only sometimes (for example complaint `reporter_role`, order
  `payment_trx_key`) are still left out when NULL.
- `setup_prompt_seen_at` was the one field where the difference mattered: the seller app
  shows the one-time "Set Up Your Store" prompt only when it is exactly `null`, and stores
  created before that feature (field missing) were never prompted. The copy tool marks such
  stores as seen (`setup_prompt_seen_at = created_at`) and reports how many. Read-only
  check on production: 0 stores hold an explicit `null`, 2 have no field.

## Rehearsal (local, no production data)

Run on 2026-12-18 with only local data:

1. The MongoDB app from `main` ran its own browser suite (42/42) against a local MongoDB,
   which created real accounts (Better Auth password hashes), stores, products, orders,
   payments and audit rows; chats, a review, a follow, a pre-owned listing, a blood request
   and a complaint were then added through the MongoDB API.
2. `migrate-to-postgres.ts` copied it into an empty local PostgreSQL database: dry run
   clean, copy committed, every table ✓ (counts, field-by-field, checksums), money totals
   equal, 0 unbalanced orders.
3. The PostgreSQL API was started on the copy: all four test accounts signed in with the
   passwords set under MongoDB; a wrong password was refused.
4. API parity: the MongoDB API (on the source) and the PostgreSQL API (on the copy) were
   asked the same 101 GET requests as anonymous, buyer, seller, pending seller and admin.
   99 returned identical JSON; the 2 others differ only in the "now" timestamp of the
   analytics range.
5. `db:backup` → `db:verify-backup` → `db:restore` into a fresh database: 35 tables,
   93 rows; source and restore fingerprints (counts, money totals, password hashes) equal.

This proves the tools and the code on realistic shapes, **not** the production copy: the
copy, `--verify`, sign-in and the parity check must be repeated on Neon before cutover.
