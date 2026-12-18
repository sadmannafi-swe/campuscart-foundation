# CampusCart

**Your Campus. Your Marketplace.** — the student marketplace of DIU (Daffodil
International University), where verified DIU students open stores and sell to
students on campus. The site opens straight on the DIU marketplace (`/` → `/diu`)
and seller sign-up is for DIU only.

Live: <https://campuscart-foundation.vercel.app/>

## Stack (MERN)

| Layer       | Technology                                                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **M**ongoDB | MongoDB Atlas, official `mongodb` driver, transactions for checkout                                                                      |
| **E**xpress | Express 5 API in `server/`, deployed as one Vercel Node.js function at `/api/*`                                                          |
| **R**eact   | React 19 SPA, TanStack Router (file routes in `src/routes`), TanStack Query, Tailwind v4 + shadcn/Radix                                  |
| **N**ode    | Node 22                                                                                                                                  |
| Auth        | [Better Auth](https://better-auth.com) — e-mail/password, sessions in MongoDB, admin roles, password reset, optional e-mail verification |
| Images      | Cloudinary (signed direct uploads; student ID photos are private)                                                                        |
| E-mail      | Gmail API (seller new-order e-mails, password reset, verification)                                                                       |

```
server/          Express API
  app.ts           routes, CSRF/origin check, error handling
  lib/             db (MongoDB), auth (Better Auth), cloudinary, gmail, outbox, notify
  routes/          public, account, orders, seller, chat, admin
  api.test.ts      end-to-end API tests against a real MongoDB
e2e/             browser tests (Playwright) of the main buyer, seller and admin flows
shared/          types, universities, e-mail templates (used by server + client)
src/             React app (routes, components, hooks in src/lib)
scripts/         dev runner, Vercel build output, make-admin
```

## Features

| Area    | What it does                                                                                                                                                                                                                      |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Buyers  | Browse/search/filter products and stores, cart, Buy Now, checkout (cash on delivery/pickup), order tracking, cancel while pending, purchase-verified reviews, chat with the seller, order notifications (bell + `/notifications`) |
| Sellers | Register with university + student ID, store approval flow, products with photos, orders (forward-only status), earnings, reviews, messages, **e-mail for every new order**                                                       |
| Admins  | `/admin`: approve / reject / unpublish stores, view seller identity (incl. private student ID photo), all orders per store, feature stores/products per university                                                                |

Business rules are enforced by the API, never the UI: prices come from the
database, one order per store inside a MongoDB transaction, you can't order from
your own store, order status only moves forward, only buyers of delivered orders
can review (once per product per order), sellers only touch their own store,
uploads must be in the uploader's own Cloudinary folder, and every mutating
request must come from the site's own origin.

## Setup (one time)

Step-by-step guide with exact screens: [docs/SETUP.md](docs/SETUP.md).

### 1. MongoDB Atlas (free)

1. Create an account at <https://www.mongodb.com/cloud/atlas>, create a free **M0** cluster.
2. _Database Access_ → add a database user with a strong password.
3. _Network Access_ → add `0.0.0.0/0` (Vercel functions use changing IPs).
4. _Connect → Drivers_ → copy the connection string → this is `MONGODB_URI`.

### 2. Cloudinary (free)

Create an account at <https://cloudinary.com>, open _Dashboard → API Keys_ and copy
the **API environment variable** (`cloudinary://KEY:SECRET@CLOUD`) → `CLOUDINARY_URL`.

### 3. Gmail sender (for order e-mails)

1. <https://console.cloud.google.com/> → new project → enable **Gmail API**.
2. _OAuth consent screen_: External, add yourself as test user, then **Publish app**
   (in "Testing" mode refresh tokens expire after 7 days).
3. _Credentials → OAuth client ID → Web application_, redirect URI
   `https://developers.google.com/oauthplayground`.
4. <https://developers.google.com/oauthplayground> → ⚙ _Use your own OAuth credentials_ →
   authorise `https://www.googleapis.com/auth/gmail.send` → _Exchange authorization code_ →
   copy the **refresh token**.

### 4. Vercel → Project → Settings → Environment Variables

| Variable                                                        | Value                                                                                                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                                                  | PostgreSQL (Neon) **pooled** connection string — this branch's code                                                                  |
| `DIRECT_URL`                                                    | PostgreSQL direct (non-pooled) string, for `prisma migrate deploy`                                                                   |
| `MONGODB_URI`                                                   | Atlas connection string — production today, kept as the rollback                                                                     |
| `MONGODB_DB`                                                    | `campuscart` (optional)                                                                                                              |
| `BETTER_AUTH_SECRET`                                            | random 32+ chars; if unset it is derived from `MONGODB_URI` (set it before the PostgreSQL cutover, see `docs/POSTGRES_MIGRATION.md`) |
| `SITE_URL`                                                      | `https://campuscart-foundation.vercel.app` (already set)                                                                             |
| `CLOUDINARY_URL`                                                | from step 2                                                                                                                          |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` | from step 3                                                                                                                          |
| `GMAIL_SENDER`                                                  | the Gmail address that authorised the token                                                                                          |
| `ADMIN_EMAILS`                                                  | your e-mail (comma-separated for several admins)                                                                                     |
| `CRON_SECRET`                                                   | random 16+ chars; enables the daily e-mail retry and billing jobs                                                                    |
| `REQUIRE_EMAIL_VERIFICATION`                                    | `true` to require confirmed e-mails (needs Gmail)                                                                                    |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                      | optional — turns on "Continue with Google" (see below)                                                                               |

After deploying, open `/api/health` (public: only `ok` and `db`). Signed in as an admin,
`/api/admin/health` reports `db`, `cloudinary`, `gmail`,
`cron` and `admins` as configured / not configured (never the values).

### 5. Google sign-in (optional)

1. <https://console.cloud.google.com/> → your project → _APIs & Services → OAuth consent
   screen_: External, app name "CampusCart", support e-mail, then **Publish app**.
2. _Credentials → Create credentials → OAuth client ID → Web application_.
   - Authorised JavaScript origin: `https://campuscart-foundation.vercel.app`
   - Authorised redirect URI: `https://campuscart-foundation.vercel.app/api/auth/callback/google`
3. Copy the client ID and secret into Vercel as `GOOGLE_CLIENT_ID` and
   `GOOGLE_CLIENT_SECRET` (Production), then redeploy. The "Continue with Google"
   button appears on the login pages once both are set; `/api/admin/health` shows `google: true`.

A Google sign-in joins an existing password account with the same e-mail only if that
account's e-mail was already verified; otherwise the user is asked to log in with their
password.

### 6. First admin

Sign up on the site with an e-mail listed in `ADMIN_EMAILS`, confirm it (or set
`emailVerified: true` on your user in Atlas), then open `/admin` — the admin role
is granted automatically. Alternatively run locally:
`npm run make-admin -- you@example.com`.

Further Admins and Moderators are added by an Admin under **Administrative Roles**.
No e-mail confirmation is needed: see [docs/ADMIN_ROLES.md](docs/ADMIN_ROLES.md).

## Seller order e-mails

Placing an order queues a message in `email_outbox` (inside the order
transaction) and sends it immediately via Gmail: order number, items, quantities,
prices, total, buyer name, phone, delivery address, note and a link to the order.
Vercel Cron (`/api/cron/order-emails`, daily on Hobby) retries anything that
failed. Sellers can turn the e-mails off or redirect them in **Seller Dashboard →
Settings**.

## Seller payments (platform fee & featured promotions)

Sellers pay CampusCart through the admin's **personal bKash/Nagad** numbers; an
admin verifies each payment by hand. Nothing is marked paid or activated when a
seller submits — only an admin's confirmation does that.

- **Platform fee: 5% of delivered sales per month** (Asia/Dhaka calendar). Product
  subtotal only: delivery charges, cancelled and undelivered orders never count;
  an order's `refunded_amount` (if any) is deducted. The first period starts on the
  day the store was created; after that, whole calendar months.
- **2027 schedule:** December 2026 (launch) and January 2027 are free — no invoice,
  payment, reminder, overdue status or suspension (`FREE_MONTHS`, sales still
  visible in history). February 2027 (`BILLING_START_MONTH`) is the first calculated
  month: sellers see a running estimate during February but nothing is payable. On
  1 March 2027 each eligible store gets one February invoice, payable 1–10 March;
  overdue rules apply from 11 March. Promotions are sold as usual throughout.
- **Platform Fee popup (seller onboarding):** after the store form passes its checks,
  a popup (`src/components/seller/PlatformFeeDialog.tsx`) explains the fee in Bengali
  before the store is created. It can't be dismissed for 10 seconds (no ×, Escape or
  outside click); then a × appears. Only "বুঝেছি, স্টোর তৈরি করুন" creates the store,
  and the server stores `platform_fee_acknowledged_at`. One store per seller (unique index).
