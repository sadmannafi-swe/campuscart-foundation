# CampusCart — Production readiness tracker

This records the history of what was found, fixed and decided. For the current state
before launch (what is done, what only the owner can do), read
[`LAUNCH_CHECKLIST.md`](LAUNCH_CHECKLIST.md) first: several rows below were written
before later deploys and are kept as a record.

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

| ID   | Item                                                                                                                                                                                                                                                          | Status                                              |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| D-01 | Checkout runs in a MongoDB transaction; prices come from the database                                                                                                                                                                                         | VERIFIED (existing API tests)                       |
| D-02 | One invoice per store per month (unique index), idempotent billing sweeps                                                                                                                                                                                     | VERIFIED (existing tests)                           |
| D-03 | E-mail outbox: claim-by-update, 10-minute stale-lock release, 5 attempts, 3-day expiry                                                                                                                                                                        | VERIFIED (`server/lib/outbox.ts`)                   |
| D-04 | `ensureIndexes()` creates missing indexes on the first API request after a deploy — **new index specs reach production automatically on deploy**. Phase 3 added none; the proposed indexes wait for approval in `docs/INDEX_PLAN.md`                          | NEEDS MANUAL ACTION (owner decision 10)             |
| D-05 | The public catalogue loaded at most 500 products per campus; listings beyond 500 silently disappeared, product pages included. Now paged on the server; each listing has its own lookup                                                                       | FIXED LOCALLY (`4ee5175`; `server/catalog.test.ts`) |
| D-06 | A platform-fee bill is frozen when issued. A refund recorded later (for an order in an already-billed month) doesn't change it; the refund dialog says so and points to Payments, where an admin can only waive a whole unpaid bill. No partial credit exists | NEEDS MANUAL ACTION (owner decision 8)              |
| D-07 | Analytics (GMV and sales charts) count sales before refunds; earnings, the admin "Delivered sales" figure and platform fees count them after refunds                                                                                                          | VERIFIED (by design; owner decision 9)              |
| D-08 | Recording a refund leaves `updated_at` alone: older delivered orders without `delivered_at` are dated by it for billing, so a refund can't move an order to another fee month                                                                                 | FIXED LOCALLY (`4f9e9cc`; test)                     |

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

Deploy notes for Phase 3 (performance):

- No index, collection, validator or stored data changes. `server/lib/db.ts`
  (including `INDEX_SPECS`) is untouched. The proposed indexes wait for the owner
  in `docs/INDEX_PLAN.md` (D-04).
- New public, read-only API routes. They are CDN-cacheable and never read the
  session: `GET /api/catalog`, `/api/catalog/categories`, `/api/catalog/suggest`,
  `/api/products/by-slug/:slug` and `/api/products/lookup?ids=`. The old
  `GET /api/products` stays for tabs opened before the deploy.
- `GET /api/stores/:id` now returns the same summary as the store directory
  (listing count, rating, review count). Its featured flag now includes running
  promotions, as the directory's already did.
- The Content-Security-Policy no longer allows `fonts.googleapis.com` or
  `fonts.gstatic.com`. Fonts and styles load only from CampusCart's own origin.
- `/brand/hero/*` (the home banner sizes) gets the same one-year immutable cache
  as `/assets/*` (`scripts/build-vercel.mjs`). A new banner therefore needs new
  file names, which `scripts/make-hero-images.sh` produces.
- `/` and `/diu` are served from `diu.html`: the app's `index.html` with the header
  and banner already in it (P-08). `scripts/build-vercel.mjs` adds that route ahead
  of the static files, and stops the build if `diu.html`'s inline scripts differ
  from `index.html`'s, because the CSP's script hashes are computed from
  `index.html`. Every other page is served as before.
- Without the proposed indexes, each catalogue page sorts the campus's visible
  listings in memory. On local fake data, every public request took 3–25 ms at
  about 3,000 listings, except the rating sort (about 90 ms). At about 30,000
  listings, catalogue pages took up to 129 ms, the store directory 231 ms and the
  rating sort 0.8–0.9 s. See `docs/INDEX_PLAN.md`.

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

