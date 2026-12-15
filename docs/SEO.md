# CampusCart SEO: audit, implementation and launch checklist

Domain: `https://www.campuscart.com.bd` (canonical host). Stack unchanged: Vite +
React SPA, Express API on Vercel, MongoDB Atlas, Better Auth, Cloudinary.

Status key: **Completed**, **Partial**, **Blocked (external access)**,
**Requires approval**.

Nothing here guarantees rankings or indexing. The code makes every public page
crawlable, correctly described and correctly answered (status codes, canonicals,
structured data). What Google indexes and how it ranks the pages depends on
Google, on content and on links over time.

---

## 1. Audit findings (before this work)

| ID   | Finding                                                                                                                                        |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| A-01 | Client-rendered SPA: the raw HTML of every page had the home title, description and canonical. Product/store titles existed only after JS ran. |
| A-02 | Soft 404s: any unknown path, removed product or hidden store returned HTTP 200 with the app shell (E-05).                                      |
| A-03 | `/` redirected to `/diu` only in the browser (E-07). `/index.html`, `/diu.html` and trailing-slash URLs were duplicate 200s.                   |
| A-04 | `campuscart-foundation.vercel.app` served the same pages, indexable: a full duplicate host.                                                    |
| A-05 | Category views (`/products?category=…`) had no own title, description or canonical.                                                            |
| A-06 | Pre-Owned and BashaLagbe detail pages had generic titles, no structured data, and were missing from the sitemap.                               |
| A-07 | No university pages: nothing explained DIU or the planned universities.                                                                        |
| A-08 | Sitemap was one file with no split for growth; no categories.                                                                                  |
| A-09 | Already good (Phase 3): self-hosted fonts, AVIF hero, prerendered home first paint, strict CSP, robots.txt with a Sitemap line.                |

## 2. Issues fixed and their status

| Issue                                          | Status            | Evidence                                                                                   |
| ---------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------ |
| A-01 page heads in raw HTML                    | Completed         | `server/routes/seoPages.ts`, `vite.config.ts` plugin `seoPages`; `server/seoPages.test.ts` |
| A-02 real 404s                                 | Completed         | `scripts/routes.mjs` final route `status: 404`; `server/vercelRoutes.test.ts`              |
| A-03 `/`, `/index.html`, `/diu.html`, `…/` 308 | Completed         | `scripts/routes.mjs`; `src/lib/homeFirstPaint.test.ts`                                     |
| A-04 duplicate host                            | Completed         | `X-Robots-Tag: noindex` when host ≠ `www.campuscart.com.bd`; vercelRoutes test             |
| A-05 category metadata                         | Completed         | `categorySeo()` in `shared/seo.ts`; `dist/seo/category-*.html`                             |
| A-06 Pre-Owned/BashaLagbe                      | Completed         | `preownedSeo`, `bashaSeo`; server injection; sitemap test fixtures                         |
| A-07 university pages                          | Completed         | `src/routes/universities.*.tsx`                                                            |
| A-08 sitemap split                             | Completed         | `sitemapIndexXml`, `/sitemap-:n.xml`; `server/sitemap.test.ts`                             |
| GA4                                            | Completed         | `src/lib/analytics.ts` (G-21JXSM1S0Y, www only); verified on production                    |
| Production deploy                              | Requires approval | Branch Preview only                                                                        |

## 3. Files changed

New: `shared/seo.ts`, `shared/seo.test.ts`, `server/routes/seoPages.ts`,
`server/lib/spaShell.ts`, `server/seoPages.test.ts`, `src/lib/moduleSeo.ts`,
`src/routes/universities.index.tsx`, `src/routes/universities.$universitySlug.tsx`,
`docs/SEO.md`.

Changed: `scripts/routes.mjs` (+ `.d.mts`), `scripts/build-vercel.mjs`,
`scripts/csp.mjs`, `vite.config.ts`, `server/app.ts`, `server/routes/sitemap.ts`,
`server/routes/public.ts` (export only), `src/lib/seo.ts`, `src/lib/listingSeo.ts`,
`src/lib/headDefaults.ts`, `src/lib/modules.ts`, `src/main.tsx`, the `head` of the
public routes (products, stores, categories, offers, new-arrivals, about, sell,
preowned, basha, blood), `PageBreadcrumb.tsx` (type only), tests.

Not touched: auth, checkout, dashboards, admin, database indexes, DNS, env vars.

## 4. Features

- **One metadata source** (`shared/seo.ts`) used by the browser, the API and the
  build, so the HTML Google fetches and the page after hydration say the same thing.
- **University pages**: `/universities` and `/universities/diu` (live, indexable,
  real newest listings and category links). `/universities/{nsu,brac,du,ewu}` say
  plainly "Coming soon", link to DIU, and are `noindex`. Unknown slugs → 404.
