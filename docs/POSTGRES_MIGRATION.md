# MongoDB → PostgreSQL (Neon) migration

Status: **in progress — production still runs on MongoDB Atlas.** Nothing in this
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
| Runtime client, preview guard, row ↔ document mapping  | `server/lib/prisma.ts`                                                              |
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

1. Announce a short maintenance window (writes paused).
2. Enable write freeze, take a fresh MongoDB backup (`/api/admin/backup` JSON).
3. Run the copy into an empty `campuscart` database on the Neon main branch, then
   `--verify`. Any mismatch → abort, unfreeze, stay on MongoDB.
4. Deploy the PostgreSQL build with `CC_FUNCTION_REGION=sin1`, Production env vars set.
5. Smoke-test sign-in, browse, checkout, seller and admin flows; lift the freeze.
6. Rollback: redeploy the previous MongoDB deployment (instant promote in Vercel).
   MongoDB is never modified or deleted during or after the cutover.
