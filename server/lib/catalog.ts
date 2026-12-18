/**
 * The public marketplace catalogue: approved stores' active, visible listings in one
 * university marketplace. Pages are filtered, sorted and counted here, on the server,
 * so a buyer's device never needs the whole catalogue.
 *
 * The parsing and filter building are pure (unit-tested); the rest reads PostgreSQL.
 */
import type { CatalogPage, CategoryCount, PublicProduct } from "../../shared/types";
import {
  CATALOG_MAX_LIMIT,
  CATALOG_MAX_PAGE,
  CATALOG_PAGE_SIZE,
  CATALOG_SORTS,
  NEW_LISTING_DAYS,
  productCategoryName,
  PRODUCT_LOOKUP_MAX,
  parseProductSlug,
  slugify,
  type CatalogSort,
} from "../../shared/catalog";
import { activePromotions } from "./billing";
import {
  db,
  Prisma,
  PRODUCT_INCLUDE,
  products as productRows,
  toApi,
  type ProductDoc,
  type StoreDoc,
} from "./db";
import { numParam, strParam } from "./modules";
import { NOT_HIDDEN, withoutModeration } from "./productVisibility";
import {
  DESCRIPTION_CHARS,
  forgetSearchIndex,
  SEARCH_INDEX_MAX,
  searchListings,
  type SearchHit,
} from "./search";
import { parseSearch, textScore, TEXT_MATCH_MIN } from "../../shared/search";
import { hierarchyWords } from "../../shared/categoryTree";

// ---- Query parsing (pure) -----------------------------------------------------------

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CATEGORY_RE = /^[a-z0-9-]{1,40}$/;

/** A list parameter given as `a,b` or repeated (`x=a&x=b`): valid, unique values only. */
export function listParam(value: unknown, valid: RegExp, max: number): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  const out = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const v = item.trim().toLowerCase();
    if (valid.test(v)) out.add(v);
    if (out.size >= max) break;
  }
  return [...out];
}

const flagParam = (value: unknown) => value === "1" || value === "true";

function intParam(value: unknown, min: number, max: number, fallback: number): number {
  const n = numParam(value);
  return n === undefined ? fallback : Math.min(max, Math.max(min, Math.trunc(n)));
}

function priceParam(value: unknown): number | undefined {
  const n = numParam(value);
  return n === undefined || n < 0 ? undefined : Math.min(n, 10_000_000);
}

export interface CatalogQuery {
  /** Matches name, description, category (slug or name) and store name. */
  q?: string | undefined;
  /** Category slugs (any of). */
  cats: string[];
  /** Subcategory and item type within the one category in `cats` (Home & Living). */
  sub?: string | undefined;
  item?: string | undefined;
  /** Store ids (any of). */
  stores: string[];
  min?: number | undefined;
  max?: number | undefined;
  /** Minimum rating (as shown, rounded to one decimal). */
  rating?: number | undefined;
  instock: boolean;
  /** Only listings with a "was" price above the price. */
  offers: boolean;
  /** Only listings published in the last NEW_LISTING_DAYS days. */
  fresh: boolean;
  /** Only listings featured in this marketplace (an admin's pick or a running promotion). */
  featured: boolean;
  sort: CatalogSort;
  page: number;
  limit: number;
}

/** Reads GET /api/catalog's query string. Invalid values are ignored, never trusted. */
export function parseCatalogQuery(query: Record<string, unknown>): CatalogQuery {
  const sort = query["sort"];
  const rating = numParam(query["rating"]);
  return {
    q: strParam(query["q"]),
    cats: listParam(query["cats"], CATEGORY_RE, 10),
    sub: listParam(query["sub"], CATEGORY_RE, 1)[0],
    item: listParam(query["item"], CATEGORY_RE, 1)[0],
    stores: listParam(query["stores"], UUID_RE, 20),
    min: priceParam(query["min"]),
    max: priceParam(query["max"]),
    rating: rating !== undefined && rating > 0 ? Math.min(rating, 5) : undefined,
    instock: flagParam(query["instock"]),
    offers: flagParam(query["offers"]),
    fresh: flagParam(query["new"]),
    featured: flagParam(query["featured"]),
    sort: CATALOG_SORTS.includes(sort as CatalogSort) ? (sort as CatalogSort) : "relevance",
    page: intParam(query["page"], 1, CATALOG_MAX_PAGE, 1),
    limit: intParam(query["limit"], 1, CATALOG_MAX_LIMIT, CATALOG_PAGE_SIZE),
  };
}

