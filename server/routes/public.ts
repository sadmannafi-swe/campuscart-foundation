import { Router } from "express";
import type {
  CatalogPage,
  CatalogSuggestions,
  CategoryCount,
  PublicEvent,
  PublicProduct,
  PublicReview,
  PublicStore,
  PublicStoreSummary,
} from "../../shared/types";
import { PRODUCT_LOOKUP_MAX } from "../../shared/catalog";
import { DEFAULT_POPULAR_SEARCHES } from "../../shared/popularSearches";
import { publicContact } from "../../shared/siteContact";
import { loadMarketplaceContact } from "../lib/siteContact";
import {
  db,
  events as eventRows,
  reviews as reviewRows,
  stores as storeRows,
  type EventDoc,
  type StoreDoc,
} from "../lib/db";
import { marketplaceParam, notFound, PUBLIC_CDN_CACHE } from "../lib/http";
import { activePromotions } from "../lib/billing";
import { strParam } from "../lib/modules";
import { NOT_HIDDEN } from "../lib/productVisibility";
import {
  catalogPage,
  categoryCounts,
  featuredSlug,
  listParam,
  marketplaceProducts,
  parseCatalogQuery,
  productBySlug,
  productsByIds,
  suggestProductNames,
  UUID_RE,
} from "../lib/catalog";

export const publicRouter = Router();

export const publicStore = (s: StoreDoc): PublicStore => ({
  id: s._id,
  name: s.name,
  category: s.category,
  category_other: s.category_other ?? null,
  description: s.description,
  university_slug: s.university_slug,
  logo_path: s.logo_path,
  featured_university_slug: s.featured_university_slug,
  approved_at: s.approved_at?.toISOString() ?? null,
  created_at: s.created_at.toISOString(),
  // Only contact details the seller chose to publish; the registration contact number
  // stays with the seller and admins.
  contact_links: publicLinks(s.contact_links),
  whatsapp: s.whatsapp ?? null,
  delivery_time: s.delivery_time ?? null,
});

function publicLinks(l: StoreDoc["contact_links"]): PublicStore["contact_links"] {
  if (!l) return null;
  return {
    phone: l.phone ?? null,
    facebook: l.facebook ?? null,
    instagram: l.instagram ?? null,
    website: l.website ?? null,
    youtube: l.youtube ?? null,
    others: (l.others ?? []).map((o) => ({ label: o.label, url: o.url })),
  };
}

/**
 * Legacy: the first 500 listings in one response. The app now pages through
 * GET /catalog; this stays for app versions still open in browsers from before.
 */
publicRouter.get("/products", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const out = await marketplaceProducts(university);
  res.set("cache-control", PUBLIC_CDN_CACHE).json(out);
});

/** One page of the catalogue: filtered, sorted and counted on the server. */
publicRouter.get("/catalog", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const out: CatalogPage = await catalogPage(university, parseCatalogQuery(req.query));
  res.set("cache-control", PUBLIC_CDN_CACHE).json(out);
});

/** Live listings per category. */
publicRouter.get("/catalog/categories", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const out: CategoryCount[] = await categoryCounts(university);
  res.set("cache-control", PUBLIC_CDN_CACHE).json(out);
});

/** Listing names for the search bar's suggestions. */
publicRouter.get("/catalog/suggest", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const q = (strParam(req.query["q"]) ?? "").toLowerCase().slice(0, 80);
  const out: CatalogSuggestions = { products: await suggestProductNames(university, q), q };
  res.set("cache-control", PUBLIC_CDN_CACHE).json(out);
});

/** The listing behind a product link (/products/<name>-<first 8 of the id>). */
publicRouter.get("/products/by-slug/:slug", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const product: PublicProduct | null = await productBySlug(university, String(req.params["slug"]));
  if (!product) throw notFound("Product unavailable");
  res.set("cache-control", PUBLIC_CDN_CACHE).json(product);
});

/** Current details of a cart's listings (`ids=a,b`); unavailable ones are left out. */
publicRouter.get("/products/lookup", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const ids = listParam(req.query["ids"], UUID_RE, PRODUCT_LOOKUP_MAX);
  const out: PublicProduct[] = await productsByIds(university, ids);
  res.set("cache-control", PUBLIC_CDN_CACHE).json(out);
});

/**
 * Approved stores with their live-listing counts and ratings (from the reviews of their
 * visible listings). The directory asks for all of a marketplace's stores; a store card
 * asks for one, so a product page never needs the whole directory.
 */
export async function storeSummaries(
  stores: StoreDoc[],
  university: string,
): Promise<PublicStoreSummary[]> {
  if (stores.length === 0) return [];
  const ids = stores.map((s) => s._id);
  const live = await db().product.findMany({
    where: { store_id: { in: ids }, is_active: true, AND: [NOT_HIDDEN] },
    select: { id: true, store_id: true },
  });
  const productStore = new Map<string, string>();
  const listings = new Map<string, number>();
  for (const p of live) {
    productStore.set(p.id, p.store_id);
    listings.set(p.store_id, (listings.get(p.store_id) ?? 0) + 1);
  }
  const ratings = productStore.size
    ? await db().review.groupBy({
        by: ["product_id"],
        where: { product_id: { in: [...productStore.keys()] } },
        _sum: { rating: true },
        _count: { _all: true },
      })
    : [];
  const byStore = new Map<string, { sum: number; count: number }>();
  for (const r of ratings) {
    const sid = productStore.get(r.product_id);
    if (!sid) continue;
    const agg = byStore.get(sid) ?? { sum: 0, count: 0 };
    agg.sum += r._sum.rating ?? 0;
    agg.count += r._count._all;
    byStore.set(sid, agg);
  }
  const promo = await activePromotions(university);
  return stores.map((s) => {
    const r = byStore.get(s._id);
    return {
      ...publicStore(s),
      featured_university_slug: featuredSlug(
        s.featured_university_slug,
        promo.storeIds.has(s._id),
        university,
      ),
      product_count: listings.get(s._id) ?? 0,
      rating: r && r.count ? Math.round((r.sum / r.count) * 10) / 10 : 0,
      review_count: r?.count ?? 0,
    };
  });
}