| ID   | Item                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Status                                                                              |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| P-01 | Fonts (Inter, Bricolage Grotesque) served from CampusCart's own origin with a one-year cache; the CSP allows fonts and styles only from there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | FIXED LOCALLY (`e817221`)                                                           |
| P-02 | Home banner as responsive AVIF/WebP (28–119 KB instead of a 265 KB JPEG), preloaded on `/` and `/diu` only. Local mobile LCP median 8.43 → 4.35 s (5 runs each)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | FIXED LOCALLY (`480d434`; `src/lib/heroImage.test.ts`)                              |
| P-03 | BashaLagbe map: Google Maps loads only after "Show map"; no request to Google before the tap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | FIXED LOCALLY (`26da9c5`; browser check)                                            |
| P-04 | 29 unused dependencies and their dead code removed (56 fewer installed packages). Stylesheet 3.9 KB (gzip) smaller; JavaScript chunks unchanged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | FIXED LOCALLY (`507fda9`; clean `npm ci`)                                           |
| P-05 | Layout shifts: the footer stays below the fold while a page loads, and placeholders have the size of the real cards. Local CLS 0.000–0.002 on eight public pages; `/diu` mobile score 60 → 78 (5 runs)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | FIXED LOCALLY (`de6e93e`)                                                           |
| P-06 | No page downloads the whole catalogue any more: paged catalogue API, one-listing lookups for product pages and the cart, one-store reads for the product page's store card. Explain plans on isolated data                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | FIXED LOCALLY (`4ee5175`, `a2dcc33`); indexes NEEDS MANUAL ACTION (D-04, `804eb7a`) |
| P-07 | Splitting the seller pages out of the main bundle: 49 KiB less JavaScript, but 15–20 more requests. Measured slower: LCP +0.25 s on `/diu`, +0.39 s on a product page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | VERIFIED (measured, not applied)                                                    |
| P-08 | Home page first paint: the HTML of `/` and `/diu` already contains the header and banner, so the banner shows before the app's code has downloaded. Local mobile `/diu` against the previous commit, interleaved (5 runs each): score 74 → 82, LCP 4.81 → 3.62 s, FCP 2.89 → 2.47 s, TBT 194 → 194 ms. An earlier 7-run round of the same home-page code: 72 → 83, LCP 4.86 → 3.61 s, TBT 205 → 219 ms. Product pages unchanged (score 72 → 72, LCP 4.94 → 4.93 s)                                                                                                                                                                                                                              | FIXED LOCALLY (`e34ec8e`; `src/lib/homeFirstPaint.test.ts` + 113 browser checks)    |
| P-09 | Mobile target (score 85+, LCP < 2.5 s, CLS < 0.1, TBT < 200 ms). Not met locally: `/diu` scores 82 in both interleaved rounds (LCP 3.6 s, TBT 194–235 ms), a product page 70.5–72 (LCP 4.9 s, TBT 222–299 ms; see P-10). CLS is met (worst run 0.006). On product pages most of the LCP time passes before the image request starts: Lighthouse reports the image as "not discoverable in the initial document", because its address is known only once the app has run and the listing has loaded. The server-side product metadata planned for Phase 4 can also preload that image. On `/diu` Lighthouse's LCP discovery checks all pass (banner in the HTML, high priority, not lazy-loaded) | UNVERIFIED on production; **not met** locally                                       |
| P-10 | Product page TBT: Lighthouse's simulated TBT was higher after Phase 3 in one of two interleaved rounds (195 → 299 ms against the end of Phase 2) and lower in the other (239 → 222 ms against `a2dcc33`). Measured directly under 4× CPU throttling, blocking time did not rise (242, 264, 547 → 214, 250, 282 ms; 3 runs each). A CPU profile of the whole load (3 runs each) shows about the same script time (702 → 726 ms) and about 350 ms less of the browser's own, non-JavaScript work. No cause found; check field data after deploy                                                                                                                                                   | UNVERIFIED                                                                          |
| P-11 | The search bar's typed hint ("textbooks", "laptops", …) re-renders the search field every 45–85 ms while the field is empty, indefinitely, on every page with the site header. Both header search fields do it, including the one hidden at the current width. Each update is a short task, so TBT is unaffected, but it is constant CPU use on phones. Proposed: animate only the visible field. The same before Phase 3                                                                                                                                                                                                                                                                       | UNVERIFIED (proposed, not changed)                                                  |

