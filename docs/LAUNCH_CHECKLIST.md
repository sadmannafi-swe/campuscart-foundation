# CampusCart — launch checklist

Last checked: 14 December 2026 (final release audit, §0). This is the short, current list: what is done, and
what only the owner can do. The detailed history stays in
`docs/PRODUCTION_READINESS.md`; SEO details are in `docs/SEO.md`.

Secrets are never written here. Settings are listed by name only.

---

## Release, 14 December 2026: 2027 billing schedule + Platform Fee popup

- **Billing:** December 2026 and January 2027 are free (`FREE_MONTHS`). February 2027 is
  the first calculated month (estimate only). On 1 March 2027 each eligible store gets one
  February invoice, payable 1–10 March; overdue/suspension from 11 March. Promotions unchanged.
- **Popup:** seller onboarding shows the Platform Fee popup before the store is created
  (10 s before it can be closed). The store records `platform_fee_acknowledged_at`.
- **Database:** no migration. One new optional field on new stores; existing records untouched.
  Production had 0 invoices and 0 billing runs before the release.
- **Rollback:** Vercel → Project → Deployments → the previous production deployment
  (`dpl_CSHzSV9uZ11JhHMWTB3xkSFet61k`, commit `37c9066`) → **Instant Rollback**. Or revert the
  release commits on `main` and push. No data needs reverting. **If you roll back, redeploy the
  billing change before 31 January 2027, 18:00 UTC**, or January invoices would be created.
- **Hosting terms (owner decision, open):** Vercel's Terms of Service, §4 "Hobby Plan": "You shall
  only use the Services under a Hobby plan for your personal or non-commercial use." CampusCart
  already takes paid promotions and will collect the 5% fee from March 2027. Decide on a plan
  that permits commercial use (e.g. Vercel Pro) or another host before fee collection starts;
  nothing was purchased or changed.
- **First scheduled billing cron (checked 14 December 2026, 19:20 UTC, read-only):** it
  fired at 18:16 UTC. Its HTTP status is **not confirmed**: the Hobby plan keeps runtime
  logs for about 1 hour, and the 18:16 entry had already expired when checked (Observability
  queries need a paid plan). The database shows the expected result for a free month:
  `platform_invoices` 0, `billing_runs` 0. `featured_promotions` unchanged at 8 (active 2,
  awaiting_payment 1, cancelled 3, expired 2). To confirm `CRON_SECRET` reaches the function,
  look at Vercel → Logs within an hour after 18:05 UTC on any day: 200 = working, 401 = secret
  missing.
- **First scheduled order-emails cron (checked 15 December 2026, 04:53 UTC, read-only):** it
  is scheduled for 03:17 UTC. Its result is **not confirmed**: the 03:17 entry was past the
  Hobby plan's 1-hour runtime-log retention when checked, so whether it answered 200 with
  `configured: false` (expected while Gmail is unset) cannot be shown from logs. The endpoint
  was not called by hand. To confirm, look at Vercel → Logs between 03:17 and 04:15 UTC on any
  day: 200 = working, 401 = `CRON_SECRET` not reaching the function.

## 0. Pre-launch audit, 14 December 2026

Fixed in this release (API-enforced, with tests in `server/launch.test.ts`):

| Severity | Issue                                                                                                                                              | Fix                                                                                                                                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| High     | The API accepted NSU, BRAC, EWU and DU for the catalogue, stores, orders, seller registration and Pre-Owned/BashaLagbe/Blood posts.                | `is_open` in `shared/universities.ts`: only DIU is open. Closed campuses get 400. The others stay defined (`is_active`) so opening one later is a one-line change.                                                  |
| High     | A store that never saved delivery settings offered free delivery to every area (2 live stores were in this state).                                 | No settings = pickup only, in the shared quote, the payment options and order creation (the old address-only request shape no longer gets free delivery). Checkout switches to pickup; sellers see a set-up notice. |
| Medium   | Help said password-reset e-mails are always sent; refund, cancellation, payment-check and delivery rules weren't written down for buyers.          | Help now has "How online payments are checked", "Delivery and pickup" and "Cancellations and refunds", written from what the API does; Terms link to them. No guarantees added.                                     |
| Low      | The seller's new-order notice didn't say an online payment was waiting to be checked; the admin dashboard polled an Admin-only API for Moderators. | Notice now ends "· bKash/Nagad payment to verify"; the dashboard only asks for orders when the viewer is an Admin. `/api/admin/orders` also redacts payment fields for non-Admins as a second guard.                |

