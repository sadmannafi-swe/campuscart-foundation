/**
 * The public marketplace catalogue: approved stores' active, visible listings in one
 * university marketplace. Pages are filtered, sorted and counted here, on the server,
 * so a buyer's device never needs the whole catalogue.
 *
 * The parsing and filter building are pure (unit-tested); the rest reads MongoDB.
 */
import type { Document, Filter, Sort } from "mongodb";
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
import { col, toApi, type ProductDoc, type StoreDoc } from "./db";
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
export const listingBase = (university: string, storeIds: string[]) => ({
  ...NOT_HIDDEN,
  is_active: true,
  university_slug: university,
  store_id: { $in: storeIds },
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

/** The MongoDB filter for a catalogue query (same rules as the old in-browser filter). */
export function catalogFilter(
  university: string,
  q: CatalogQuery,
  ctx: FilterContext,
): Filter<ProductDoc> {
  const storeIds = q.stores.length
    ? q.stores.filter((s) => ctx.storeIds.includes(s))
    : ctx.storeIds;
  const filter: Record<string, unknown> = listingBase(university, storeIds);
  const and: Record<string, unknown>[] = [];
  if (q.cats.length) filter["category"] = { $in: q.cats };
  // A subcategory belongs to one category: it narrows only a one-category query.
  if (q.cats.length === 1 && q.sub) {
    filter["subcategory"] = q.sub;
    if (q.item) filter["item_type"] = q.item;
  }
  if (q.min !== undefined || q.max !== undefined) {
    filter["price"] = {
      ...(q.min !== undefined ? { $gte: q.min } : {}),
      ...(q.max !== undefined ? { $lte: q.max } : {}),
    };
  }
  if (q.instock) filter["in_stock"] = true;
  if (q.fresh) {
    filter["created_at"] = { $gt: new Date(ctx.now.getTime() - NEW_LISTING_DAYS * 86_400_000) };
  }
  // A missing or null "was" price never compares greater than a number.
  if (q.offers) and.push({ $expr: { $gt: ["$original_price", "$price"] } });
  if (q.featured) {
    and.push({
      $or: [
        { featured_university_slug: university },
        ...ctx.promoted.map(([store_id, _id]) => ({ store_id, _id })),
      ],
    });
  }
  // The search ranks listings by name, category, store and description, typos included;
  // the live rules above still decide which of them can be shown.
  if (ctx.matchIds) filter["_id"] = { $in: ctx.matchIds };
  if (and.length) filter["$and"] = and;
  return filter as Filter<ProductDoc>;
}

/** Sort order with tie-breakers, so pages never repeat or skip a listing. */
export function catalogSort(sort: CatalogSort): Sort {
  switch (sort) {
    case "price-asc":
      return { price: 1, created_at: -1, _id: 1 };
    case "price-desc":
      return { price: -1, created_at: -1, _id: 1 };
    case "rating":
      return { rating_shown: -1, created_at: -1, _id: 1 };
    default:
      return { created_at: -1, _id: 1 };
  }
}

// ---- Reads --------------------------------------------------------------------------

type StoreInfo = Pick<StoreDoc, "_id" | "name" | "seller_id" | "whatsapp">;
type Promotions = Awaited<ReturnType<typeof activePromotions>>;

/** Approved stores of one marketplace, by id (names, sellers and WhatsApp numbers). */
export async function approvedStores(university: string): Promise<Map<string, StoreInfo>> {
  const stores = await col
    .stores()
    .find(
      { status: "approved", university_slug: university },
      { projection: { name: 1, seller_id: 1, whatsapp: 1 } },
    )
    .toArray();
  return new Map(stores.map((s) => [s._id, s]));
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
  const ratings = await col
    .reviews()
    .aggregate<{ _id: string; avg: number; count: number }>([
      { $match: { product_id: { $in: products.map((p) => p._id) } } },
      { $group: { _id: "$product_id", avg: { $avg: "$rating" }, count: { $sum: 1 } } },
    ])
    .toArray();
  const ratingBy = new Map(ratings.map((r) => [r._id, r]));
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
  match: Record<string, unknown> = {},
): Promise<PublicProduct[]> {
  const stores = await approvedStores(university);
  const products = await col
    .products()
    .find({ ...match, ...listingBase(university, [...stores.keys()]) })
    .sort({ created_at: -1 })
    .limit(500)
    .toArray();
  return toPublicProducts(products, stores, university, await activePromotions(university));
}

/**
 * Rating as shown to buyers (average rounded half up to one decimal, like Math.round),
 * computed in the database so a page can be filtered and sorted by it.
 */
const RATING_SHOWN = {
  $divide: [
    {
      $floor: {
        $add: [{ $multiply: [{ $ifNull: [{ $avg: "$catalog_reviews.rating" }, 0] }, 10] }, 0.5],
      },
    },
    10,
  ],
};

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
    // Ratings live in `reviews`: join them only when the rating filters or sorts.
    const pipeline: Document[] = [
      { $match: filter },
      {
        $lookup: {
          from: "reviews",
          localField: "_id",
          foreignField: "product_id",
          as: "catalog_reviews",
          pipeline: [{ $project: { _id: 0, rating: 1 } }],
        },
      },
      { $addFields: { rating_shown: RATING_SHOWN } },
      ...(q.rating !== undefined ? [{ $match: { rating_shown: { $gte: q.rating } } }] : []),
      { $sort: catalogSort(q.sort) },
      {
        $facet: {
          items: [
            { $skip: skip },
            { $limit: q.limit },
            { $project: { catalog_reviews: 0, rating_shown: 0 } },
          ],
          total: [{ $count: "n" }],
        },
      },
    ];
    const [result] = await col
      .products()
      .aggregate<{ items: ProductDoc[]; total: Array<{ n: number }> }>(pipeline)
      .toArray();
    docs = result?.items ?? [];
    total = result?.total[0]?.n ?? 0;
  } else {
    [docs, total] = await Promise.all([
      col.products().find(filter).sort(catalogSort(q.sort)).skip(skip).limit(q.limit).toArray(),
      col.products().countDocuments(filter),
    ]);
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
  filter: Filter<ProductDoc>,
  hits: SearchHit[],
  q: CatalogQuery,
  skip: number,
): Promise<[ProductDoc[], number]> {
  const rank = new Map(hits.map((h, i) => [h.id, i]));
  const allowed =
    q.rating !== undefined
      ? await col
          .products()
          .aggregate<{ _id: string }>([
            { $match: filter },
            {
              $lookup: {
                from: "reviews",
                localField: "_id",
                foreignField: "product_id",
                as: "catalog_reviews",
                pipeline: [{ $project: { _id: 0, rating: 1 } }],
              },
            },
            { $addFields: { rating_shown: RATING_SHOWN } },
            { $match: { rating_shown: { $gte: q.rating } } },
            { $project: { _id: 1 } },
          ])
          .toArray()
      : await col
          .products()
          .find(filter, { projection: { _id: 1 } })
          .toArray();
  const ids = allowed.map((d) => d._id).sort((a, b) => rank.get(a)! - rank.get(b)!);
  const pageIds = ids.slice(skip, skip + q.limit);
  if (!pageIds.length) return [[], ids.length];
  const docs = await col
    .products()
    .find({ ...filter, _id: { $in: pageIds } } as Filter<ProductDoc>)
    .toArray();
  return [docs.sort((a, b) => rank.get(a._id)! - rank.get(b._id)!), ids.length];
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
    const docs = await col
      .products()
      .find(listingBase(university, [...stores.keys()]), {
        projection: {
          name: 1,
          category: 1,
          category_other: 1,
          subcategory: 1,
          item_type: 1,
          // Only the start of a description is searched: read no more of it.
          description: { $substrCP: [{ $ifNull: ["$description", ""] }, 0, DESCRIPTION_CHARS] },
          store_id: 1,
          created_at: 1,
        },
      })
      .sort({ created_at: -1 })
      .limit(SEARCH_INDEX_MAX)
      .toArray();
    return docs.map((d) => ({
      id: d._id,
      name: d.name ?? "",
      category: categoryWords(d.category ?? "", d.category_other, d.subcategory, d.item_type),
      description: d.description ?? "",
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
  const candidates = await col
    .products()
    .find({
      ...listingBase(university, [...stores.keys()]),
      // An anchored prefix of lowercase hex: an index range scan, never a pattern.
      _id: { $regex: `^${parsed.idPrefix}` },
    })
    .sort({ created_at: -1 })
    .limit(20)
    .toArray();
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
  const products = await col
    .products()
    .find({ ...listingBase(university, [...stores.keys()]), _id: { $in: unique } })
    .toArray();
  return toPublicProducts(products, stores, university, await activePromotions(university));
}

/** Live listings per category, for the category pages and the filter panel. */
export async function categoryCounts(university: string): Promise<CategoryCount[]> {
  const stores = await approvedStores(university);
  return col
    .products()
    .aggregate<CategoryCount>([
      { $match: listingBase(university, [...stores.keys()]) },
      { $group: { _id: "$category", count: { $sum: 1 } } },
      { $project: { _id: 0, category: "$_id", count: 1 } },
      { $sort: { category: 1 } },
    ])
    .toArray();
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
  const docs = await col
    .products()
    .find(
      { ...listingBase(university, [...stores.keys()]), _id: { $in: top } },
      { projection: { name: 1 } },
    )
    .toArray();
  const nameOf = new Map(docs.map((d) => [d._id, d.name]));
  const names = top
    .map((id) => nameOf.get(id))
    .filter((n): n is string => !!n && textScore(query, n) >= TEXT_MATCH_MIN);
  return [...new Set(names)].slice(0, 5);
}
