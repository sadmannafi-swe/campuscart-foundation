# CampusCart index plan (Phase 3H)

> This plan describes the **MongoDB** indexes (production until the PostgreSQL cutover). The
> PostgreSQL indexes are defined in `prisma/schema.prisma` / `prisma/migrations/`; the MongoDB
> audit script is now `scripts/check-auth-indexes-mongo.ts`.

**Status: proposal only.** Nothing here has been applied to production, and
`INDEX_SPECS` in `server/lib/db.ts` is unchanged. Every index below needs the
owner's approval before it is added there, because `ensureIndexes()` creates new
`INDEX_SPECS` entries in production automatically on the first request after a
deploy (tracker item D-04).

## Summary

- **No index is a launch blocker.** At launch-like scale (about 3,000 visible
  listings) every public request measured here answered in 3–25 ms locally with
  today's indexes. The one exception is the rating sort and the "4★ & up" filter,
  at about 90 ms.
- **At 10× that size (about 30,000 visible listings) today's indexes stop
  fitting the queries.** The default newest-first page reads all 33,000
  listings of approved stores and sorts them in memory to return 24. The home
  page's featured listings walk the whole catalogue. Rating sort and filter take
  0.8–0.9 s.
- **Four small, non-unique indexes (Tier 1, about 3.6 MB at 45,000 listings and
  78,000 reviews) remove the in-memory sorts and catalogue walks.**
  - Catalogue page queries (newest first, by category, featured), timed alone:
    40–64 ms → 1–4 ms.
  - Home featured listings: 129 ms → 11 ms end to end.
  - The seller's own-store lookup, run on every seller request, stops
    scanning the `stores` collection.
- **Two costs cannot be fixed with indexes.** Both have options below, and both
  are owner decisions.
  - The exact "N listings found" total reads every matching listing (about
    25–30 ms at 30,000).
  - The rating sort computes every listing's average on each request.

## Method

- **Isolation.**
  - A local mongod 8 replica set on 127.0.0.1, in scratch databases named
    `cc_explain_<digits>`. The harness refuses any other host or name.
  - Fake, deterministic data only. Nothing ran against Atlas.
- **Large data set.**
  - 440 stores: 300 approved DIU, 30 pending, 10 rejected, 100 NSU.
  - 45,400 listings, of which 29,572 are visible in the DIU marketplace.
  - Listing mix: about 9% inactive, 1.5% hidden by an admin, 5% with variants,
    25% with a valid offer and 0.5% featured by an admin.
  - 78,149 reviews on 25% of the visible listings.
  - 50 paid promotions, 20 of them running.
- **Launch-like data set.** The same shape at a tenth of the size: 44 stores,
  4,540 listings (2,940 visible in DIU) and 7,965 reviews.
- **Indexes.** Production's exact index set, created by the app's own
  `ensureIndexes()`.
- **Queries.**
  - Built with the app's own functions: `parseCatalogQuery`, `catalogFilter`,
    `catalogSort` and `listingBase`.
  - Explained with `explain("executionStats")`.
  - Each count is explained the way `countDocuments` runs it (`$match` then
    `$group`).
- **End-to-end timings.**
  - The real Express app, in process via supertest: one warm-up, then 7 runs,
    reporting the median.
  - Query-only timings: 15 runs, median.
  - Absolute numbers are from a local machine. Atlas adds network round trips
    and, on shared tiers, slower CPU. The documents read carry over unchanged.
- **Candidates.** Created and dropped one at a time, in the scratch databases
  only.
- **Whole app.** The full API test suite (286 tests) was run with every
  operation logged on the local mongod (slow-operation threshold 0, restored to
  100 afterwards), and every collection scan was collected (appendix).

## Current indexes that the public catalogue uses

| Collection            | Keys (from `INDEX_SPECS`)                                                |
| --------------------- | ------------------------------------------------------------------------ |
| `products`            | `{store_id: 1, created_at: -1}`, `{is_active: 1, created_at: -1}`        |
| `reviews`             | `{order_id: 1, product_id: 1}` unique, `{product_id: 1, created_at: -1}` |
| `stores`              | `{seller_id: 1}` unique, `{status: 1, university_slug: 1}`               |
| `featured_promotions` | `{university_slug: 1, status: 1, expires_at: 1}` and two others          |

The catalogue sorts newest first with an `_id` tie-breaker
(`{created_at: -1, _id: 1}`), so that pages never repeat or skip a listing. No
index ends in `_id`, so every catalogue page is sorted in memory. The legacy
`GET /api/products` sorts by `created_at` alone and walks
`{is_active: 1, created_at: -1}` without an in-memory sort.

## Findings