// ---- Filters (pure) -----------------------------------------------------------------

/** Every buyer-facing listing read: active, not hidden by an admin, from approved stores. */
export const listingBase = (university: string, storeIds: string[]): Prisma.ProductWhereInput => ({
  AND: [NOT_HIDDEN],
  is_active: true,
  university_slug: university,
  store_id: { in: storeIds },
});

export interface FilterContext {
  /** Approved stores of the marketplace. */
  storeIds: string[];
  /** Listings matching the search `q` (server/lib/search.ts); absent without a search. */
  matchIds?: string[] | undefined;
  /** Running paid promotions as [store id, product id]. */
  promoted: Array<[string, string]>;
  now: Date;
}

/** The database filter for a catalogue query (same rules as the old in-browser filter). */
export function catalogFilter(
  university: string,
  q: CatalogQuery,
  ctx: FilterContext,
): Prisma.ProductWhereInput {
  const storeIds = q.stores.length
    ? q.stores.filter((s) => ctx.storeIds.includes(s))
    : ctx.storeIds;
  const and: Prisma.ProductWhereInput[] = [listingBase(university, storeIds)];
  if (q.cats.length) and.push({ category: { in: q.cats } });
  // A subcategory belongs to one category: it narrows only a one-category query.
  if (q.cats.length === 1 && q.sub) {
    and.push({ subcategory: q.sub });
    if (q.item) and.push({ item_type: q.item });
  }
  if (q.min !== undefined || q.max !== undefined) {
    and.push({
      price: {
        ...(q.min !== undefined ? { gte: q.min } : {}),
        ...(q.max !== undefined ? { lte: q.max } : {}),
      },
    });
  }
  if (q.instock) and.push({ in_stock: true });
  if (q.fresh) {
    and.push({
      created_at: { gt: new Date(ctx.now.getTime() - NEW_LISTING_DAYS * 86_400_000) },
    });
  }
  // A NULL "was" price never compares greater than a number.
  if (q.offers) and.push({ original_price: { gt: db().product.fields.price } });
  if (q.featured) {
    and.push({
      OR: [
        { featured_university_slug: university },
        ...ctx.promoted.map(([store_id, id]) => ({ store_id, id })),
      ],
    });
  }
  // The search ranks listings by name, category, store and description, typos included;
  // the live rules above still decide which of them can be shown.
  if (ctx.matchIds) and.push({ id: { in: ctx.matchIds } });
  return { AND: and };
}

/** Sort order with tie-breakers, so pages never repeat or skip a listing. */
export function catalogSort(sort: CatalogSort): Prisma.ProductOrderByWithRelationInput[] {
  switch (sort) {
    case "price-asc":
      return [{ price: "asc" }, { created_at: "desc" }, { id: "asc" }];
    case "price-desc":
      return [{ price: "desc" }, { created_at: "desc" }, { id: "asc" }];
    default:
      // "rating" sorts in ratingPage(); these are its tie-breakers.
      return [{ created_at: "desc" }, { id: "asc" }];
  }
}

/** Rating as shown to buyers: the average rounded half up to one decimal (Math.round). */
const ratingShown = (avg: number | null | undefined) => Math.floor((avg ?? 0) * 10 + 0.5) / 10;