- **Category pages**: `/products?category=<slug>` get their own title, description,
  canonical, a short factual intro under the H1, and are in the sitemap only when
  they hold at least one live product.
- **Search results** (`/products?q=`) are `noindex`.

## 5. Technical improvements

- Edge routing (`scripts/routes.mjs`): `/`, `/index.html`, `/diu.html`, `/diu/`
  → 308 `/diu`; any `/path/` → 308 `/path`; unknown paths → app 404 page with
  HTTP 404; private pages (account, cart, checkout, orders, chat, seller dashboard,
  create forms, admin console) send `X-Robots-Tag: noindex`.
- Detail pages answered by the API: product, store, Pre-Owned, BashaLagbe. Found →
  200 with the item's head; renamed product → 308 to the current slug; hidden,
  removed or unapproved → 404 `noindex`. Database errors fall back to the plain app
  shell (never a false 404). No session is read; responses are CDN-cacheable
  (`s-maxage=300`, 404s `s-maxage=60`).
- JSON-LD is escaped for `<`, `>`, `&`, U+2028/2029; CSP hashing skips it.
- After the first render the browser removes the prerendered default tags so
  there is never a second title/canonical.

## 6. Product SEO

- Title: `{name} Price in Bangladesh | DIU CampusCart`. Description: name, real
  BDT price, condition, store, short description.
- `Product` JSON-LD with `Offer` (or `AggregateOffer` for variants), `priceCurrency:
BDT`, real price, `InStock`/`OutOfStock`, `itemCondition`, seller = store name,
  up to 6 images. `aggregateRating` only when the product has real reviews
  (`reviewCount > 0`); never invented.
- BreadcrumbList: Home → Products → Category → Product.
- No buyer, seller e-mail, phone or student ID appears in any head
  (asserted in `server/seoPages.test.ts`).

## 7. University SEO

Keyword strategy (honest, one page per real intent, no doorway pages):

| Group                | Example queries                                                   | Target page                             |
| -------------------- | ----------------------------------------------------------------- | --------------------------------------- |
| DIU (live)           | DIU marketplace, Daffodil student marketplace, DIU buy sell       | `/diu`, `/universities/diu`             |
| Planned universities | NSU / BRAC / DU / EWU marketplace                                 | Coming-soon pages, `noindex` until live |
| Price intent         | `<product> price in Bangladesh`, `<product> price in BD`          | Product pages                           |
| Category             | used textbooks Bangladesh, second hand electronics DIU            | Category views                          |
| Services             | rooms near DIU, roommate Ashulia, blood donor DIU, used items DIU | `/basha`, `/blood`, `/preowned`         |

When a university launches: add it to `LIVE_UNIVERSITIES` in `shared/seo.ts`;
its page becomes indexable and joins the sitemap automatically.

## 8. Sitemap and robots

- `/sitemap.xml`: fixed pages → categories with products → approved stores → live
  products → available Pre-Owned → available BashaLagbe listings, with `lastmod`.
  Over 50,000 URLs it becomes a sitemap index of `/sitemap-1.xml`…`-20.xml`.
- Not listed: noindex pages, sold/hidden/rented listings, coming-soon universities,
  blood requests and donors (private).
- `robots.txt` allows everything (pages need `/api`) and names the sitemap;
  private pages are kept out with `noindex`, which Google can only see if crawling
  is allowed.

## 9. Structured data

| Page                   | Types                                                                        |
| ---------------------- | ---------------------------------------------------------------------------- |
| `/diu`                 | WebSite (+ SearchAction to `/products?q=`), Organization                     |
| Product                | Product + Offer/AggregateOffer, BreadcrumbList, aggregateRating only if real |
| Store                  | BreadcrumbList (store name; no owner details)                                |
| BashaLagbe             | BreadcrumbList (area only; no address or contact)                            |
| Pre-Owned              | Product, UsedCondition, no seller identity                                   |
| Category/listing pages | BreadcrumbList                                                               |

No LocalBusiness / Google Business Profile markup: CampusCart has no public
storefront address, and inventing one would be misleading.

