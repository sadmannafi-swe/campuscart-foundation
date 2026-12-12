import type { Request, Response } from "express";
import { productSlug } from "../../shared/catalog";
import { categorySeo, LIVE_UNIVERSITIES, STATIC_SEO } from "../../shared/seo";
import { DEFAULT_MARKETPLACE, SITE_ORIGIN } from "../../shared/site";
import { categoryCounts, listingBase } from "../lib/catalog";
import { col } from "../lib/db";

/**
 * The fixed pages search engines should index (shared/seo.ts), besides categories,
 * listings and stores. Every other page is private (account, cart, seller dashboard),
 * a form, or marked noindex. Universities whose marketplace isn't open are left out.
 */
export const SITEMAP_PAGES: readonly string[] = [
  "/diu",
  ...Object.entries(STATIC_SEO)
    .filter(([, seo]) => !seo.noindex)
    .map(([path]) => path),
  ...LIVE_UNIVERSITIES.map((slug) => `/universities/${slug}`),
];

/** A sitemap holds at most 50,000 addresses (sitemaps.org). */
export const SITEMAP_MAX_URLS = 50_000;
/** Past one file, /sitemap.xml becomes an index of up to this many (sitemap-1.xml, ...). */
export const SITEMAP_MAX_FILES = 20;

/**
 * The CDN keeps a copy for an hour, then serves it for up to a day while it fetches a
 * fresh one. A new listing is in the sitemap within the hour, and crawlers never wait on
 * the database.
 */
export const SITEMAP_CACHE = "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400";

export interface SitemapEntry {
  path: string;
  lastmod?: Date;
}

/**
 * Pages of the marketplace a first visit opens (search engines see that one), by the
 * rules of the store and listing pages themselves: approved stores, and their active
 * listings that no admin hid. At most `max` entries.
 */
export async function sitemapEntries(
  university: string = DEFAULT_MARKETPLACE,
  max: number = SITEMAP_MAX_URLS,
): Promise<SitemapEntry[]> {
  const fixed: SitemapEntry[] = SITEMAP_PAGES.slice(0, max).map((path) => ({ path }));
  // Categories with at least one live listing: an empty category page has nothing to show.
  const categories: SitemapEntry[] =
    max > fixed.length
      ? (await categoryCounts(university))
          .filter((c) => c.count > 0 && categorySeo(c.category))
          .map((c) => ({ path: categorySeo(c.category)!.path! }))
          .slice(0, max - fixed.length)
      : [];
  const pages = [...fixed, ...categories];
  // A limit of 0 means no limit to MongoDB, so a full sitemap skips the query.
  const storeRoom = max - pages.length;
  const stores =
    storeRoom > 0
      ? await col
          .stores()
          .find(
            { status: "approved", university_slug: university },
            { projection: { _id: 1, updated_at: 1 } },
          )
          .sort({ approved_at: -1 })
          .limit(storeRoom)
          .toArray()
      : [];
  const productRoom = storeRoom - stores.length;
  const products =
    productRoom > 0
      ? await col
          .products()
          .find(
            listingBase(
              university,
              stores.map((s) => s._id),
            ),
            { projection: { _id: 1, name: 1, updated_at: 1 } },
          )
          .sort({ created_at: -1 })
          .limit(productRoom)
          .toArray()
      : [];
  // Used items and rooms that are still available, and that no admin hid.
  const preownedRoom = productRoom - products.length;
  const preowned =
    preownedRoom > 0
      ? await col
          .preowned()
          .find(
            { university_slug: university, moderation: "visible", status: "available" },
            { projection: { _id: 1, updated_at: 1 } },
          )
          .sort({ created_at: -1 })
          .limit(preownedRoom)
          .toArray()
      : [];
  const bashaRoom = preownedRoom - preowned.length;
  const basha =
    bashaRoom > 0
      ? await col
          .basha()
          .find(
            { university_slug: university, moderation: "visible", status: "available" },
            { projection: { _id: 1, updated_at: 1 } },
          )
          .sort({ created_at: -1 })
          .limit(bashaRoom)
          .toArray()
      : [];
  return [
    ...pages,
    ...stores.map((s) => ({ path: `/stores/${s._id}`, lastmod: s.updated_at })),
    ...products.map((p) => ({
      path: `/products/${productSlug(p.name, p._id)}`,
      lastmod: p.updated_at,
    })),
    ...preowned.map((l) => ({ path: `/preowned/${l._id}`, lastmod: l.updated_at })),
    ...basha.map((l) => ({ path: `/basha/${l._id}`, lastmod: l.updated_at })),
  ];
}

const xmlText = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

/** The sitemap document (sitemaps.org protocol 0.9), naming pages at `origin`. */
export function sitemapXml(entries: SitemapEntry[], origin: string = SITE_ORIGIN): string {
  const urls = entries.map(({ path, lastmod }) => {
    const date =
      lastmod instanceof Date && !Number.isNaN(lastmod.getTime())
        ? `<lastmod>${lastmod.toISOString()}</lastmod>`
        : "";
    return `<url><loc>${xmlText(origin + path)}</loc>${date}</url>`;
  });
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    `${urls.join("\n")}\n</urlset>\n`
  );
}

/** The sitemap index: one entry per file (sitemaps.org protocol 0.9). */
export function sitemapIndexXml(files: number, origin: string = SITE_ORIGIN): string {
  const items = Array.from(
    { length: files },
    (_, i) => `<sitemap><loc>${xmlText(`${origin}/sitemap-${i + 1}.xml`)}</loc></sitemap>`,
  );
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    `${items.join("\n")}\n</sitemapindex>\n`
  );
}

const sendXml = (res: Response, body: string) =>
  res.set("cache-control", SITEMAP_CACHE).type("application/xml").send(body);

/**
 * GET /sitemap.xml. scripts/routes.mjs routes the address to the API, and
 * public/robots.txt names it. The same for every visitor: no session, no user data.
 * Up to 50,000 addresses it is the sitemap itself; past that, an index of
 * /sitemap-1.xml, /sitemap-2.xml, ... of 50,000 each.
 */
export async function sitemap(_req: Request, res: Response) {
  const entries = await sitemapEntries(DEFAULT_MARKETPLACE, SITEMAP_MAX_URLS * SITEMAP_MAX_FILES);
  if (entries.length <= SITEMAP_MAX_URLS) return sendXml(res, sitemapXml(entries));
  sendXml(res, sitemapIndexXml(Math.ceil(entries.length / SITEMAP_MAX_URLS)));
}

/** GET /sitemap-<n>.xml: the nth file of a sitemap too large for one. */
export async function sitemapPart(req: Request, res: Response) {
  const n = Number(req.params["n"]);
  const entries = await sitemapEntries(DEFAULT_MARKETPLACE, SITEMAP_MAX_URLS * SITEMAP_MAX_FILES);
  const part = entries.slice((n - 1) * SITEMAP_MAX_URLS, n * SITEMAP_MAX_URLS);
  if (!Number.isInteger(n) || n < 1 || entries.length <= SITEMAP_MAX_URLS || !part.length)
    return res
      .status(404)
      .set("cache-control", "public, max-age=0, s-maxage=60")
      .type("text")
      .send("Not found");
  sendXml(res, sitemapXml(part));
}
