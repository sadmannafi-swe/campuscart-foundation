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

| ID   | Blocker                                                                                                                | Status                        |
| ---- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| L-01 | Review, then push and deploy the local security commits **(owner)**                                                    | NEEDS MANUAL ACTION           |
| L-02 | Vercel Preview isolation: Preview-scoped `MONGODB_URI` + `MONGODB_DB` pointing at a separate database/user **(owner)** | NEEDS MANUAL ACTION           |
| L-03 | `CRON_SECRET` (16+ chars) in Vercel Production — billing and order-email crons refuse to run without it **(owner)**    | NEEDS MANUAL ACTION           |
| L-04 | Gmail sender configured — without it there are no verification, password-reset or order e-mails **(owner)**            | NEEDS MANUAL ACTION           |
| L-05 | At least one admin: `ADMIN_EMAILS` or `npm run make-admin` **(owner)**                                                 | UNVERIFIED                    |
| L-06 | GitHub: branch protection on `main`, secret scanning, push protection, Dependabot **(owner)**                          | NEEDS MANUAL ACTION           |
| L-07 | Hosting plan: Vercel Hobby is for non-commercial use only; CampusCart charges a 5% commission **(owner decision)**     | NEEDS MANUAL ACTION           |
| L-08 | Backups: Atlas Free clusters have no automatic backups; take and verify a first backup **(owner)**                     | NEEDS MANUAL ACTION           |
| L-09 | Terms, Privacy, Refund and other policies reviewed and published **(owner/legal)**                                     | NEEDS MANUAL ACTION           |
| L-10 | Support e-mail address for the Contact page **(owner)**                                                                | NEEDS MANUAL ACTION           |
| L-11 | Complaint workflow for products, stores and orders                                                                     | UNVERIFIED (planned, Phase 2) |
| L-12 | Admin user and product management                                                                                      | UNVERIFIED (planned, Phase 2) |
| L-13 | Recording refunds (the fee engine subtracts `refunded_amount`, but nothing sets it)                                    | UNVERIFIED (planned, Phase 2) |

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

### Planned in this mission

| ID   | Item                                                                                                                                | Status               |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| S-30 | Database guards: local/dev and test runs can't point at a production-looking database by accident                                   | UNVERIFIED (Phase 1) |
| S-31 | Connection strings are redacted from logs and error messages                                                                        | UNVERIFIED (Phase 1) |
| S-32 | Better Auth admin endpoints (`/api/auth/admin/*`, including impersonation) closed; admin user actions go through audited API routes | UNVERIFIED (Phase 1) |
| S-33 | Admin sessions must re-authenticate after 12 hours for admin actions                                                                | UNVERIFIED (Phase 1) |
| S-34 | Unknown `/api/*` paths answer 404 (they currently answer 401)                                                                       | UNVERIFIED (Phase 1) |
| S-35 | Self-service account deletion with safety checks                                                                                    | UNVERIFIED (Phase 1) |

---

## 2. Data integrity and business rules

Commission rules were checked against the code. **Nothing here was changed.**

| Rule (as stated by the owner)                  | Implementation                                                                                                                                                                                                                                    | Status                                                |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| December 2026 is free for sellers              | `BILLING_START_MONTH = "2027-01"` (`shared/types.ts:561`)                                                                                                                                                                                         | VERIFIED                                              |
| 5% commission after that                       | `PLATFORM_FEE_PERCENT = 5` (`shared/types.ts:560`), rounded to 2 decimals                                                                                                                                                                         | VERIFIED                                              |
| Only completed/delivered sales                 | `eligibleSales` counts `status: "delivered"` only, dated by `delivered_at` (`server/lib/billing.ts:110`)                                                                                                                                          | VERIFIED                                              |
| Delivery charges excluded                      | fee uses `subtotal`, never `total`; `shipping_fee` is always 0 at checkout today                                                                                                                                                                  | VERIFIED                                              |
| Cancelled orders excluded                      | only delivered orders count                                                                                                                                                                                                                       | VERIFIED                                              |
| Failed/unpaid excluded                         | an order can't be marked delivered while its online payment awaits verification (`S-05`). **Edge case:** a seller can still mark delivered an order whose online payment they _rejected_ (e.g. buyer paid cash instead); it then counts as a sale | NEEDS MANUAL ACTION (owner to confirm this edge case) |
| Refunds excluded, partial refunds deducted     | the fee subtracts `refunded_amount`, **but no code path records a refund**                                                                                                                                                                        | UNVERIFIED (Phase 2 adds recording)                   |
| Due 1st–10th of the following month            | invoice for month M is due by the end of the 10th of M+1, Dhaka time (`dueAt`)                                                                                                                                                                    | VERIFIED                                              |
| Manual bKash/Nagad payment, admin verification | seller submits TrxID, admin confirms/rejects (`server/routes/payments.ts`)                                                                                                                                                                        | VERIFIED                                              |
| No monthly subscription fee                    | no subscription logic exists                                                                                                                                                                                                                      | VERIFIED                                              |