Validation: `server/seoPages.test.ts` parses the JSON-LD the API serves and checks it holds no private data. Run Google's Rich Results Test
(https://search.google.com/test/rich-results) on a live product URL after deploy;
it could not be run from this environment.

## 10. Performance

Phase 3 work remains (self-hosted fonts, AVIF hero, prerendered first paint, maps
on tap). This change adds no client JS for crawlers; the main chunk grew by
~2.4 kB (463.7 → 466.1 kB, gzip 145.6 kB). Detail-page heads come from the API
with CDN caching. Measure LCP/INP/CLS in PageSpeed Insights and Search Console's
Core Web Vitals report after deploy.

## 11. Tests

- `npm run typecheck`: pass. `npx eslint . --quiet`: 0 errors. `npm run build`: pass.
- `npm test` with `TEST_MONGODB_URI`: **49 files, 418/418 passed**, including:
  `shared/seo.test.ts` (title ≤ 70, description 70–160, unique, no superlative
  claims, coming-soon noindex), `server/seoPages.test.ts`, `server/sitemap.test.ts`,
  `server/vercelRoutes.test.ts`, `src/lib/seo.test.ts`.
- Branch Preview (commit `5e8d268`, load-test database) checked with an authenticated fetch:
  `/` → `/diu` (diu.html head + WebSite JSON-LD); `/nope-not-a-page` → **404**;
  `/universities/nsu` → 200 with `robots noindex`; `/products/this-product-does-not-exist`
  → **404** `noindex`; a real product → 200, own title, canonical, `Offer` in BDT,
  `InStock`, BreadcrumbList; `/sitemap.xml` → 200 XML with categories, stores and 360
  products. Every Preview response carries `x-robots-tag: noindex` (non-canonical host), as intended.

## 12. External authorisation needed (Blocked)

| Item                  | What the owner must do                                                                                                                                                                                                                                                                                                                          |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Search Console | Add a **Domain property** `campuscart.com.bd`, verify with the DNS TXT record Google gives (add it in Vercel DNS), then submit `https://www.campuscart.com.bd/sitemap.xml`.                                                                                                                                                                     |
| Bing Webmaster Tools  | Import the site from Search Console.                                                                                                                                                                                                                                                                                                            |
| GA4                   | Done: `G-21JXSM1S0Y` loads on www only, after page load; Google signals and ad personalisation off; reset tokens are removed from the address at startup (`src/lib/resetToken.ts`). Search words (`?q=`) are recorded; use GA → Data streams → Redact data to hide them. Add a line about analytics to the privacy notice when it is published. |
| Merchant Center       | Optional. Needs a business account, shipping and return policies; products already carry Offer data. Not set up.                                                                                                                                                                                                                                |
| Google OAuth          | Add `https://www.campuscart.com.bd` origin and `/api/auth/callback/google` redirect so `SITE_URL` can move to www.                                                                                                                                                                                                                              |

No tokens or verification codes were created or invented.

## 13. Deployment checklist

1. Owner approves the production deploy.
2. Fast-forward `main` to the branch; deploy to Production.
3. Check: `curl -I https://www.campuscart.com.bd/` → 308 `/diu`;
   `/does-not-exist` → 404; a live product → 200 with its own `<title>`;
   `https://campuscart-foundation.vercel.app/diu` → `x-robots-tag: noindex`;
   `/sitemap.xml` → XML.
4. Submit the sitemap in Search Console; request indexing for `/diu` and
   `/universities/diu`.

## 13a. December 2026 update

- **SearchAction** on the home page's WebSite (`/products?q={search_term_string}`),
  the site's real search. Google no longer shows a sitelinks search box, so this
  is descriptive markup only; it does no harm and other engines read it.
- **Bangla listing names get readable links.** `slugify` spells Bangla in Latin
  letters (`romanizeBangla`) instead of falling back to `listing-xxxxxxxx`. Old
  `listing-…` links keep working: the id prefix finds the listing and the server
  answers 308 to the new address. The spelling is approximate (inherent vowels are
  dropped, e.g. `hatghri`).
- **Listing pages carry their data.** The server-rendered product HTML now includes
  the listing as JSON (`<script type="application/json" id="cc-page-data">`),
  exactly what `GET /api/products/by-slug` returns to anyone, so the page draws
  without a second request. `<` and line separators are escaped; the app removes
  the element after reading it and refreshes the listing in the background.
- **Home copy:** one factual paragraph on how buying works (student-run stores
  checked before opening, prices in taka, seller-set delivery). No keyword lists.
- Product titles were already `"<name> Price in Bangladesh | DIU CampusCart"`.
- Search Console / Bing: still owner actions (section 12). Nothing was submitted and
  no verification code was created.

## 14. Limitations

- Body content is still client-rendered. Google renders JavaScript, and the
  title, description, canonical, status code and JSON-LD are in the raw HTML.
- `/` is a 308 to `/diu`, so the site's home in search results is `/diu`.
- Empty categories are indexable but not in the sitemap.
- Blood donation pages describe the service only; no donor data is public.

## 15. Next steps

- Owner tasks in section 12.
- Earn links honestly: DIU clubs and departments linking to the marketplace,
  student-newspaper coverage, a page on the official DIU student portal if
  allowed. No bought links, link farms, or fake reviews/profiles.
- Add one university at a time when it genuinely opens.
- Watch Search Console's Pages and Core Web Vitals reports monthly.