Checked and fine: Moderators get 403 on orders, order payments, refunds, users,
roles, payments, audit and health; `role` can't be set by a client; upload formats are
signed (no SVG/PDF) and land in the uploader's own folder; payment proofs and student-ID
photos are private Cloudinary assets; sitemap and SEO pages list DIU only.

Follow-up, 14 December 2026 (later the same day):

- `CRON_SECRET` set in Production (Sensitive). Cron schedule is in the build output:
  `/api/cron/billing` daily 18:05 UTC (00:05 Dhaka), `/api/cron/order-emails` daily
  03:17 UTC. Both reject a missing or wrong `Authorization: Bearer` token.
- Billing is idempotent (one invoice per store per month, unique index, compare-and-set
  state changes); tests: "the billing cron is protected and idempotent", "running the
  billing job again never duplicates or re-charges", "no invoice is ever generated for
  December 2026". Production had 0 invoices and 0 billing runs before the change.
- Backup scripts: an encrypted snapshot backup, verify and restore were run end to end on
  an isolated local database (38 documents, counts matched); restore refused the name
  `campuscart` and a non-empty database; a wrong passphrase could not decrypt. The real
  production backup still has to be taken by the owner (this environment has no
  production connection string, by design).
- Help corrected: the order label is "Pending verification" and sellers mark payments
  "Verified"/"Rejected"; pickup is the campus pickup point (Knowledge Tower, AB4
  Building), not a seller-specific one. Live `POST /api/auth/request-password-reset`
  returns 503 `PASSWORD_RESET_UNAVAILABLE` until Gmail is configured, as Help says.

Final release audit, 14 December 2026 (fixed, with regression tests):

