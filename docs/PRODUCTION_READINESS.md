# CampusCart — Production readiness tracker

This is the single place that records what is ready, what was fixed and what still
needs a person. It is updated with every batch of work.

|                 |                                                                               |
| --------------- | ----------------------------------------------------------------------------- |
| Branch          | `claude/upbeat-darwin-2nfz42` (local commits only — nothing pushed)           |
| Remote base     | `origin/claude/upbeat-darwin-2nfz42` at `aae6396`; `origin/main` at `32465ad` |
| Production      | untouched: no push, deploy, dashboard change or production database access    |
| Current verdict | **NOT READY** (see [Launch blockers](#launch-blockers))                       |

**Status legend**

| Status              | Meaning                                                        |
| ------------------- | -------------------------------------------------------------- |
| VERIFIED            | Checked and working (how it was checked is stated)             |
| FIXED LOCALLY       | Fixed in a local commit and verified by tests; not deployed    |
| NEEDS MANUAL ACTION | Needs the owner (dashboard, decision, credentials, content)    |
| UNVERIFIED          | Not yet checked, or can't be checked without production access |
| BLOCKED             | Waiting on something else (named)                              |
| NOT APPLICABLE      | Doesn't apply to CampusCart                                    |

---

## Launch blockers

Everything here must be done before a public launch. Items marked **(owner)** need
the repository owner; Claude cannot and must not do them.

| ID   | Blocker                                                                                                                         | Status                               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| L-01 | Review, then push and deploy the local security commits **(owner)**                                                             | NEEDS MANUAL ACTION                  |
| L-02 | Vercel Preview isolation: Preview-scoped `MONGODB_URI` + `MONGODB_DB` pointing at a separate database/user **(owner)**          | NEEDS MANUAL ACTION                  |
| L-03 | `CRON_SECRET` (16+ chars) in Vercel Production — billing and order-email crons refuse to run without it **(owner)**             | NEEDS MANUAL ACTION                  |
| L-04 | Gmail sender configured — without it there are no verification, password-reset or order e-mails **(owner)**                     | NEEDS MANUAL ACTION                  |
| L-05 | At least one admin: `ADMIN_EMAILS` or `npm run make-admin` **(owner)**                                                          | UNVERIFIED                           |
| L-06 | GitHub: branch protection on `main`, secret scanning, push protection, Dependabot **(owner)** — steps in `docs/GITHUB_SETUP.md` | NEEDS MANUAL ACTION                  |
| L-07 | Hosting plan: Vercel Hobby is for non-commercial use only; CampusCart charges a 5% commission **(owner decision)**              | NEEDS MANUAL ACTION                  |
| L-08 | Backups: Atlas Free clusters have no automatic backups; take and verify a first backup **(owner)**                              | NEEDS MANUAL ACTION                  |
| L-09 | Terms, Privacy, Refund and other policies reviewed and published **(owner/legal)**                                              | NEEDS MANUAL ACTION                  |
| L-10 | Support e-mail address for the Contact page **(owner)**                                                                         | NEEDS MANUAL ACTION                  |
| L-11 | Complaint workflow for products, stores and orders                                                                              | FIXED LOCALLY (`278f1f9`)            |
| L-12 | Admin user and product management                                                                                               | FIXED LOCALLY (`2b5d1c1`, `ef1f8bd`) |
| L-13 | Recording refunds (the fee engine subtracted `refunded_amount`, but nothing set it)                                             | FIXED LOCALLY (`4f9e9cc`)            |

---

## 1. Security

### Already fixed in local commits (before this mission)

| ID   | Item                                                                                                                                                           | Status        | Commit    |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | --------- |
| S-01 | Preview deployments refuse the production database name (fail closed, 503)                                                                                     | FIXED LOCALLY | `9af5024` |
| S-02 | Public `/api/health` reports liveness only; configuration details are admin-only                                                                               | FIXED LOCALLY | `43c8d06` |
| S-03 | Cloudinary uploads are signed with an image-format allowlist; SVG is refused                                                                                   | FIXED LOCALLY | `400ad83` |
| S-04 | Content-Security-Policy on every page (script hashes computed at build)                                                                                        | FIXED LOCALLY | `c9248c1` |
| S-05 | Orders can't be marked delivered while payment awaits verification; verified payments can't be cancelled by the buyer; short platform-fee payments need a note | FIXED LOCALLY | `6acaaaf` |
| S-06 | Blood-donor phone numbers need sign-in; product listings no longer expose owner account ids                                                                    | FIXED LOCALLY | `8bbcdab` |
| S-07 | Admin moderation, featuring and event changes are audit-logged                                                                                                 | FIXED LOCALLY | `8675c65` |
| S-08 | Student-ID photos are signed on demand per applicant (and the view is logged)                                                                                  | FIXED LOCALLY | `ec2ac54` |
| S-09 | Session checks are not per-IP rate-limited (campus NAT)                                                                                                        | FIXED LOCALLY | `8f829ed` |
| S-10 | Per-account limits on write actions (checkout, chat, reports, listings, uploads, payments)                                                                     | FIXED LOCALLY | `fe5b76e` |
| S-11 | Sellers need a confirmed e-mail (when mail is configured); password reset answers honestly when mail is off                                                    | FIXED LOCALLY | `7ebc620` |
| S-12 | `cross-spawn` and `minimatch` advisories patched (lockfile only)                                                                                               | FIXED LOCALLY | `168a2b5` |
| S-13 | CI workflow, test-database guard, Better Auth index check, config validation                                                                                   | FIXED LOCALLY | `ffb0bc3` |

### Verified during discovery

| ID   | Item                                                              | Status     | Evidence                                                                 |
| ---- | ----------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------ |
| S-20 | No real secrets in git history (2,560 blobs, 301 commits)         | VERIFIED   | history scan; `.env.example` values empty or placeholders                |
| S-21 | Production bundle contains no secret values                       | VERIFIED   | live bundle scan (only the variable _name_ `BETTER_AUTH_SECRET` appears) |
| S-22 | Source maps not served in production                              | VERIFIED   | `.map` requests return 403                                               |
| S-23 | Reviews expose only author name, rating, comment and date         | VERIFIED   | `server/routes/public.ts` reviews handler                                |
| S-24 | Student IDs never returned by sessions or public APIs             | VERIFIED   | Better Auth field `returned: false`; admin-only signed photo URLs        |
| S-25 | `npm audit --omit=dev`: one advisory left (zod, via a dependency) | UNVERIFIED | needs a compatibility check before any major upgrade                     |

### Fixed in this mission (Phase 1)

| ID   | Item                                                                                                                                                                                                                                                    | Status              | Commit / evidence                                           |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ----------------------------------------------------------- |
| S-30 | `npm run dev` refuses a remote database named `campuscart` unless `ALLOW_PRODUCTION_DB=1`; the test suite refuses a remote `TEST_MONGODB_URI` unless `ALLOW_REMOTE_TEST_DB=1`                                                                           | FIXED LOCALLY       | `5920d0a`; `server/lib/dbSafety.test.ts`                    |
| S-31 | Server error logs and the e-mail outbox's stored errors are redacted (connection-string credentials, bearer tokens, secret-named values)                                                                                                                | FIXED LOCALLY       | `5920d0a`; `server/lib/log.test.ts`                         |
| S-32 | Better Auth's `/api/auth/admin/*` (impersonation, role changes, bans, user removal, user listing) is closed in every spelling (case, `//`, dot segments, percent-encoding), even for admins. Audited user management replaced them in Phase 2 (S-40)    | FIXED LOCALLY       | `175fd58`; `server/adminSecurity.test.ts`                   |
| S-33 | Admin API actions need a sign-in from the last 12 hours (401 `ADMIN_REAUTH_REQUIRED`); admin pages show "Please sign in again". Other users keep the 30-day session                                                                                     | FIXED LOCALLY       | `175fd58`; tests + browser check                            |
| S-34 | Unknown `/api/*` paths answer 404 (before: 401)                                                                                                                                                                                                         | FIXED LOCALLY       | `175fd58`; tests                                            |
| S-35 | Self-service account deletion: password (or a sign-in within 15 minutes for Google-only accounts) plus typing DELETE; refused for admins, sellers and accounts with open orders; Better Auth's own `/delete-user` endpoints are closed over HTTP        | FIXED LOCALLY       | `61446c7`; `server/accountDeletion.test.ts` + browser check |
| S-36 | `npm run check:env` checks an environment (the shell, `.env.local`, or a downloaded file with `--as production\|preview`) and prints only set / not set plus problems, never values. `.gitignore` now ignores every `.env.*` file except `.env.example` | FIXED LOCALLY       | Phase 1 batch E; run against fake files (no value printed)  |
| S-37 | GitHub repository settings: step-by-step guide in `docs/GITHUB_SETUP.md` (no setting was changed)                                                                                                                                                       | NEEDS MANUAL ACTION | L-06                                                        |

### Fixed in this mission (Phase 2)

| ID   | Item                                                                                                                                                                                                                                                                                                                                                         | Status        | Commit / evidence                                             |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | ------------------------------------------------------------- |
| S-40 | Admin user management (search, ban with a reason and duration, lift a ban, make/remove admin) through Better Auth's internal adapter with guards: never your own account, never ban an admin, never demote an `ADMIN_EMAILS` address or the last admin, promotion only for confirmed e-mails; a ban ends every session. Every change is in `admin_audit_log` | FIXED LOCALLY | `2b5d1c1`; `server/adminUsers.test.ts` + browser check        |
| S-41 | Admin product moderation: a hidden product is left out of every buyer-facing read (lists, search, counts, reviews, chat, featuring, promotions, checkout); public payloads never carry the moderation fields; the seller sees the reason and can't undo it                                                                                                   | FIXED LOCALLY | `ef1f8bd`; `server/productModeration.test.ts` + browser check |
| S-42 | Complaints are readable only by the reporter and admins; the seller is never told who complained; internal notes and admin names never reach the reporter. Abuse limits: sign-in, 5 an hour and 10 a day per account, one open complaint per reporter and target, no reports of your own product or store, order complaints only from that order's buyer     | FIXED LOCALLY | `278f1f9`; `server/complaints.test.ts` + browser check        |
| S-43 | Refund history (admin notes and ids) never leaves the admin API; buyers and sellers see only the refunded total                                                                                                                                                                                                                                              | FIXED LOCALLY | `4f9e9cc`; `server/refunds.test.ts` + browser check           |
| S-44 | Account deletion also anonymises complaint authorship (`deleted-…` tag) and releases the open-complaint lock                                                                                                                                                                                                                                                 | FIXED LOCALLY | `278f1f9`; `server/complaints.test.ts`                        |

What account deletion keeps, and open questions for the owner:

| ID   | Item                                                                                                                                                                                                 | Status                                       |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| S-38 | Completed orders (seller sales and fee records) and chat messages are kept after an account is deleted; the buyer's name in chats is replaced. How long to keep order data is a legal/owner decision | NEEDS MANUAL ACTION                          |
| S-39 | Images a deleted user uploaded (profile photo, Pre-Owned and BashaLagbe photos) stay in Cloudinary; the records that showed them are removed, so the site no longer links to them                    | NEEDS MANUAL ACTION (owner: clean-up policy) |

---

## 2. Data integrity and business rules

Commission rules were checked against the code. **The fee rules were not changed.**
Phase 2D only made refunds recordable; the fee formula already subtracted them.

| Rule (as stated by the owner)                  | Implementation                                                                                                                                                                                                                                                                                                             | Status                                                |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| December 2026 is free for sellers              | `BILLING_START_MONTH = "2027-01"` (`shared/types.ts:655`)                                                                                                                                                                                                                                                                  | VERIFIED                                              |
| 5% commission after that                       | `PLATFORM_FEE_PERCENT = 5` (`shared/types.ts:654`), rounded to 2 decimals                                                                                                                                                                                                                                                  | VERIFIED                                              |
| Only completed/delivered sales                 | `eligibleSales` counts `status: "delivered"` only, dated by `delivered_at` (`server/lib/billing.ts:122`)                                                                                                                                                                                                                   | VERIFIED                                              |
| Delivery charges excluded                      | fee uses `subtotal`, never `total`; `shipping_fee` is always 0 at checkout today                                                                                                                                                                                                                                           | VERIFIED                                              |
| Cancelled orders excluded                      | only delivered orders count                                                                                                                                                                                                                                                                                                | VERIFIED                                              |
| Failed/unpaid excluded                         | an order can't be marked delivered while its online payment awaits verification (`S-05`). **Edge case:** a seller can still mark delivered an order whose online payment they _rejected_ (e.g. buyer paid cash instead); it then counts as a sale                                                                          | NEEDS MANUAL ACTION (owner to confirm this edge case) |
| Refunds excluded, partial refunds deducted     | the fee subtracts `refunded_amount`; admins record refunds on delivered orders (`server/routes/adminRefunds.ts`), capped at the product subtotal in one atomic update. Seller earnings and the admin "Delivered sales" figure use the same net amount. A bill already issued is never changed by a later refund (see D-06) | FIXED LOCALLY (`4f9e9cc`)                             |
| Due 1st–10th of the following month            | invoice for month M is due by the end of the 10th of M+1, Dhaka time (`dueAt`)                                                                                                                                                                                                                                             | VERIFIED                                              |
| Manual bKash/Nagad payment, admin verification | seller submits TrxID, admin confirms/rejects (`server/routes/payments.ts`)                                                                                                                                                                                                                                                 | VERIFIED                                              |
| No monthly subscription fee                    | no subscription logic exists                                                                                                                                                                                                                                                                                               | VERIFIED                                              |

Other data-integrity facts:

| ID   | Item                                                                                                                                                                                                                                                          | Status                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| D-01 | Checkout runs in a MongoDB transaction; prices come from the database                                                                                                                                                                                         | VERIFIED (existing API tests)                                                         |
| D-02 | One invoice per store per month (unique index), idempotent billing sweeps                                                                                                                                                                                     | VERIFIED (existing tests)                                                             |
| D-03 | E-mail outbox: claim-by-update, 10-minute stale-lock release, 5 attempts, 3-day expiry                                                                                                                                                                        | VERIFIED (`server/lib/outbox.ts`)                                                     |
| D-04 | `ensureIndexes()` creates missing indexes on the first API request after a deploy — **new index specs reach production automatically on deploy**                                                                                                              | NEEDS MANUAL ACTION (owner must know before deploying; see the index plan in Phase 3) |
| D-05 | Public catalogue loads at most 500 products per campus; listings beyond 500 would silently disappear                                                                                                                                                          | UNVERIFIED (Phase 3: pagination + single-product endpoint)                            |
| D-06 | A platform-fee bill is frozen when issued. A refund recorded later (for an order in an already-billed month) doesn't change it; the refund dialog says so and points to Payments, where an admin can only waive a whole unpaid bill. No partial credit exists | NEEDS MANUAL ACTION (owner decision 8)                                                |
| D-07 | Analytics (GMV and sales charts) count sales before refunds; earnings, the admin "Delivered sales" figure and platform fees count them after refunds                                                                                                          | VERIFIED (by design; owner decision 9)                                                |
| D-08 | Recording a refund leaves `updated_at` alone: older delivered orders without `delivered_at` are dated by it for billing, so a refund can't move an order to another fee month                                                                                 | FIXED LOCALLY (`4f9e9cc`; test)                                                       |

Deploy notes for Phase 2 (what changes in the database on the first request after a
deploy, through `ensureIndexes()`):

- 2C creates a new, empty `complaints` collection with its validator and four
  indexes: the `open_key` lock (unique, partial), `reporter_id + created_at`,
  `status + created_at`, and `target_type + target_id + status`. Creating a new
  collection with a validator works with Atlas's `readWrite` role (covered by
  `server/dbPermissions.test.ts`).
- 2A, 2B and 2D add no index, collection or validator. 2B and 2D add optional fields
  (`moderation*` on products; `refunds` on orders) that existing documents don't need.
- No existing document is rewritten. Backups pick up `complaints` automatically
  (the backup lists collections; only session and rate-limit collections are skipped).

---

## 3. Core functionality (owner decisions recorded)

| Feature                                                 | Decision                                                  | Status                             |
| ------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------- |
| Admin user management                                   | required for launch                                       | FIXED LOCALLY (`2b5d1c1`)          |
| Admin product management                                | required for launch                                       | FIXED LOCALLY (`ef1f8bd`)          |
| Product, store and order complaints with admin workflow | required for launch                                       | FIXED LOCALLY (`278f1f9`)          |
| Refund recording on delivered orders                    | admins only (owner decision 5 to confirm)                 | FIXED LOCALLY (`4f9e9cc`)          |
| Daily Flash Deals                                       | deferred — not implemented                                | NOT APPLICABLE                     |
| Likes / Wishlist                                        | deferred — not implemented                                | NOT APPLICABLE                     |
| Pre-Owned                                               | contact-based, no checkout                                | VERIFIED (no checkout path exists) |
| Chat                                                    | buyers start conversations about a product; sellers reply | VERIFIED (`server/routes/chat.ts`) |

---

## 4. Performance

Baseline (live `/diu`, Lighthouse 12.8.2, one run each — a single run is not proof
of change; comparisons will use repeated runs):

| Metric            | Mobile | Desktop | Target     |
| ----------------- | ------ | ------- | ---------- |
| Performance score | 51     | 87      | 85+ mobile |
| LCP               | 5.7 s  | 1.5 s   | < 2.5 s    |
| CLS               | 0.151  | 0.131   | < 0.1      |
| TBT               | 640 ms | —       | < 200 ms   |

Known causes: 259 KiB hero JPEG as LCP element; web fonts from Google (123 KiB, render
path); footer layout shift (0.131); five API calls of 1.3–1.5 s each on the home page.

| ID   | Item                                                  | Status               |
| ---- | ----------------------------------------------------- | -------------------- |
| P-01 | Self-host fonts (approved)                            | UNVERIFIED (Phase 3) |
| P-02 | Responsive WebP/AVIF hero with preload                | UNVERIFIED (Phase 3) |
| P-03 | Google Maps only after a tap (approved)               | UNVERIFIED (Phase 3) |
| P-04 | Remove verified-unused dependencies (approved)        | UNVERIFIED (Phase 3) |
| P-05 | Footer layout shift                                   | UNVERIFIED (Phase 3) |
| P-06 | Catalogue pagination + explain plans on isolated data | UNVERIFIED (Phase 3) |

---

## 5. SEO

| ID   | Finding                                                                                                         | Status                                        |
| ---- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| E-01 | Live product pages render `noindex` and a generic title (the page only knows the sample catalogue at head time) | UNVERIFIED (Phase 4)                          |
| E-02 | Store pages have a generic title                                                                                | UNVERIFIED (Phase 4)                          |
| E-03 | No canonical tags, no JSON-LD                                                                                   | UNVERIFIED (Phase 4)                          |
| E-04 | `/sitemap.xml` returns the app shell; `robots.txt` has no `Sitemap:` line                                       | UNVERIFIED (Phase 4)                          |
| E-05 | Unknown URLs return HTTP 200 (soft 404)                                                                         | UNVERIFIED (Phase 4)                          |
| E-06 | `/diu` has no `<h1>`                                                                                            | UNVERIFIED (Phase 4)                          |
| E-07 | `/` redirects to `/diu` in the browser only                                                                     | UNVERIFIED (Phase 4)                          |
| E-08 | Search Console / Bing Webmaster setup **(owner)**                                                               | NEEDS MANUAL ACTION (instructions in Phase 4) |

---

## 6. UI and accessibility

| ID   | Item                                                                                                                                                                                  | Status                                                    |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| U-01 | 28 public pages at 390 px: no broken links/images, no overflow, no JS errors                                                                                                          | VERIFIED (Playwright crawl, live site)                    |
| U-02 | Desktop accessibility score 96 (colour contrast)                                                                                                                                      | UNVERIFIED (Phase 5)                                      |
| U-03 | Widths 360/390/768/1024/1440 incl. dashboards                                                                                                                                         | UNVERIFIED (Phase 5)                                      |
| U-04 | Footer has no Contact, Terms or Privacy links (add only after legal review)                                                                                                           | BLOCKED (on L-09)                                         |
| U-05 | Phase 2 pages (admin users, products, complaints, refunds; buyer complaint dialog, My complaints; order and earnings refund lines) at 390 and 1024: no overflow, no JavaScript errors | VERIFIED (local Playwright scripts on isolated databases) |

---

## 7. Backup and recovery

Atlas Free (M0) clusters have **no automatic backups**; Atlas suggests `mongodump`.
Strategy (Phase 1):

1. `npm run db:backup` — logical backup (EJSON, gzip) of every collection plus a
   manifest with document counts, checksums and index definitions; optional
   AES-256-GCM encryption with a passphrase from the environment. Run by the owner
   from their own computer with a read-only database user. Never run in GitHub
   Actions (the repository is public).
2. `npm run db:verify-backup` — checks checksums and counts without a database.
3. `npm run db:restore` — restores **only** into an empty, non-production database
   (refuses the production name and any non-empty target) for restore drills.
4. Runbook in `docs/BACKUP_AND_RECOVERY.md`.

| ID   | Item                                                                                                                                                                                                        | Status                                                                                        |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| B-01 | Backup / verify / restore tooling with a local round-trip test (exact BSON types, validators and indexes; encryption, wrong passphrase and tampering; refusal of the production name and non-empty targets) | FIXED LOCALLY (`670475b`; `server/backup.test.ts` + a 1,840-document CLI drill on local data) |
| B-02 | First production backup + restore drill: needs a read-only Atlas user, the owner's IP on the access list and a stored passphrase **(owner)**                                                                | NEEDS MANUAL ACTION                                                                           |
| B-03 | Paid Atlas backups (M10/Flex) when revenue allows **(owner decision)**                                                                                                                                      | NEEDS MANUAL ACTION                                                                           |
| B-04 | Whether Atlas Free supports snapshot reads. If not, the tool falls back to reading each collection in turn and records `"consistency": "per-collection"` in the manifest                                    | UNVERIFIED (shows on the first real backup)                                                   |

---

## 8. Hosting and cost review

| Service       | Finding                                                                                                                                                                                                                                      | Status                                        |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Vercel        | Hobby is restricted to non-commercial personal use; commercial use needs Pro ([fair use guidelines](https://vercel.com/docs/limits/fair-use-guidelines)). CampusCart charges sellers a commission. Current plan not checked in this mission. | NEEDS MANUAL ACTION                           |
| MongoDB Atlas | Free clusters: no cloud backups; logical dumps recommended ([limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/))                                                                                                 | VERIFIED (docs)                               |
| Gmail API     | 500 recipients per message; per-account daily sending limits apply and differ between consumer Gmail and Workspace ([quotas](https://developers.google.com/workspace/gmail/api/guides/quotas))                                               | UNVERIFIED (consumer daily cap not confirmed) |
| Cloudinary    | Free plan: 25 credits/month shared by storage, bandwidth and transformations; soft limits ([billing docs](https://cloudinary.com/documentation/billing_and_plans))                                                                           | VERIFIED (docs)                               |

---

## 9. Testing and CI

| ID   | Item                                                                                                                          | Status                          |
| ---- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| T-01 | Unit + API tests on a local replica set: 34 files, 262 tests (30 files, 230 after Phase 1; 25 files, 202 before this mission) | VERIFIED (local, after Phase 2) |
| T-02 | CI workflow (typecheck, tests on a throwaway MongoDB, build)                                                                  | FIXED LOCALLY (`ffb0bc3`)       |
| T-03 | Playwright E2E for buyer, seller and admin with fake data                                                                     | UNVERIFIED (Phase 6)            |
| T-04 | Load test on an isolated environment (plan only; run needs approval)                                                          | NEEDS MANUAL ACTION             |

---

## 10. Legal and support content

Drafts only, in `docs/legal/`, not routed or linked until the owner reviews them.

| Document                                                                                                                                                                                      | Status               |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Terms of Service, Privacy Policy, Refund & Cancellation, Seller Agreement, Prohibited Items, Blood Request & Donor Rules, BashaLagbe Usage Rules, Contact & Help, Complaint & Dispute Process | UNVERIFIED (Phase 7) |

### Phone number `01883240000` (reported for the owner's confirmation)

Not published as a support number anywhere. It appears only as a format example:

| Location                                             | Use                             |
| ---------------------------------------------------- | ------------------------------- |
| `server/routes/seller.ts:146`                        | example in a validation message |
| `shared/sellerPayments.ts:16`                        | doc comment                     |
| `src/components/seller/ContactPaymentFields.tsx:94`  | example in a validation message |
| `src/components/seller/ContactPaymentFields.tsx:156` | input placeholder               |
| `server/followsVariants.test.ts`                     | test fixture                    |

Status: NEEDS MANUAL ACTION — owner to confirm whether this is a real number. If it
is, it should be replaced with a neutral format hint (for example `01XXXXXXXXX`).

---

## 11. Owner decisions needed

1. Push/deploy approval for the local commits (L-01).
2. Vercel plan for commercial use (L-07).
3. Support e-mail address (L-10) and whether `01883240000` is a real number.
4. Whether a seller may mark an order delivered after rejecting its online payment
   (section 2).
5. Who may record refunds: built as admin only. Confirm, or ask for sellers to
   submit refunds for admin review.
6. Backups: create a read-only Atlas user for backups and choose where the backup
   passphrase is kept (B-02).
7. How long order data is kept after a buyer deletes their account (S-38), and
   whether images of deleted accounts should be removed from Cloudinary (S-39).
8. Refunds recorded after a month is billed leave the issued bill as it is; admins can
   only waive a whole unpaid bill (D-06). Decide whether partial credits are needed.
9. Analytics charts show sales before refunds (D-07). Confirm, or ask for net figures.

---

## Batch log

| Batch   | Summary                                                                           | Commit        | Tests                                                  |
| ------- | --------------------------------------------------------------------------------- | ------------- | ------------------------------------------------------ |
| Phase 0 | Discovery and this tracker                                                        | `4f34d88`     | n/a (docs only)                                        |
| 1A      | Database guards for dev and tests; log redaction                                  | `5920d0a`     | full suite passed                                      |
| 1B      | Backup, verify and restore tooling; runbook                                       | `670475b`     | full suite passed + CLI drill                          |
| 1C      | Better Auth admin endpoints closed; 12-hour admin sign-in; API 404s               | `175fd58`     | full suite passed + browser check                      |
| 1D      | Self-service account deletion                                                     | `61446c7`     | 30 files, 230 tests passed + browser check             |
| 1E      | `check:env`, `.env.*` ignored, GitHub settings guide, `SECURITY.md`, this tracker | `24fa37b`     | 30 files, 230 tests passed; typecheck and build OK     |
| 2A      | Admin user management: search, bans, role changes, audit trail                    | `2b5d1c1`     | full suite passed + browser check                      |
| 2B      | Admin product moderation: hide with a reason, seller notice, audit                | `ef1f8bd`     | full suite passed + browser check                      |
| 2C      | Complaints about products, stores and orders; admin review queue                  | `278f1f9`     | 33 files, 251 tests passed + browser check (390, 1024) |
| 2D      | Admin-recorded refunds and corrections; net earnings; billing notes               | `4f9e9cc`     | 34 files, 262 tests passed + browser check (390, 1024) |
| 2E      | This tracker updated for Phase 2                                                  | (this commit) | docs only                                              |