Documents read per request (index keys or documents, whichever is larger). The
last two columns are end-to-end median times in ms, from today's indexes → Tier 1.

| Request (≈30k visible listings)  | Today                            | With Tier 1                | ~30k: ms  | ~3k: ms |
| -------------------------------- | -------------------------------- | -------------------------- | --------- | ------- |
| Catalogue, newest, page 1        | 33,093, sorted in memory         | 28                         | 65 → 42   | 9 → 9   |
| Catalogue, newest, page 50       | 33,093, sorted in memory         | 1,316                      | 56 → 42   | 11 → 13 |
| Catalogue, one category          | 33,093, sorted in memory         | 122                        | 39 → 42   | 7 → 6   |
| Catalogue, in stock + category   | 33,093, sorted in memory         | 409                        | 37 → 64   | 7 → 7   |
| Offers (`/offers`)               | 41,260, sorted in memory         | 93                         | 45 → 34   | 9 → 8   |
| Search "calc"                    | 33,093, sorted in memory         | 133                        | 64 → 61   | 9 → 10  |
| Last 30 days                     | 1,615, sorted in memory          | 28                         | 9 → 9     | 6 → 5   |
| Home featured listings (60)      | 33,093, sorted in memory         | 322, small sort            | 129 → 11  | 14 → 7  |
| Price low → high                 | 41,260, sorted in memory         | 32,188, sorted in memory   | 103 → 84  | 8 → 9   |
| Price high → low, page 10        | 33,093, sorted in memory         | 33,093, sorted in memory   | 76 → 74   | 9 → 9   |
| Rating sort                      | 33,093 + 78,149 review documents | 33,093 + review index only | 926 → 786 | 93 → 88 |
| Rating 4★ & up                   | 33,093 + 78,149 review documents | 33,093 + review index only | 826 → 694 | 83 → 86 |
| Store page (one store)           | 110, sorted in memory            | 110, sorted in memory      | 5 → 6     | 4 → 4   |
| Product page (by slug)           | 2                                | 2                          | 4 → 7     | 3 → 4   |
| Cart lookup (50 ids)             | 100                              | 100                        | 6 → 10    | 5 → 5   |
| Category counts                  | 33,000                           | 33,000                     | 33 → 35   | 6 → 7   |
| Search suggestions "calc"        | 259                              | 205                        | 4 → 5     | 3 → 3   |
| Store directory (`/api/stores`)  | 33,000 + 78,149 review documents | 33,000 + review index only | 231 → 153 | 25 → 18 |
| Legacy `GET /api/products` (500) | 704                              | 557                        | 20 → 20   | 20 → 21 |

### The page queries alone

Same data, query only, without the count:

| Page query                          | Today   | With I-1 and I-2 |
| ----------------------------------- | ------- | ---------------- |
| Newest, page 1                      | 45.8 ms | 2.0 ms           |
| Newest, page 50                     | 53.4 ms | 3.8 ms           |
| One category                        | 40.5 ms | 1.4 ms           |
| Featured (60)                       | 64.0 ms | 2.3 ms           |
| Price low → high (with I-6, Tier 2) | 42.5 ms | 1.2 ms           |

### Reading the end-to-end numbers

- **The total count dominates at 30k.** It is the "N listings found" figure
  (`countDocuments`), and it has to read every matching listing: about 25–32 ms
  at 30k listings, with or without the new indexes.
- **Run-to-run noise is about ±20 ms.** That is why some rows look slower with
  Tier 1 (for example "in stock + category"), even though the documents read
  fell from 33,093 to 409. The documents read and the query-only timings above
  are the reliable comparison.
- **A covering index does not fix the count.** A wide index was tested
  (`{university_slug, is_active, created_at, _id, store_id, moderation,
category}`) that lets the count be answered from the index alone.
  - The planner chose it for only some filters.
  - Forced with a hint, it saved about 10 ms on the unfiltered count
    (32 → 22 ms) and was slower for one category (25 → 32 ms).
  - Not recommended.
- **At launch-like scale Tier 1 changes little.** Differences are within
  ±2 ms, apart from home featured listings (14 → 7 ms) and the store directory
  (25 → 18 ms). That is why Tier 1 is recommended before growth, not as a
  launch fix.

## Recommendations

### Tier 1: add before the catalogue passes about 5,000 listings (owner approval)