- **Deadline:** the 1st–10th of the following month. From 00:00 on the 11th an
  unpaid fee is overdue and the store is unpublished (`fee_suspension`). The seller
  keeps their dashboard and can still pay; once every overdue fee is confirmed the
  store is published again automatically — unless an admin changed its status by
  hand in the meantime.
- **Featured promotions:** Starter 3 days ৳39 (3 products), Growth 7 days ৳79 (7),
  Premium 15 days ৳149 (15), Business 30 days ৳249 (30). A promotion starts when an
  admin confirms the payment (or when the store's current promotion ends) and lasts
  exactly 24 × days hours. Featuring is checked on every public read
  (`starts_at ≤ now < expires_at`), so it ends on time even between cron runs.
- **Billing job** (`/api/cron/billing`, Vercel Cron daily at 00:05 Dhaka, needs
  `CRON_SECRET`): invoices closed months, marks overdue fees, ends promotions. It
  is idempotent (unique invoice per store and month), and the seller/admin payment
  pages run the same check too (concurrent requests wait for the one in progress;
  no in-memory timers). Admins can also press **Run billing check**.
- **Month statuses** (decided by the API, never the browser): **Upcoming** (the
  sales month is still running — "You cannot pay this month's platform fee yet.
  Payment will be available next month."), **Due**, **Pending verification**
  (submitted, not paid yet), **Paid**, **Overdue**, **No fee** (no eligible sales,
  a free month — December 2026 or January 2027 — or before the store opened), Waived.
- **Amounts:** a fee submission always records the bill's exact fee (a promotion,
  its package price); whatever amount the browser sends is ignored. One open
  payment per bill and one use per TrxID (unique indexes).
- **Seller:** Seller Dashboard → **Payments** (`/sell/dashboard/payments`): Month +
  Year selectors show any month's eligible sales, 5% fee, status, payment window,
  deadline and the one action that applies (`GET /api/seller/payments/month`), plus
  all bills and payment history. The dashboard pops up the oldest due/overdue fee
  (`GET /api/seller/payments/outstanding`) with a **Pay Platform Fee** button that
  opens `/sell/dashboard/payments?month=YYYY-MM&pay=1` with the form ready.
- **Admin:** `/admin/payments` → **Monthly fees** (`GET /api/admin/payments/monthly`):
  choose a month and year to see every seller's eligible sales, fee, status,
  deadline, payment date, method and TrxID, with filters (All, Paid, Unpaid, Pending
  verification, Overdue, No fee), month totals and **Review payment** (approve /
  reject). Also: pending verification, all stores, per-store history, promotions,
  bKash/Nagad numbers and the audit log of every action.
  **Set the bKash/Nagad numbers there first** — sellers see only enabled methods.

Collections: `platform_invoices`, `payment_submissions`, `featured_promotions`,
`payment_config`, `payment_audit_log`, `billing_runs`.

## Security notes

- **Preview isolation:** a Preview deployment must set `MONGODB_DB` to a database other than
  `campuscart`, or every API request answers 503 (it never falls back to production data).
- **Health:** `/api/health` is public and shows only `ok`/`db`; integration details are at
  `/api/admin/health` (admins only).
- **Content-Security-Policy:** generated at build time (`scripts/csp.mjs`); the inline theme
  script is allowed by hash. New external hosts (scripts, API calls, iframes) must be added there.
- **Uploads:** signatures include an image-format allowlist (no SVG/PDF); student-ID photos are
  signed one at a time on request (`/api/admin/applications/:storeId/student-id-photo`).
- **Write limits:** per signed-in account, never per IP (campuses share one address) — see
  `server/lib/userRateLimit.ts`. Over the limit the API answers 429 with `Retry-After`.
- **Admin audit log:** moderation, featuring, events and student-ID photo views go to
  `admin_audit_log` (`GET /api/admin/audit`); store status and payments to `payment_audit_log`.
- **Payments:** an order can't be marked delivered while its bKash/Nagad payment awaits
  verification; buyers can't self-cancel after payment is verified; confirming less than an
  invoice's amount requires a note.
- **Known, accepted:** `zod` 3 has a memory-exhaustion advisory fixed only in zod 4 (a major
  upgrade, pending a compatibility review). Request bodies are capped at 200 KB before
  validation, which bounds it.

## Brand images

Put the logo files in `public/brand/`: `campuscart-logo.png`,
`campuscart-main-logo.png`, `diu.png`, `nsu.png`, `brac.png`, `du.jpg`, `ewu.jpg`.
Until then a text badge is shown in their place.

## Sample catalogue (development only)

Production shows only real listings. The old sample stores/products live in
`src/data/fixtures/sampleCatalog.ts` for tests and local design work; set
`VITE_SAMPLE_CATALOG=true` in `.env.local` to show them in `npm run dev`. They
are compiled out of production builds.

## Development

```sh
npm install                    # also runs `prisma generate`
cp .env.example .env.local     # fill in DATABASE_URL etc.
npm run db:migrate             # apply prisma/migrations to DATABASE_URL (DIRECT_URL if set)
npm run dev                    # API on :3001 + Vite on :5173 (proxies /api)
```

```sh
npm run typecheck
npm test                                   # unit tests (warns which API test files it skips)
TEST_DATABASE_URL="postgresql://postgres:<pw>@127.0.0.1:5432/postgres" npm test   # + API tests
npm run build                              # dist/ + .vercel/output (static + api function)
npm run e2e                                # browser tests of the built site (run build first)
npm run check:auth-indexes                 # read-only: auth indexes + duplicate counts (PostgreSQL)
npm run check:auth-indexes:mongo           # the same for the MongoDB rollback database
```

`TEST_DATABASE_URL` points at a **local** PostgreSQL server; each API test file creates its
own `cc_test_<random>` database, applies the migrations and drops it afterwards (anything not
on localhost is refused). Without it the API test files are skipped (listed in a warning). In
CI, or with `REQUIRE_TEST_DB=1`, a missing or unreachable test database fails the run instead.
`TEST_MONGODB_URI` (a local replica set) is only needed for the MongoDB rollback tools' tests.
`.github/workflows/ci.yml` runs typecheck, lint, all tests against a throwaway PostgreSQL 17
(plus MongoDB for the rollback tools), the build and the browser tests on every push and pull
request; it never deploys.

`npm run e2e` (Playwright, `e2e/`) starts the API and `vite preview`, recreates and seeds a
`campuscart_e2e` database on a **local** PostgreSQL (`E2E_DATABASE_URL`, else
`TEST_DATABASE_URL`; anything not on localhost is refused), then drives a browser through the
public pages, a buyer signing up and ordering, the seller handling the order and listing a
product, and an admin approving a store. Cloudinary and analytics are faked, so it needs no
accounts or keys.

A local PostgreSQL for tests: `docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=<pw> postgres:17`.
A local replica set for the MongoDB rollback tools' tests:
`docker run -d -p 27017:27017 mongo:8 --replSet rs0` then `docker exec <id> mongosh --eval 'rs.initiate()'`.