| Severity | Issue                                                                                                                                                                                    | Fix                                                                                                                                                                                                                                                                                                                                        |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| High     | `zod` (direct dependency, request validation) had advisory GHSA-mrhx-c7xc-m3w5 (memory use on oversized arrays). Measured under our 200 KB body cap: ~20 MB and ~80 ms per request.      | Upgraded to zod 4.6.7 (`npm audit`: 0 vulnerabilities). Adapted the API: enum-keyed delivery records are partial, custom messages use `message`, `zodMessage` reads zod 4 issues. All production `_id`s checked read-only against the stricter UUID rule.                                                                                  |
| Medium   | The 8 MB image limit was checked in the browser only.                                                                                                                                    | The API now checks the stored original's size (HEAD to our own Cloudinary) when an image is attached to a product, store logo, Pre-Owned/Basha post, event banner, profile photo, student ID or payment screenshot; >8 MB gets 400. If Cloudinary can't be reached the save goes ahead (fail-open, Cloudinary's plan limit still applies). |
| Low      | "Mark notifications read" rejected the whole request when it included a role notice (id `staff-role-<uuid>`, not a plain UUID), so a new Moderator's notices could never be marked read. | Ids are any string up to 100 characters; the update stays scoped to the caller's own notifications.                                                                                                                                                                                                                                        |

Checked live on production (read-only): HSTS, CSP, `X-Frame-Options: DENY`, nosniff,
referrer and permissions policies; cross-origin POSTs get 403 and no CORS grant;
`/sitemap.xml` (34 URLs) lists DIU pages only; closed campus pages are `noindex`;
cart, checkout, orders, account, chat, notifications, seller dashboard, reset-password and
`/ccadmingo` send `X-Robots-Tag: noindex`; unknown paths return 404. No secrets in the
repository (pattern scan: only placeholders and test fakes). Production dependency
licences: MIT/ISC/Apache/BSD/MPL-2.0 only.

Vercel plan (read-only check): **Hobby**. Cron jobs on Hobby run at most once a day, at any
time inside the scheduled hour (billing: 18:00–18:59 UTC). Billing is idempotent and
date-based, so that precision is acceptable. Vercel's terms limit Hobby to non-commercial
use, and CampusCart charges sellers, so moving to Pro is an owner decision (§1 #5).

### Free-tier limits (৳0 budget), checked 14 December 2026

| Service                | Plan                     | Limits that matter (vendor docs)                                                                                                                                                                    | Current use / risk                                                                                                                                                    |
| ---------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel                 | Hobby                    | Per month: 100 GB Fast Data Transfer, 1M function invocations, 4 CPU-hours Active CPU, 1M CDN requests. Over a limit: "wait until 30 days have passed". Runtime logs kept 1 hour. Crons once a day. | Low traffic so far. **Risk: going over pauses the site for the rest of the period, and Hobby is for non-commercial use.** Watch Usage weekly in the Vercel dashboard. |
| MongoDB Atlas          | Free (M0), AWS Mumbai    | 512 MB incl. indexes; 100 operations/second; 500 connections; 10 GB in + 10 GB out per rolling 7 days (throttled above); **no automatic backups**; paused after 30 days with zero connections.      | 84 KB data + 3.3 MB indexes (<1%). The throughput cap is the first limit a busy launch day would hit (slower, not down). Backups are manual (§1 #6).                  |
| Cloudinary             | Free                     | Monthly credit allowance shared by storage, bandwidth and transformations (see Cloudinary dashboard → Usage).                                                                                       | Not readable from here (no dashboard access by design). Images are capped at 8 MB and thumbnails are resized, which keeps bandwidth low.                              |
| Gmail API              | Free                     | The API itself has no charge; a personal Gmail account can send a limited number of messages a day (about 500).                                                                                     | Not configured yet (§1 #2). Fine for password resets and new-order notices at soft-launch scale.                                                                      |
| Google sign-in (OAuth) | Free                     | No cost.                                                                                                                                                                                            | Configured.                                                                                                                                                           |
| GitHub Actions         | Free (public repository) | Standard runners are free for public repositories.                                                                                                                                                  | ~2 minutes per CI run. The repository being public is fine: no secrets in it, every permission is enforced by the API.                                                |

Production document counts on 14 December 2026 (read-only), to check the first backup
against: account 7, admin_audit_log 6, auth_attempts 4, bashalagbe_listings 1,
blood_requests 1, complaints 2, conversations 9, donor_profiles 2, email_outbox 11,
featured_promotions 8, messages 20, notifications 33, orders 11, payment_audit_log 7,
payment_config 1, payment_submissions 4, preowned_listings 1, products 7, rateLimit 9,
reviews 2, seller_identities 3, sellers 3, session 24, session_roles 7, staff_roles 2,
store_follows 1, stores 3, user 6, user_presence 3 (198 documents, 34 collections; the
others are empty). Counts change as people use the site; a backup taken later should
be close, not identical.

## 1. Owner actions, most important first

| #   | What                                                                                                                                                                   | Why it matters                                                                                                                                                                                                                                                                           | Where                                                                            |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1   | ~~Add `CRON_SECRET`~~ **Done 14 Dec 2026** (Sensitive, Production only)                                                                                                | Billing starts with February 2027 (January 2027 is free), so the first invoices appear on 1 March 2027 (payable 1–10 March) — **deploy that change before 31 Jan 2027 18:00 UTC**; the first scheduled run (18:05 UTC daily) also ends featured promotions that are past their end date. | —                                                                                |
| 2   | Add the Gmail sender: **`GMAIL_CLIENT_ID`**, **`GMAIL_CLIENT_SECRET`**, **`GMAIL_REFRESH_TOKEN`**, **`GMAIL_SENDER`** (optional `GMAIL_SENDER_NAME`) to **Production** | Not set today. Without them: no password-reset e-mails (a user who forgets their password is stuck unless they use Google sign-in), no verification e-mails, no new-order e-mails to sellers. Steps: `docs/SETUP.md`.                                                                    | Same page                                                                        |
| 3   | Read the four policy pages and correct anything that isn't how you run CampusCart                                                                                      | `/privacy`, `/terms`, `/seller-rules`, `/help` were written from how the site actually works, but they are drafts, not legal advice. Check especially: the prohibited-items list, the 5% fee and due date, "laws of Bangladesh", data deletion.                                          | Text is in `src/routes/privacy.tsx`, `terms.tsx`, `seller-rules.tsx`, `help.tsx` |
| 4   | Google Search Console: add the Domain property `campuscart.com.bd`, verify, submit `https://www.campuscart.com.bd/sitemap.xml`                                         | Lets Google find every listing and shows real search data. Verification adds one DNS TXT record (a DNS change, so it's yours to make).                                                                                                                                                   | https://search.google.com/search-console — steps in `docs/SEO.md` §12            |
| 5   | Vercel plan                                                                                                                                                            | Vercel Hobby is for non-commercial use; CampusCart charges sellers a commission. Decide whether to move to Pro.                                                                                                                                                                          | https://vercel.com/docs/limits/fair-use-guidelines                               |
| 6   | First **production** backup (`npm run db:backup -- --yes`, then `db:verify-backup`), kept in two places                                                                | Atlas Free has no automatic backups. The scripts and the restore drill were verified on 14 Dec 2026 on an isolated local database (§0); only your copy of the real data is missing.                                                                                                      | `docs/BACKUP_AND_RECOVERY.md`                                                    |
| 7   | GitHub: branch protection on `main`, secret scanning, Dependabot                                                                                                       | Stops accidental pushes and leaked keys.                                                                                                                                                                                                                                                 | `docs/GITHUB_SETUP.md`                                                           |
| 8   | Optional: social profiles                                                                                                                                              | If CampusCart has a Facebook page or similar, send the links; they can be added to the site's structured data (`sameAs`) so Google ties them to the brand.                                                                                                                               | —                                                                                |

Already set in Production (checked by name, values not read): `MONGODB_URI`,
`MONGODB_DB`, `BETTER_AUTH_SECRET`, `SITE_URL` (www), `TRUSTED_ORIGINS`,
`CLOUDINARY_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CRON_SECRET`. `ADMIN_EMAILS` is not
set; admins are recognised by their role in the database, which works without it.

Preview deployments of the work branch use their own database (a branch-scoped
`MONGODB_URI`/`MONGODB_DB`), so Preview never touches production data. Other
branches have no database setting and can't reach production either.

---

## 2. Done and verified

| Area                 | What was checked                                                                                                                                                                                      |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Support contact      | Admin WhatsApp `+880 1883-240405` on the Help, Seller rules, Privacy and Terms pages and the seller dashboard's Help page; a test fails if it is ever a placeholder again.                            |
| Trust pages          | Help & contact, Seller rules, Privacy policy, Terms of use: linked from every footer, in the sitemap, with their own titles and descriptions in the HTML.                                             |
| Accessibility        | axe-core on every public page at 390 and 1440 px: no violations (contrast, heading order, landmarks, tap targets fixed).                                                                              |
| End-to-end tests     | 16 browser tests (Playwright) run on every push in GitHub Actions: browsing, search, sign-up, cart, checkout, order status, seller wizard, earnings, admin store approval, admin users, access rules. |
| Unit and API tests   | 53 files, 429 tests, on a real MongoDB replica set.                                                                                                                                                   |
| SEO                  | Server-rendered titles, descriptions, canonical links and Product data; real 404s; sitemap; robots.txt; GA4 (`G-21JXSM1S0Y`) on www only.                                                             |
| Speed                | See section 3.                                                                                                                                                                                        |
| Security spot-checks | Admin API refuses buyers (401/403); user list returns no password data; seller order API is scoped to the seller; uploads must be in the uploader's own Cloudinary folder.                            |

---

## 3. Speed

Changes in this round: listing photos are served at the size each screen needs
(`srcset`, AVIF/WebP via Cloudinary), the first cards on a listing page load at once
and the first two before anything else, the browser connects to Cloudinary while the
app loads, and a product page's HTML now tells the browser to fetch the main photo
immediately instead of after the app starts.

Measured before deploy with Lighthouse (mobile, simulated slow 4G), the previous build
against this one, same live data, medians of 2–3 runs. The test server sent files
uncompressed, so absolute times are slower than the real site; compare the columns.

| Page                | Page weight before → after | Largest paint before → after |
| ------------------- | -------------------------- | ---------------------------- |
| BashaLagbe listings | 4,749 KiB → 1,180 KiB      | 25.8 s → 8.5 s               |
| Pre-Owned listings  | 1,665 KiB → 1,093 KiB      | 10.6 s → 8.2 s               |
| All products        | 1,235 KiB → 1,188 KiB      | 8.5 s → 8.2 s                |
| A product page      | 1,198 KiB → 1,214 KiB      | 8.9 s → 8.9 s (see below)    |

On /products and product pages the photo waits for the app's JavaScript; the photo
itself is already small. A product page's early photo download is added by the
server, which this test didn't include; it is measured on the live site after deploy
(section 4). The next speed step would be splitting the app's JavaScript so a page
loads only what it uses.

---

## 4. Live checks after the 12 December deploy (`d8682ce`)

- Status codes: `/` and all public pages 200 (incl. the four policy pages); `/diu` →
  308 `/`; unknown pages and removed listings 404.
- Sitemap lists `/help`, `/seller-rules`, `/privacy`, `/terms`.
- A product page's HTML carries the photo preload, matching the page's own image.
- axe-core on 19 pages × 5 widths (95 combinations): 0 violations.
- Anonymous visitors to `/ccadmingo` and old `/admin` addresses are sent home.
- Lighthouse, mobile, live site (before → after, after = median of 2 runs):

| Page         | Performance | Accessibility | Largest paint |
| ------------ | ----------- | ------------- | ------------- |
| Home         | 71 → 76     | 100 → 100     | 3.3 s → 3.4 s |
| All products | 58 → 63     | 98 → 100      | 6.1 s → 5.7 s |
| A product    | 59 → 62     | 96 → 100      | 6.7 s → 5.9 s |
| Stores       | 79 → 79     | 94 → 100      | 3.3 s → 3.3 s |
| Pre-Owned    | 58 → 64     | 90 → 100      | 8.4 s → 5.3 s |
| About        | 59 → 61     | 95 → 100      | 6.1 s → 6.2 s |

Best practices and SEO stay at 100. Lighthouse scores move a few points between runs.

`campuscart-foundation.vercel.app` now answers "deployment not found": that address
is no longer attached to the project in Vercel (only `campuscart.com.bd` and
`www.campuscart.com.bd` are). This was a dashboard setting, not this deploy, and it
doesn't affect the live site. If old links to it matter, add it back in Vercel →
Settings → Domains as a redirect to `www.campuscart.com.bd`.

---

## 5. Known, not blocking launch

- `zod` 3 has a published memory-exhaustion advisory (GHSA-mrhx-c7xc-m3w5) for very
  large arrays. The API caps request bodies at 200 KB, which keeps any array small, so
  the practical risk is low. Moving to zod 4 is a planned follow-up, not a launch task.
- Product listings are drawn in the browser; titles, descriptions and Product data are
  already in the HTML for search engines.
- No guarantee of a first-page Google ranking can be made. What the site can do is in
  place; ranking depends on Google, links from other sites and time.
