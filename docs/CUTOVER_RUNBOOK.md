# Production cutover runbook: MongoDB → Neon PostgreSQL

**Status: not approved.** Nothing in this file may be run against production until the
owner explicitly approves the cutover. MongoDB stays the live database, and later the
rollback source, until the owner confirms the migration was successful.

Names used below:

| Thing          | Value                                                                 |
| -------------- | --------------------------------------------------------------------- |
| Source (live)  | MongoDB Atlas `Cluster0`, database `campuscart`                       |
| Source reader  | Atlas user `campuscart_migration_ro` (`read@campuscart` only)         |
| Target         | Neon project, branch `production`, database `campuscart` (empty)      |
| App role       | `campuscart_app`: DML only, `TimeZone=UTC`; login not yet enabled     |
| Schema owner   | `neondb_owner`: used only for the schema step, never by the app       |
| Rehearsal copy | branch `migration-test`, database `campuscart_preview` (Phase 5 copy) |
| Live code      | `main` (MongoDB build) in `bom1`                                      |
| New code       | `claude/upbeat-darwin-2nfz42` (PostgreSQL build), functions in `sin1` |

Credentials live only in git-ignored local files (`.env.neon.production.local`,
`.env.mongo-ro.local`) and in Vercel as Sensitive variables. They are never printed,
pasted into chat or committed. Every tool below redacts URLs and passwords.

## 0. Before the day (no production impact)

1. **Enable login for `campuscart_app`** (owner decision, see the Phase 6 report). Neon
   accepts only plaintext passwords, so this one statement is run by the owner in the Neon
   SQL Editor from the local file `D:\Claude\tools\secrets\neon-prod-app-login.sql`. Then
   `node D:\Claude\tools\neon-prod-role.mjs check` must show, for both pooled and direct
   connections, `TimeZone = UTC`, SSL on, no superuser, CREATEROLE, CREATEDB, replication
   or BYPASSRLS, no memberships, and every DDL and role statement denied.
2. Merge-ready branch: `npm run typecheck`, `npm run lint`, `npm test` (with
   `TEST_DATABASE_URL`), `npm run build`, `npm audit --omit=dev` all clean; Preview
   deployment healthy from `sin1`.
3. Neon usage well inside the Free plan (compute hours, storage, transfer) for the month.
4. Pick a low-traffic window of about one hour that avoids both crons: billing runs
   daily at 18:05 UTC and order e-mails at 03:17 UTC. Announce it to sellers about 24
   hours before ("orders and edits paused for up to an hour; browsing keeps working").
5. Prepare the write-freeze firewall rule disabled (step 1) and check that the plan
   allows it at no cost. Custom firewall rules are included on the Hobby plan; if Vercel
   asks for any payment, stop.

## 1. Write freeze (T+0)

There is no maintenance mode in the live `main` build, and deploying one would be a
production code change. The freeze is a **Vercel Firewall custom rule** instead, which
can be switched on and off in seconds without a deployment:

- Deny when the path starts with `/api` **and** the method is `POST`, `PUT`, `PATCH` or
  `DELETE`. This stops orders, sign-ups and sign-ins, chat, edits and admin actions.
  GET requests (browsing) keep working.
- Deny when the path starts with `/api/cron`, so neither cron can run during the window.

Verify the freeze before going on:

1. A POST to `/api/orders` from outside gets the firewall's 403, and a GET to
   `/api/health` still gets 200.
2. Take a read-only MongoDB fingerprint (document counts plus content hashes per
   collection, using `campuscart_migration_ro`). Wait 3 minutes and take it again. The two
   must be identical. If anything changed, find the writer before continuing.

Writes made between the Phase 5 snapshot and the freeze (new orders, registrations,
messages, sessions, e-mail jobs, payments) are **not** handled as a delta: the final copy
below is a full copy taken after the freeze, so it includes every record that exists at
that moment. Nothing written before the freeze can be missed, and nothing can be written
after it.

## 2. Final backup (T+5 min)

