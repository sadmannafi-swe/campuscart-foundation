# CampusCart — launch checklist

Last checked: 12 December 2026. This is the short, current list: what is done, and
what only the owner can do. The detailed history stays in
`docs/PRODUCTION_READINESS.md`; SEO details are in `docs/SEO.md`.

Secrets are never written here. Settings are listed by name only.

---

## 1. Owner actions, most important first

| #   | What                                                                                                                                                                   | Why it matters                                                                                                                                                                                                                                  | Where                                                                            |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| 1   | Add **`CRON_SECRET`** (any random text, 16+ characters) to **Production**, then redeploy                                                                               | The two daily jobs (`/api/cron/billing`, `/api/cron/order-emails`) refuse to run without it. Without billing, monthly 5% fee invoices are never created and overdue stores are never hidden. Vercel sends the secret to the jobs automatically. | Vercel → campuscart-foundation → Settings → Environment Variables                |
| 2   | Add the Gmail sender: **`GMAIL_CLIENT_ID`**, **`GMAIL_CLIENT_SECRET`**, **`GMAIL_REFRESH_TOKEN`**, **`GMAIL_SENDER`** (optional `GMAIL_SENDER_NAME`) to **Production** | Not set today. Without them: no password-reset e-mails (a user who forgets their password is stuck unless they use Google sign-in), no verification e-mails, no new-order e-mails to sellers. Steps: `docs/SETUP.md`.                           | Same page                                                                        |
| 3   | Read the four policy pages and correct anything that isn't how you run CampusCart                                                                                      | `/privacy`, `/terms`, `/seller-rules`, `/help` were written from how the site actually works, but they are drafts, not legal advice. Check especially: the prohibited-items list, the 5% fee and due date, "laws of Bangladesh", data deletion. | Text is in `src/routes/privacy.tsx`, `terms.tsx`, `seller-rules.tsx`, `help.tsx` |
| 4   | Google Search Console: add the Domain property `campuscart.com.bd`, verify, submit `https://www.campuscart.com.bd/sitemap.xml`                                         | Lets Google find every listing and shows real search data. Verification adds one DNS TXT record (a DNS change, so it's yours to make).                                                                                                          | https://search.google.com/search-console — steps in `docs/SEO.md` §12            |
| 5   | Vercel plan                                                                                                                                                            | Vercel Hobby is for non-commercial use; CampusCart charges sellers a commission. Decide whether to move to Pro.                                                                                                                                 | https://vercel.com/docs/limits/fair-use-guidelines                               |
| 6   | First database backup and a restore drill                                                                                                                              | Atlas Free has no automatic backups.                                                                                                                                                                                                            | `docs/BACKUP_AND_RECOVERY.md`                                                    |
| 7   | GitHub: branch protection on `main`, secret scanning, Dependabot                                                                                                       | Stops accidental pushes and leaked keys.                                                                                                                                                                                                        | `docs/GITHUB_SETUP.md`                                                           |
| 8   | Optional: social profiles                                                                                                                                              | If CampusCart has a Facebook page or similar, send the links; they can be added to the site's structured data (`sameAs`) so Google ties them to the brand.                                                                                      | —                                                                                |

Already set in Production (checked by name, values not read): `MONGODB_URI`,
`MONGODB_DB`, `BETTER_AUTH_SECRET`, `SITE_URL` (www), `TRUSTED_ORIGINS`,
`CLOUDINARY_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. `ADMIN_EMAILS` is not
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
(section 5). The next speed step would be splitting the app's JavaScript so a page
loads only what it uses.

---

## 4. Known, not blocking launch

- `zod` 3 has a published memory-exhaustion advisory (GHSA-mrhx-c7xc-m3w5) for very
  large arrays. The API caps request bodies at 200 KB, which keeps any array small, so
  the practical risk is low. Moving to zod 4 is a planned follow-up, not a launch task.
- Product listings are drawn in the browser; titles, descriptions and Product data are
  already in the HTML for search engines.
- No guarantee of a first-page Google ranking can be made. What the site can do is in
  place; ranking depends on Google, links from other sites and time.