/** Approved stores of one marketplace, with active-listing counts and ratings. */
publicRouter.get("/stores", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const stores = storeRows.docs(
    await db().store.findMany({
      where: { status: "approved", university_slug: university },
      orderBy: { approved_at: { sort: "desc", nulls: "last" } },
      take: 500,
    }),
  );
  const out: PublicStoreSummary[] = await storeSummaries(stores, university);
  return res.set("cache-control", PUBLIC_CDN_CACHE).json(out);
});

publicRouter.get("/stores/featured", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const promo = await activePromotions(university);
  const stores = storeRows.docs(
    await db().store.findMany({
      where: {
        status: "approved",
        university_slug: university,
        OR: [{ featured_university_slug: university }, { id: { in: [...promo.storeIds] } }],
      },
      orderBy: { updated_at: "desc" },
      take: 24,
    }),
  );
  // Paid promotions first (they paid for the spot), then the admin's picks.
  stores.sort((a, b) => Number(promo.storeIds.has(b._id)) - Number(promo.storeIds.has(a._id)));
  res.set("cache-control", PUBLIC_CDN_CACHE).json(
    stores.map((s) => ({
      ...publicStore(s),
      featured_university_slug: featuredSlug(
        s.featured_university_slug,
        promo.storeIds.has(s._id),
        university,
      ),
    })),
  );
});

publicRouter.get("/stores/:id", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const store = storeRows.maybe(
    await db().store.findFirst({
      where: {
        id: String(req.params["id"] ?? ""),
        status: "approved",
        university_slug: university,
      },
    }),
  );
  if (!store) throw notFound("Store unavailable");
  const [out]: PublicStoreSummary[] = await storeSummaries([store], university);
  res.set("cache-control", PUBLIC_CDN_CACHE).json(out);
});

/** Public reviews: author name, rating, comment, date only — never buyer ids. */
publicRouter.get("/products/:id/reviews", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const product = await db().product.findFirst({
    where: {
      id: String(req.params["id"] ?? ""),
      is_active: true,
      university_slug: university,
      AND: [NOT_HIDDEN],
      store: { status: "approved" },
    },
    select: { id: true },
  });
  res.set("cache-control", PUBLIC_CDN_CACHE);
  if (!product) return res.json([]);
  const reviews = reviewRows.docs(
    await db().review.findMany({
      where: { product_id: product.id },
      orderBy: { created_at: "desc" },
      take: 200,
    }),
  );
  const out: PublicReview[] = reviews.map((r) => ({
    id: r._id,
    author: r.author_name || "CampusCart buyer",
    rating: r.rating,
    comment: r.comment,
    created_at: r.created_at.toISOString(),
  }));
  return res.json(out);
});

// ---- Homepage event -----------------------------------------------------------------

/** The event with only its products that are still live, in the admin's order. */
async function publicEvent(e: EventDoc): Promise<PublicEvent> {
  const found = e.product_ids.length
    ? await marketplaceProducts(e.university_slug, { id: { in: e.product_ids } })
    : [];
  const byId = new Map(found.map((p) => [p.id, p]));
  return {
    id: e._id,
    university_slug: e.university_slug,
    title: e.title,
    description: e.description,
    banner_url: e.banner_url,
    products: e.product_ids.map((id) => byId.get(id)).filter((p): p is PublicProduct => !!p),
  };
}

/** The marketplace's active event (or null): the homepage banner and its product row. */
publicRouter.get("/events/active", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const e = eventRows.maybe(
    await db().marketplaceEvent.findFirst({
      where: { university_slug: university, is_active: true },
      orderBy: { updated_at: "desc" },
    }),
  );
  res.set("cache-control", PUBLIC_CDN_CACHE).json(e ? await publicEvent(e) : null);
});

/** An event page. Only an active event is public. */
publicRouter.get("/events/:id", async (req, res) => {
  const university = marketplaceParam(req.query["university"]);
  const e = eventRows.maybe(
    await db().marketplaceEvent.findFirst({
      where: { id: String(req.params["id"] ?? ""), university_slug: university, is_active: true },
    }),
  );
  if (!e) throw notFound("This event has ended");
  res.set("cache-control", PUBLIC_CDN_CACHE).json(await publicEvent(e));
});

/**
 * The marketplace's contact details and active social accounts (footer, Help page),
 * as Admins and Moderators last saved them. Not kept by the CDN, so a change shows on
 * the next page view; browsers revalidate (ETag), which costs one small read.
 */
publicRouter.get("/contact", async (_req, res) => {
  res
    .set("cache-control", "public, max-age=0, must-revalidate")
    .json(publicContact(await loadMarketplaceContact()));
});

/** "Popular right now" terms (admin-edited; defaults until an admin saves a list). */
publicRouter.get("/popular-searches", async (_req, res) => {
  const doc = await db().siteConfig.findUnique({ where: { id: "popular_searches" } });
  res
    .set("cache-control", PUBLIC_CDN_CACHE)
    .json({ terms: doc?.terms ?? DEFAULT_POPULAR_SEARCHES });
});