Other data-integrity facts:

| ID   | Item                                                                                                                                             | Status                                                                                |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| D-01 | Checkout runs in a MongoDB transaction; prices come from the database                                                                            | VERIFIED (existing API tests)                                                         |
| D-02 | One invoice per store per month (unique index), idempotent billing sweeps                                                                        | VERIFIED (existing tests)                                                             |
| D-03 | E-mail outbox: claim-by-update, 10-minute stale-lock release, 5 attempts, 3-day expiry                                                           | VERIFIED (`server/lib/outbox.ts`)                                                     |
| D-04 | `ensureIndexes()` creates missing indexes on the first API request after a deploy — **new index specs reach production automatically on deploy** | NEEDS MANUAL ACTION (owner must know before deploying; see the index plan in Phase 3) |
| D-05 | Public catalogue loads at most 500 products per campus; listings beyond 500 would silently disappear                                             | UNVERIFIED (Phase 3: pagination + single-product endpoint)                            |

---

## 3. Core functionality (owner decisions recorded)

| Feature                                                 | Decision                                                  | Status                             |
| ------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------- |
| Admin user management                                   | required for launch                                       | UNVERIFIED (Phase 2)               |
| Admin product management                                | required for launch                                       | UNVERIFIED (Phase 2)               |
| Product, store and order complaints with admin workflow | required for launch                                       | UNVERIFIED (Phase 2)               |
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

| ID   | Item                                                                         | Status                                 |
| ---- | ---------------------------------------------------------------------------- | -------------------------------------- |
| U-01 | 28 public pages at 390 px: no broken links/images, no overflow, no JS errors | VERIFIED (Playwright crawl, live site) |
| U-02 | Desktop accessibility score 96 (colour contrast)                             | UNVERIFIED (Phase 5)                   |
| U-03 | Widths 360/390/768/1024/1440 incl. dashboards                                | UNVERIFIED (Phase 5)                   |
| U-04 | Footer has no Contact, Terms or Privacy links (add only after legal review)  | BLOCKED (on L-09)                      |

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

| ID   | Item                                                                   | Status               |
| ---- | ---------------------------------------------------------------------- | -------------------- |
| B-01 | Backup / verify / restore tooling with a local round-trip test         | UNVERIFIED (Phase 1) |
| B-02 | First production backup + restore drill **(owner)**                    | NEEDS MANUAL ACTION  |
| B-03 | Paid Atlas backups (M10/Flex) when revenue allows **(owner decision)** | NEEDS MANUAL ACTION  |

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

| ID   | Item                                                                 | Status                         |
| ---- | -------------------------------------------------------------------- | ------------------------------ |
| T-01 | Unit + API tests on a local replica set: 25 files, 202 tests         | VERIFIED (before this mission) |
| T-02 | CI workflow (typecheck, tests on a throwaway MongoDB, build)         | FIXED LOCALLY (`ffb0bc3`)      |
| T-03 | Playwright E2E for buyer, seller and admin with fake data            | UNVERIFIED (Phase 6)           |
| T-04 | Load test on an isolated environment (plan only; run needs approval) | NEEDS MANUAL ACTION            |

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
5. Who may record refunds: admin only (current plan) or sellers with admin review.

---

## Batch log

| Batch   | Summary                    | Commit        | Tests           |
| ------- | -------------------------- | ------------- | --------------- |
| Phase 0 | Discovery and this tracker | (this commit) | n/a (docs only) |