/** Review averages and counts of some listings, by product id. */
async function ratingsOf(ids: string[]): Promise<Map<string, { avg: number; count: number }>> {
  if (ids.length === 0) return new Map();
  const rows = await db().review.groupBy({
    by: ["product_id"],
    where: { product_id: { in: ids } },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return new Map(
    rows.map((r) => [r.product_id, { avg: Number(r._avg.rating ?? 0), count: r._count._all }]),
  );
}

/**
 * The ids a filter allows, with their shown rating, kept to `minRating` and sorted by
 * rating (best first) when asked, else by the newest first. Ratings live in `reviews`:
 * this join runs only when the rating filters or sorts.
 */
async function idsByRating(
  filter: Prisma.ProductWhereInput,
  minRating: number | undefined,
  sortByRating: boolean,
): Promise<string[]> {
  const rows = await db().product.findMany({
    where: filter,
    select: { id: true, created_at: true },
    orderBy: [{ created_at: "desc" }, { id: "asc" }],
  });
  const ratings = await ratingsOf(rows.map((r) => r.id));
  const shown = new Map(rows.map((r) => [r.id, ratingShown(ratings.get(r.id)?.avg)]));
  const kept = rows.filter((r) => minRating === undefined || shown.get(r.id)! >= minRating);
  // Array.prototype.sort is stable: equal ratings keep newest-first, then id order.
  if (sortByRating) kept.sort((a, b) => shown.get(b.id)! - shown.get(a.id)!);
  return kept.map((r) => r.id);
}

/** Listings by id, in the given order (with their variants). */
async function productsInOrder(ids: string[]): Promise<ProductDoc[]> {
  if (!ids.length) return [];
  const rows = productRows.docs(
    await db().product.findMany({ where: { id: { in: ids } }, include: PRODUCT_INCLUDE }),
  );
  const at = new Map(ids.map((id, i) => [id, i]));
  return rows.sort((a, b) => at.get(a._id)! - at.get(b._id)!);
}

// ---- Reads --------------------------------------------------------------------------

type StoreInfo = Pick<StoreDoc, "_id" | "name" | "seller_id" | "whatsapp">;
type Promotions = Awaited<ReturnType<typeof activePromotions>>;

/** Approved stores of one marketplace, by id (names, sellers and WhatsApp numbers). */
export async function approvedStores(university: string): Promise<Map<string, StoreInfo>> {
  const stores = await db().store.findMany({
    where: { status: "approved", university_slug: university },
    select: { id: true, name: true, seller_id: true, whatsapp: true },
  });
  return new Map(
    stores.map((s) => {
      const info: StoreInfo = { _id: s.id, name: s.name, seller_id: s.seller_id };
      if (s.whatsapp !== null) info.whatsapp = s.whatsapp;
      return [s.id, info];
    }),
  );
}

/**
 * Featured = picked by an admin OR in a paid promotion that is running right now
 * (starts_at <= now < expires_at). Promotions are never written onto the products or
 * stores, so they stop the moment they expire and the admin's own picks are untouched.
 */
export const featuredSlug = (manual: string | null, promoted: boolean, university: string) =>
  promoted ? university : manual;

/** Listings as buyers see them, with rating aggregates and their store's public details. */
export async function toPublicProducts(
  products: ProductDoc[],
  stores: Map<string, StoreInfo>,
  university: string,
  promo: Promotions,
): Promise<PublicProduct[]> {
  if (products.length === 0) return [];
  const ratingBy = await ratingsOf(products.map((p) => p._id));
  // The owner's account id is internal: public listings identify the store instead.
  return products.map(({ user_id: _owner, ...p }) => ({
    ...toApi(withoutModeration(p)),
    // SKUs are the seller's internal codes: not part of the public listing.
    ...(p.variants ? { variants: p.variants.map(({ sku: _sku, ...v }) => v) } : {}),
    featured_university_slug: featuredSlug(
      p.featured_university_slug,
      promo.productKeys.has(`${p.store_id}:${p._id}`),
      university,
    ),
    store_name: stores.get(p.store_id)?.name ?? "Campus seller",
    seller_id: stores.get(p.store_id)?.seller_id ?? "",
    store_whatsapp: stores.get(p.store_id)?.whatsapp ?? null,
    rating: Math.round((ratingBy.get(p._id)?.avg ?? 0) * 10) / 10,
    review_count: ratingBy.get(p._id)?.count ?? 0,
  }));
}

/**
 * Active listings of approved stores in ONE university marketplace, newest first, at most
 * 500. Only the `products` collection: Pre-Owned listings live elsewhere and can never
 * appear here. `match` narrows the products. Used where the set is already small (an
 * event's products, an admin's selection, search) and by the legacy GET /api/products,
 * kept for app versions still open in browsers from before the paged catalogue.
 */
export async function marketplaceProducts(
  university: string,
  match: Prisma.ProductWhereInput = {},
): Promise<PublicProduct[]> {
  const stores = await approvedStores(university);
  const products = productRows.docs(
    await db().product.findMany({
      where: { AND: [match, listingBase(university, [...stores.keys()])] },
      include: PRODUCT_INCLUDE,
      orderBy: { created_at: "desc" },
      take: 500,
    }),
  );
  return toPublicProducts(products, stores, university, await activePromotions(university));
}

/** One page of a marketplace's catalogue, with the total across all pages. */
export async function catalogPage(
  university: string,
  q: CatalogQuery,
  now = new Date(),
): Promise<CatalogPage> {
  const [stores, promo] = await Promise.all([
    approvedStores(university),
    activePromotions(university, now),
  ]);
  const hits = q.q ? await searchMarketplace(university, q.q, stores) : null;
  if (q.q && !hits?.length)
    return { items: [], total: 0, page: q.page, limit: q.limit, has_more: false };
  const filter = catalogFilter(university, q, {
    storeIds: [...stores.keys()],
    matchIds: hits?.map((h) => h.id),
    promoted: [...promo.productKeys].map((key) => key.split(":") as [string, string]),
    now,
  });
  const skip = (q.page - 1) * q.limit;
  let docs: ProductDoc[];
  let total: number;
  if (hits && q.sort === "relevance") {
    [docs, total] = await relevancePage(filter, hits, q, skip);
  } else if (q.sort === "rating" || q.rating !== undefined) {
    const ids = await idsByRating(filter, q.rating, q.sort === "rating");
    if (q.sort !== "rating" && q.sort !== "relevance") {
      // A price sort with a rating filter: the database sorts the kept ids.
      const page = await db().product.findMany({
        where: { id: { in: ids } },
        select: { id: true },
        orderBy: catalogSort(q.sort),
        skip,
        take: q.limit,
      });
      docs = await productsInOrder(page.map((r) => r.id));
    } else {
      docs = await productsInOrder(ids.slice(skip, skip + q.limit));
    }
    total = ids.length;
  } else {
    const [rows, count] = await Promise.all([
      db().product.findMany({
        where: filter,
        include: PRODUCT_INCLUDE,
        orderBy: catalogSort(q.sort),
        skip,
        take: q.limit,
      }),
      db().product.count({ where: filter }),
    ]);
    docs = productRows.docs(rows);
    total = count;
  }
  return {
    items: await toPublicProducts(docs, stores, university, promo),
    total,
    page: q.page,
    limit: q.limit,
    // Pages past CATALOG_MAX_PAGE are clamped to it, so offering one would repeat this page.
    has_more: q.page < CATALOG_MAX_PAGE && skip + docs.length < total,
  };
}

/**
 * One page of a search in relevance order: the listings the filter allows (live, in this
 * marketplace, matching the other filters), ranked as the search ranked them.
 */
async function relevancePage(
  filter: Prisma.ProductWhereInput,
  hits: SearchHit[],
  q: CatalogQuery,
  skip: number,
): Promise<[ProductDoc[], number]> {
  const rank = new Map(hits.map((h, i) => [h.id, i]));
  const allowed =
    q.rating !== undefined
      ? await idsByRating(filter, q.rating, false)
      : (await db().product.findMany({ where: filter, select: { id: true } })).map((d) => d.id);
  const ids = allowed.sort((a, b) => rank.get(a)! - rank.get(b)!);
  const pageIds = ids.slice(skip, skip + q.limit);
  if (!pageIds.length) return [[], ids.length];
  return [await productsInOrder(pageIds), ids.length];
}

/** Category words a listing is found by: its slug, display name and the seller's own name. */
const categoryWords = (
  slug: string,
  custom: string | null | undefined,
  sub?: string | null,
  item?: string | null,
) =>
  `${slug} ${productCategoryName(slug) ?? ""} ${custom ?? ""} ${hierarchyWords(slug, sub, item)}`;

const searchKey = (university: string) => `products:${university}`;

/** After a seller changes a listing: this instance's next search reads the listings again. */
export const forgetMarketplaceSearch = (university: string) =>
  forgetSearchIndex(searchKey(university));

/**
 * Listing ids of one marketplace matching a search, best first (server/lib/search.ts),
 * or null when the text has nothing searchable. The word index covers the newest
 * SEARCH_INDEX_MAX live listings and is refreshed every minute.
 */
export function searchMarketplace(
  university: string,
  raw: string,
  stores: Map<string, StoreInfo>,
): Promise<SearchHit[] | null> {
  return searchListings(searchKey(university), raw, async () => {
    const docs = await db().product.findMany({
      where: listingBase(university, [...stores.keys()]),
      select: {
        id: true,
        name: true,
        category: true,
        category_other: true,
        subcategory: true,
        item_type: true,
        description: true,
        store_id: true,
        created_at: true,
      },
      orderBy: { created_at: "desc" },
      take: SEARCH_INDEX_MAX,
    });
    return docs.map((d) => ({
      id: d.id,
      name: d.name ?? "",
      category: categoryWords(d.category ?? "", d.category_other, d.subcategory, d.item_type),
      // Only the start of a description is searched (in characters, not UTF-16 units).
      description: Array.from(d.description ?? "")
        .slice(0, DESCRIPTION_CHARS)
        .join(""),
      storeName: stores.get(d.store_id)?.name ?? "",
      createdAt: d.created_at instanceof Date ? d.created_at.getTime() : 0,
    }));
  });
}

/**
 * The listing a product link points to. Links carry the name and the id's first 8
 * characters; when two ids share them the name decides, and a renamed listing still
 * opens from an old link.
 */
export async function productBySlug(
  university: string,
  slug: string,
): Promise<PublicProduct | null> {
  const parsed = parseProductSlug(slug);
  if (!parsed) return null;
  const stores = await approvedStores(university);
  const candidates = productRows.docs(
    await db().product.findMany({
      where: {
        AND: [
          listingBase(university, [...stores.keys()]),
          // A prefix of lowercase hex (parseProductSlug): no LIKE wildcard can be in it.
          { id: { startsWith: parsed.idPrefix } },
        ],
      },
      include: PRODUCT_INCLUDE,
      orderBy: { created_at: "desc" },
      take: 20,
    }),
  );
  const product =
    candidates.find((p) => (slugify(p.name) || "listing") === parsed.name) ?? candidates[0];
  if (!product) return null;
  const [out] = await toPublicProducts(
    [product],
    stores,
    university,
    await activePromotions(university),
  );
  return out ?? null;
}

/** Current details of specific listings (a cart); unavailable ones are simply absent. */
export async function productsByIds(university: string, ids: string[]): Promise<PublicProduct[]> {
  const unique = [...new Set(ids)].slice(0, PRODUCT_LOOKUP_MAX);
  if (unique.length === 0) return [];
  const stores = await approvedStores(university);
  const products = productRows.docs(
    await db().product.findMany({
      where: { AND: [listingBase(university, [...stores.keys()]), { id: { in: unique } }] },
      include: PRODUCT_INCLUDE,
    }),
  );
  return toPublicProducts(products, stores, university, await activePromotions(university));
}

/** Live listings per category, for the category pages and the filter panel. */
export async function categoryCounts(university: string): Promise<CategoryCount[]> {
  const stores = await approvedStores(university);
  const rows = await db().product.groupBy({
    by: ["category"],
    where: listingBase(university, [...stores.keys()]),
    _count: { _all: true },
  });
  // Sorted by code point (as MongoDB did), not by the database's collation.
  return rows
    .map((r) => ({ category: r.category, count: r._count._all }))
    .sort((a, b) => (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
}

/**
 * Up to five distinct names of the listings best matching `q` whose name itself matches
 * (search suggestions: a listing found by its category or store is no name to suggest).
 */
export async function suggestProductNames(university: string, q: string): Promise<string[]> {
  const query = parseSearch(q);
  if (!query) return [];
  const stores = await approvedStores(university);
  const top = ((await searchMarketplace(university, q, stores)) ?? [])
    .slice(0, 20)
    .map((h) => h.id);
  if (!top.length) return [];
  const docs = await db().product.findMany({
    where: { AND: [listingBase(university, [...stores.keys()]), { id: { in: top } }] },
    select: { id: true, name: true },
  });
  const nameOf = new Map(docs.map((d) => [d.id, d.name]));
  const names = top
    .map((id) => nameOf.get(id))
    .filter((n): n is string => !!n && textScore(query, n) >= TEXT_MATCH_MIN);
  return [...new Set(names)].slice(0, 5);
}