| #   | Collection | Keys                                                         | Serves                                                                                                                                         | Evidence (≈30k)                                                                                          | Size (45k listings, 78k reviews) |
| --- | ---------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------- |
| I-1 | `products` | `{university_slug: 1, is_active: 1, created_at: -1, _id: 1}` | Every newest-first catalogue page (home "latest", `/products`, `/offers`, `/new-arrivals`, search), search suggestions, legacy `/api/products` | 33,093 → 28 read on page 1; no in-memory sort                                                            | 2.46 MB                          |
| I-2 | `products` | `{featured_university_slug: 1}`                              | Home "featured listings" (`featured=1`) and its count                                                                                          | 33,093 → 322 read; 129 → 11 ms; the work follows the number of featured listings, not the catalogue size | 0.18 MB                          |
| I-3 | `reviews`  | `{product_id: 1, rating: 1}`                                 | Ratings in every listing response, the store directory's ratings, and the rating sort's lookups: all read from the index alone                 | Store directory: 78,149 → 0 review documents, 231 → 153 ms                                               | 0.91 MB                          |
| I-4 | `stores`   | `{user_id: 1}`                                               | The seller's own store, looked up on every seller API request (`storeOf` in `seller.ts`, `payments.ts`), and the admin user list               | Full scan of `stores` → 1 document (0.9 → 0.4 ms at 440 stores)                                          | < 0.1 MB                         |

The exact lines to add to `INDEX_SPECS`, **only after approval**:

```ts
ix("products", { university_slug: 1, is_active: 1, created_at: -1, _id: 1 }),
ix("products", { featured_university_slug: 1 }),
ix("reviews", { product_id: 1, rating: 1 }),
ix("stores", { user_id: 1 }),
```

None is unique, so creating them can never fail on existing data.

### Tier 2: when the data grows (measure first)

| #   | Collection            | Keys                                                                   | Why                                                                                                                                                                                                                                                                                                                         |
| --- | --------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I-5 | `products`            | `{user_id: 1}`                                                         | The seller "Reviews" page (`GET /api/seller/reviews`) finds the seller's listings by owner and scans every listing: 13.5 → 1.3 ms at 45k listings.                                                                                                                                                                          |
| I-6 | `products`            | `{university_slug: 1, is_active: 1, price: 1, created_at: -1, _id: 1}` | Price low → high: 42.5 → 1.2 ms (query only, 30k). Price high → low keeps "newest first among equal prices", so it needs its own mirror index (`price: -1`), or a tie-breaker change, which is a product decision.                                                                                                          |
| I-7 | `orders`              | `{status: 1, created_at: -1}`                                          | `migrateOrderStatuses()` runs on the first request of every new server instance and scans all orders, and so do the admin and billing status queries. The alternative is to remove that one-time migration once production is confirmed migrated (owner check: no orders with status `pending`, `processing` or `shipped`). |
| I-8 | `conversations`       | `{store_id: 1, first_message_at: 1}`                                   | Seller analytics: conversations per store.                                                                                                                                                                                                                                                                                  |
| I-9 | `payment_submissions` | `{invoice_id: 1, submitted_at: -1}`                                    | Payment history of one invoice.                                                                                                                                                                                                                                                                                             |

### Not index problems

R-1 and R-2 are owner decisions. R-3 needed no decision and is fixed locally.

- **R-1: Rating sort and "4★ & up".**
  - **Why it is slow.** The catalogue joins every matching listing to its
    reviews on each request: 926 / 826 ms at 30k listings and about 90 ms at
    3k. With I-3 it falls to 786 / 694 ms.
  - **The fix.** Store `rating_shown` and `review_count` on each listing.
    - Update them in the same transaction that inserts a review. That is the
      only place a review is written (`orders.ts`). Reviews are never edited or
      deleted, and account deletion only blanks the author's name.
    - Backfill once.
    - Add the index
      `{university_slug: 1, is_active: 1, rating_shown: -1, created_at: -1, _id: 1}`.
  - **Measured in the scratch database (query only):** rating sort
    784 → 81 ms, and "4★ & up" 717 → 8 ms.
  - **Why it needs approval.** It is a schema change and a production backfill.