End of Phase 2 against the end of Phase 3, measured together: Lighthouse 12.8.2,
mobile, simulated throttling, each build served locally with its own API from the
same isolated database with fake data. Each value is the median of 5 interleaved
runs (4 for the product page after Phase 3: one Lighthouse trace failure), so both
builds saw the same machine load. CLS shows the median and, in brackets, the worst
run: before Phase 3 the shift happened on some loads only.

| Page         | Metric        | End of Phase 2 (`26e845d`) | After Phase 3 (`e34ec8e`) | Target   |
| ------------ | ------------- | -------------------------- | ------------------------- | -------- |
| `/diu`       | Score (range) | 66 (47–68)                 | 82 (81–85)                | 85+      |
| `/diu`       | FCP           | 2.92 s                     | 2.41 s                    |          |
| `/diu`       | LCP           | 8.48 s                     | 3.61 s                    | < 2.5 s  |
| `/diu`       | TBT           | 229 ms                     | 235 ms                    | < 200 ms |
| `/diu`       | CLS           | 0.000 (0.396)              | 0.000 (0.000)             | < 0.1    |
| `/diu`       | Page weight   | 1,678 KiB                  | 1,436 KiB                 |          |
| Product page | Score (range) | 72 (50–73)                 | 70.5 (67–73)              | 85+      |
| Product page | FCP           | 3.06 s                     | 3.00 s                    |          |
| Product page | LCP           | 5.09 s                     | 4.88 s                    | < 2.5 s  |
| Product page | TBT           | 195 ms                     | 299 ms (P-10)             | < 200 ms |
| Product page | CLS           | 0.000 (0.637)              | 0.001 (0.006)             | < 0.1    |
| Product page | Page weight   | 560 KiB                    | 541 KiB                   |          |

These are local numbers. Locally each API call answers in a few milliseconds; on
the live site in Phase 0 they took 1.3–1.5 s each. So production will differ and
needs its own repeated measurement after deploy (P-09).

Notes from Phase 3:

- **Data can be up to about 90 seconds old.** Public catalogue responses are cached
  by the CDN for 30 s and may be served for 60 s more while a fresh copy is fetched
  (`server/lib/http.ts`). A browser that has just changed something (a seller's
  edit, a review, featuring) bypasses that cache for two minutes.
- **Before Phase 3, every page downloaded the whole campus catalogue**, because the
  header search bar used it for suggestions. Suggestions now load only after the
  search box opens (P-06).
- **Short pages show the footer after a scroll** (sign-in, empty cart): the price of
  keeping the footer below the fold while pages load (P-05).
- **Home page entrance animations.** On a direct visit to the home page the banner
  and logo are already on screen in the HTML, so their entrance (banner zoom-in,
  logo bloom) no longer plays. The slow drift, pan and logo turns continue, and
  the entrance still plays when coming back to the home page within the app
  (owner decision 16).

---

## 5. SEO

| ID   | Finding                                                                                                                                              | Status                                            |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| E-01 | Live product pages render `noindex` and a generic title (the page only knows the sample catalogue at head time)                                      | DONE (server-rendered product heads, docs/SEO.md) |
| E-02 | Store pages have a generic title                                                                                                                     | DONE (server-rendered store heads)                |
| E-03 | No canonical tags, no JSON-LD                                                                                                                        | DONE (canonical + JSON-LD)                        |
| E-04 | `/sitemap.xml` returns the app shell; `robots.txt` has no `Sitemap:` line                                                                            | DONE (API sitemap, split index)                   |
| E-05 | Unknown URLs return HTTP 200 (soft 404). This includes `/index.html` and `/diu.html`, the files behind `/` and `/diu`, which show the app's 404 page | DONE (edge 404 + API 404s)                        |
| E-06 | `/diu` has no `<h1>`                                                                                                                                 | DONE (h1 on /diu)                                 |
| E-07 | `/` redirects to `/diu` in the browser only                                                                                                          | DONE (edge 308)                                   |
| E-08 | Search Console / Bing Webmaster setup **(owner)**                                                                                                    | NEEDS MANUAL ACTION (docs/SEO.md §12)             |

