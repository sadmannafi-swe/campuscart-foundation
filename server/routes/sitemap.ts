import type { Request, Response } from "express";
import { productSlug } from "../../shared/catalog";
import { DEFAULT_MARKETPLACE, SITE_ORIGIN } from "../../shared/site";
import { listingBase } from "../lib/catalog";
import { col } from "../lib/db";

/**
 * The pages search engines should index, besides each listing and store. Every other
 * page is private (account, cart, seller dashboard), a form, or marked noindex. Blood,
 * BashaLagbe and Pre-Owned pages are left out until the owner decides
 * (docs/PRODUCTION_READINESS.md).
 */
export const SITEMAP_PAGES = [
  "/diu",
  "/products",
  "/stores",
  "/categories",
  "/offers",
  "/new-arrivals",
  "/about",
  "/sell",
] as const;

/** A sitemap holds at most 50,000 addresses (sitemaps.org). */
export const SITEMAP_MAX_URLS = 50_000;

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
  const pages: SitemapEntry[] = SITEMAP_PAGES.slice(0, max).map((path) => ({ path }));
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
  return [
    ...pages,
    ...stores.map((s) => ({ path: `/stores/${s._id}`, lastmod: s.updated_at })),
    ...products.map((p) => ({
      path: `/products/${productSlug(p.name, p._id)}`,
      lastmod: p.updated_at,
    })),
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

/**
 * GET /sitemap.xml. scripts/build-vercel.mjs routes the address to the API, and
 * public/robots.txt names it. The same for every visitor: no session, no user data.
 */
export async function sitemap(_req: Request, res: Response) {
  const body = sitemapXml(await sitemapEntries());
  res.set("cache-control", SITEMAP_CACHE).type("application/xml").send(body);
}