- **R-2: Exact totals.**
  - "N listings found" reads every matching listing.
  - Pages already stop at 100 × 24 = 2,400 listings ("search or filter to see
    the rest"). Counting at most 2,401 and showing "2,400+" would keep the cost
    bounded at any catalogue size.
  - It is a visible text change, and it only matters above about 10,000
    listings.
- **R-3: Store directory on product pages (fixed locally).**
  - `/api/stores` reads every visible listing and its reviews to give
    per-store totals: 153–231 ms and 110 KB at 300 stores.
  - The product page's "Sold by" card used to call it to show one store.
  - It now reads only that store: `GET /api/stores/:id` returns the same
    listing count and rating, computed by the same code as the directory.
    That is 377 bytes instead of 11.5 KB at 30 stores, and about 2 ms of
    database time at 300 stores.
  - The directory itself is unchanged. It is still used by the stores page,
    the products page (store names for search and the store filter) and the
    header search once it is opened.

## Rollout (after approval)

1. Add the approved lines to `INDEX_SPECS` in a normal commit, and run
   typecheck and tests.
2. Deploy as usual.
   - On the first request of each new server instance, `ensureIndexes()` finds
     the index missing and creates it. It matches by key pattern, not by name.
   - If creation fails, the error is logged and the request is still served
     (`server/app.ts`). Creation is retried after `INDEX_RETRY_MS`.
   - Since MongoDB 4.2, an index build holds an exclusive lock only briefly at
     its start and end, so reads and writes continue while it builds.
   - At the sizes measured here each build took well under a second locally.
3. Alternative: create the indexes in Atlas first (Data Explorer → collection →
   Indexes → Create Index) with exactly these key patterns. `ensureIndexes()`
   then finds them and does nothing.
4. Verify:
   - The collection's Indexes tab in Atlas lists them.
   - Atlas Query Insights or the Performance Advisor stops flagging these
     query shapes.
   - After a day, `$indexStats` shows them in use.
5. Roll back in this order: first remove the line from `INDEX_SPECS` and deploy,
   then drop the index (in Atlas, or with `dropIndex`).
   - Dropping it first, while the code still lists it, would only recreate it
     on the next cold start.
   - Dropping an index never changes query results, only speed.

## Risks

- **Writes.** Each index adds one entry per listing, review or store write.
  Listings change when sellers create or edit them, so the cost is negligible
  at this write rate.
- **Memory.** About 3.6 MB at 45,000 listings and 78,000 reviews.
- **Plan choice.** The planner chose the new indexes in every measured case.
  Re-check with `explain` after deploying: plans are cached per query shape and
  re-planned when an index is added.
- **Index overlap.**
  - `{store_id: 1, created_at: -1}` is still needed for store pages, sellers'
    listing pages and the directory.
  - `{is_active: 1, created_at: -1}` becomes redundant for the catalogue once
    I-1 exists. Keep it until `$indexStats` shows it unused for some weeks.

## Appendix: collection scans across the API test suite

The 286 API tests run on small data, so a collection scan here means that the
query shape has no usable index, not that it is slow today. The shapes are
grouped by who triggers them; the filter fields are listed without values.

| Who triggers it                   | Shapes (collection: filter → where)                                                                                                                                                                                                                                                                                                                                                                                    | Assessment                                                                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Every seller request              | `stores: {user_id}` → `storeOf` (155 runs in the suite)                                                                                                                                                                                                                                                                                                                                                                | I-4 (Tier 1)                                                                                                                                                       |
| Seller pages                      | `products: {user_id}` → seller reviews; `conversations: {store_id, first_message_at}` → seller analytics; `payment_submissions: {invoice_id}` → invoice history                                                                                                                                                                                                                                                        | I-5, I-8, I-9 (Tier 2)                                                                                                                                             |
| Every new server instance         | `orders: {status}` update → `migrateOrderStatuses`                                                                                                                                                                                                                                                                                                                                                                     | I-7 (Tier 2), or remove the migration                                                                                                                              |
| Admin pages and analytics         | `user` (search by name or e-mail, role, ban, newest first), `products` (admin search by name, moderation queue), `orders` (list, by status, by date), `stores` (list, by date or name), `complaints: {category}`, `admin_audit_log: {target_id}`, `platform_invoices`, `sellers`, `messages`, the module lists (`blood_requests`, `donor_profiles`, `preowned_listings`, `reports`, `marketplace_events`) newest first | Admin-only and infrequent. Name and e-mail searches are substring matches that no index can serve. Revisit with Atlas Query Insights once real admin usage exists. |
| Account deletion and data export  | `{$or: [user_id, owner_id]}` on `notifications`, `store_follows`, `preowned_listings`, `blood_requests`, `bashalagbe_listings`, `donor_profiles`; `reviews: {buyer_id}`                                                                                                                                                                                                                                                | Rare. Acceptable.                                                                                                                                                  |
| Maintenance and auth housekeeping | `verification: {expiresAt}` (Better Auth cleanup), `api_rate_limits`, `email_outbox`, `billing_runs`; the duplicate checks of the read-only auth index audit (`scripts/check-auth-indexes.ts`) on `user`, `session`, `account` and `rateLimit`, which scan by design                                                                                                                                                   | Small or expiring collections, or an operator script. Acceptable.                                                                                                  |
| Tests only                        | `orders: {items.variant_id, status}`, `notifications: {kind}`                                                                                                                                                                                                                                                                                                                                                          | Not app queries.                                                                                                                                                   |