---

## 6. UI and accessibility

| ID   | Item                                                                                                                                                                                                                                                                                                                                     | Status                                                    |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| U-01 | 28 public pages at 390 px: no broken links/images, no overflow, no JS errors                                                                                                                                                                                                                                                             | VERIFIED (Playwright crawl, live site)                    |
| U-02 | Desktop accessibility score 96 (colour contrast)                                                                                                                                                                                                                                                                                         | UNVERIFIED (Phase 5)                                      |
| U-03 | Widths 360/390/768/1024/1440 incl. dashboards                                                                                                                                                                                                                                                                                            | UNVERIFIED (Phase 5)                                      |
| U-04 | Footer has no Contact, Terms or Privacy links (add only after legal review)                                                                                                                                                                                                                                                              | BLOCKED (on L-09)                                         |
| U-05 | Phase 2 pages (admin users, products, complaints, refunds; buyer complaint dialog, My complaints; order and earnings refund lines) at 390 and 1024: no overflow, no JavaScript errors                                                                                                                                                    | VERIFIED (local Playwright scripts on isolated databases) |
| U-06 | Product page "Sold by" card at 360 and 390 px: the "Visit Store" label leaves the text too little room, so the store's category and listing count are cut off ("Books & Notes · 12 listi…" at 390 px; at 360 px the end of the store name too). Fine at 768. The same on the end-of-Phase-2 build; the card is unchanged since `4b36a25` | UNVERIFIED (Phase 5)                                      |
| U-07 | Desktop header at 1024 px: the nav links and icons take 691 px, which leaves the search field 59 px wide, so only its "Search" button shows (299 px at 1280, 363 at 1440). Found while checking P-08; the same before Phase 3                                                                                                            | UNVERIFIED (Phase 5)                                      |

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

| ID   | Item                                                                                                                                                       | Status                          |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| T-01 | Unit + API tests on a local replica set: 37 files, 295 tests (34 files, 262 after Phase 2; 30 files, 230 after Phase 1; 25 files, 202 before this mission) | VERIFIED (local, after Phase 3) |
| T-02 | CI workflow (typecheck, tests on a throwaway MongoDB, build)                                                                                               | FIXED LOCALLY (`ffb0bc3`)       |
| T-03 | Playwright E2E for buyer, seller and admin with fake data                                                                                                  | UNVERIFIED (Phase 6)            |
| T-04 | Load test on an isolated environment (plan only; run needs approval)                                                                                       | NEEDS MANUAL ACTION             |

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
10. Indexes: approve (or not) the four Tier 1 indexes in `docs/INDEX_PLAN.md`
    (non-unique, about 3.6 MB at 45,000 listings). Once added to `INDEX_SPECS` they
    are created in production on the first request after the next deploy (D-04).
    Not needed at launch size; they matter from about 10,000 listings.
11. Rating sort and "4★ & up" (`docs/INDEX_PLAN.md`, R-1): about 90 ms at launch
    size, 0.8–0.9 s at 30,000 listings. The fix stores each listing's rating, which
    is a schema change plus a one-time production backfill.
12. "N listings found" (R-2): count at most 2,401 and show "2,400+" for large
    results, to keep the cost bounded. Only matters above about 10,000 listings.
13. Price high → low lists newer listings first among equal prices. Keeping that
    needs its own index when the catalogue grows (I-6); dropping it doesn't.
14. New Arrivals lists every live listing, newest first, as it did before Phase 3.
    Its text says "published recently" and the "New" badge marks only the last 30
    days. Keep, or show only the last 30 days (the API already has that filter).