1. `npm run db:mongo-backup -- --yes` with the read-only user → encrypted archive in
   `D:\Claude\backups\`, then verify it ("all intact"). Keep the passphrase only in
   `D:\Claude\tools\secrets\`.
2. Optional but recommended: restore it into the local MongoDB and compare counts.
3. Record the per-collection counts and the fingerprint from step 1. These are the
   numbers the copy must reproduce.

## 3. Target check and schema (T+10 min)

1. Confirm the target: branch `production`, database `campuscart`, zero tables in
   `public`, role `campuscart_app` present with DML-only default privileges.
2. Apply the schema as `neondb_owner`, never as the app. The owner password is stored
   nowhere, so either:
   - (preferred) run the two `prisma/migrations/*/migration.sql` files through the Neon
     integration as the owner, in order, in one transaction each, and insert the matching
     `_prisma_migrations` rows (checksum = SHA-256 of each file) so later
     `prisma migrate deploy` runs see them as applied; or
   - the owner resets the `neondb_owner` password in the Neon console, saves it only into
     a local `DIRECT_URL` line, runs `npm run db:migrate`, then rotates it again.
3. `REVOKE ALL ON TABLE public._prisma_migrations FROM campuscart_app;` because default
   privileges gave the app DML on every new table, including this one.
4. Schema fingerprint (tables, columns, indexes, unique, FKs, checks, PKs, definition
   hashes) must equal the `migration-test` branch: 40 tables, 473 columns, 109 indexes,
   58 unique, 20 FKs, 10 checks, 40 PKs.
5. **Target reset** if a previous attempt left rows: the copy runs in a single
   transaction, so a failed copy leaves no rows. A database with rows from a completed
   but rejected attempt is reset only with the owner's explicit approval, by
   `DROP DATABASE campuscart` and re-creating it empty (owner `neondb_owner`), then
   re-applying the database grants (`REVOKE ALL ON DATABASE … FROM PUBLIC`,
   `GRANT CONNECT` and schema `USAGE` to `campuscart_app`, `REVOKE CREATE ON SCHEMA public
FROM PUBLIC`, the two `ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner` grants) and
   steps 3.1–3.4. The role itself is cluster-wide and survives.

## 4. Final copy (T+15 min)

1. Dry run: `scripts/migrate-to-postgres.ts --dry-run` with `MONGODB_URI` from
   `.env.mongo-ro.local` and `DATABASE_URL` = the app's **direct** URL. It must report no
   problems.
2. Copy: the same command with `--confirm-target=campuscart`. It refuses a non-empty
   target and commits all tables in one transaction.
3. Verify: the same command with `--verify`. It must show every table ✓ (counts and
   field-by-field), equal money totals and 0 unbalanced orders.

The copy needs only `SELECT`/`INSERT` on the tables, so it runs as `campuscart_app`.

## 5. Independent verification (T+25 min): go / no-go

Every item must pass. **One failure is a no-go**: lift the freeze and stay on MongoDB.

| #   | Check                                                                                                                         | Pass when                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| G1  | `--verify` from step 4.3                                                                                                      | all tables ✓, money equal              |
| G2  | Row counts per collection/table versus the step 2.3 numbers                                                                   | equal (plus the 5 seeded universities) |
| G3  | Id fingerprints, FK orphans, constraint validation (`phase5-integrity.mjs`)                                                   | all equal, 0 orphans                   |
| G4  | Password hashes byte-identical and in Better Auth scrypt format; a wrong password is refused with `INVALID_EMAIL_OR_PASSWORD` | all accounts                           |
| G5  | Money: per-store totals, order subtotals, delivery, refunds                                                                   | equal                                  |
| G6  | Legacy stores have `setup_prompt_seen_at = created_at`                                                                        | count as in Phase 5 (2)                |
| G7  | Read-only API parity: the live MongoDB API versus a local PostgreSQL API on the new data, all public GET endpoints            | identical except "now" fields          |
| G8  | Timestamps: no row's `created_at`/`updated_at` differs from MongoDB (the parity also compares ISO strings)                    | 0 differences                          |
| G9  | Neon usage after the copy                                                                                                     | well inside Free plan limits           |
| G10 | MongoDB untouched: fingerprint equals step 2.3                                                                                | equal                                  |

## 6. Traffic switch (T+35 min)

1. Vercel **Production** environment, as Sensitive variables, new values only (nothing
   existing is overwritten):
   - `DATABASE_URL` = `campuscart_app` **pooled** URL, `sslmode=verify-full`, database
     `campuscart`;
   - `CC_FUNCTION_REGION` = `sin1`.

   `MONGODB_URI` and the other existing variables stay: the rollback deployment needs
   them, and a deployment keeps the variables it was built with.

2. Merge `claude/upbeat-darwin-2nfz42` into `main` (fast-forward or merge commit; no
   force-push). Vercel builds the PostgreSQL production deployment.
3. Before it is promoted, check the new deployment URL: `/api/health` returns 200 with
   database ok, served from `sin1`, with a `Server-Timing` header.
4. Promote. Smoke tests on the production domain, all read-only or the owner's own
   account. No fake orders, users or payments:
   - home, catalogue, search, a store page and a product page load;
   - the owner signs in (an existing session also keeps working: same
     `BETTER_AUTH_SECRET`), sees their orders, notifications and chats; the admin console
     opens; the seller dashboard opens;
   - only DIU is open; NSU, BRAC, DU, EWU and the rest still say closed;
   - runtime logs show no errors for 10 minutes.
5. Remove the freeze rule. Watch runtime errors and Neon compute for the first hour;
   the next scheduled crons must succeed (check their logs).

## 7. Rollback

**Before the freeze is lifted** (steps 1–6.4): nothing has been written to PostgreSQL
by users. Use Vercel Instant Rollback to promote the previous `main` deployment (MongoDB
build, `bom1`), then remove the freeze rule. MongoDB was never written to, so no data is
lost. The Production `DATABASE_URL` can stay; the old deployment ignores it.

**After the freeze is lifted**: new orders, messages and accounts exist only in
PostgreSQL. To roll back:

1. Switch the freeze rule on again.
2. `npm run db:backup` of the Neon database (encrypted), so nothing is lost.
3. Export the rows created or updated since the cutover time (`created_at`/`updated_at`
   after T) and re-enter them into MongoDB with a reviewed script. This needs the owner's
   approval because it writes to MongoDB. The existing tools copy MongoDB → PostgreSQL
   only.
4. Instant Rollback to the MongoDB deployment, then lift the freeze.

To keep this rare: watch closely for the first hour, and decide go or rollback before
lifting the freeze whenever possible. E-mail jobs that PostgreSQL already sent would be
sent again by the MongoDB cron after a late rollback; mark them sent in step 3.

## 8. After a successful cutover (owner confirms)

- Keep MongoDB, its encrypted backups and the rollback tools until the owner confirms
  the migration is successful (at least two weeks of normal use).
- Then delete the Atlas user `campuscart_migration_ro` (owner action in Atlas; the
  integration has no delete-user tool) and remove `.env.mongo-ro.local`.
- Retiring MongoDB and the `mongodb` package is a separate, approved change.