15. Once production has no orders in the old statuses (`pending`, `processing`,
    `shipped`), the one-time `migrateOrderStatuses()` can be removed: it scans all
    orders on every new server instance (I-7).
16. Home page entrance animations (section 4): on a direct visit the banner zoom-in
    and logo bloom no longer play. Confirm, or ask for them back.

---

## Batch log

| Batch   | Summary                                                                                        | Commit               | Tests                                                                |
| ------- | ---------------------------------------------------------------------------------------------- | -------------------- | -------------------------------------------------------------------- |
| Phase 0 | Discovery and this tracker                                                                     | `4f34d88`            | n/a (docs only)                                                      |
| 1A      | Database guards for dev and tests; log redaction                                               | `5920d0a`            | full suite passed                                                    |
| 1B      | Backup, verify and restore tooling; runbook                                                    | `670475b`            | full suite passed + CLI drill                                        |
| 1C      | Better Auth admin endpoints closed; 12-hour admin sign-in; API 404s                            | `175fd58`            | full suite passed + browser check                                    |
| 1D      | Self-service account deletion                                                                  | `61446c7`            | 30 files, 230 tests passed + browser check                           |
| 1E      | `check:env`, `.env.*` ignored, GitHub settings guide, `SECURITY.md`, this tracker              | `24fa37b`            | 30 files, 230 tests passed; typecheck and build OK                   |
| 2A      | Admin user management: search, bans, role changes, audit trail                                 | `2b5d1c1`            | full suite passed + browser check                                    |
| 2B      | Admin product moderation: hide with a reason, seller notice, audit                             | `ef1f8bd`            | full suite passed + browser check                                    |
| 2C      | Complaints about products, stores and orders; admin review queue                               | `278f1f9`            | 33 files, 251 tests passed + browser check (390, 1024)               |
| 2D      | Admin-recorded refunds and corrections; net earnings; billing notes                            | `4f9e9cc`            | 34 files, 262 tests passed + browser check (390, 1024)               |
| 2E      | This tracker updated for Phase 2                                                               | `26e845d`            | docs only                                                            |
| 3A      | Local performance baseline: repeated Lighthouse runs on an isolated database                   | none (measurements)  | n/a                                                                  |
| 3B      | Fonts from CampusCart's own origin; CSP without Google Fonts                                   | `e817221`            | 34 files, 263 tests passed                                           |
| 3C      | Responsive AVIF/WebP home banner, preloaded on the home page only                              | `480d434`            | 35 files, 265 tests passed + 5-run Lighthouse                        |
| 3D      | BashaLagbe map only after "Show map"                                                           | `26da9c5`            | browser check; suite: see 3E                                         |
| 3E      | 29 unused dependencies removed                                                                 | `507fda9`            | 35 files, 265 tests passed (one run covering 3D–3F) + clean `npm ci` |
| 3F      | Layout shifts: footer below the fold, card-sized placeholders                                  | `de6e93e`            | layout-shift trace on 8 pages + 5-run Lighthouse; suite: see 3E      |
| 3G      | Paged catalogue API; one-listing lookups; no whole-catalogue downloads                         | `4ee5175`            | 36 files, 286 tests passed + browser check                           |
| 3H      | Index plan from explain plans on isolated data; one-store read on product pages                | `804eb7a`, `a2dcc33` | 36 files, 286 tests passed + browser check                           |
| 3I      | Re-measure; seller-page bundle split measured slower, not applied                              | none (measurements)  | 7 interleaved Lighthouse runs per build                              |
| 3J      | Header and banner prerendered in the HTML of `/` and `/diu`                                    | `e34ec8e`            | 37 files, 295 tests passed + 113 browser checks + Lighthouse A/B     |
| 3K      | This tracker updated for Phase 3; end-to-end Lighthouse A/B (end of Phase 2 against `e34ec8e`) | (this commit)        | docs only; suite re-run on `e34ec8e`: 37 files, 295 tests passed     |
