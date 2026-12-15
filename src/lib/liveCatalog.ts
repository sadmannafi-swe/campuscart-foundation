import { useEffect, useMemo, useState } from "react";
import {
  infiniteQueryOptions,
  keepPreviousData,
  queryOptions,
  useInfiniteQuery,
  useQuery,
  type QueryClient,
} from "@tanstack/react-query";
import type {
  CatalogPage,
  CatalogSuggestions,
  CategoryCount,
  PublicProduct,
  PublicStore,
  PublicStoreSummary,
} from "@shared/types";
import { CATALOG_PAGE_SIZE, isNewListing, PRODUCT_LOOKUP_MAX, productSlug } from "@shared/catalog";
import { api, ApiError } from "@/lib/api";
import { filterProducts, type CatalogQuery } from "@/lib/catalog";
import { thumbUrl } from "@/lib/uploads";
import { takePageData } from "@/lib/pageData";
import { rankTexts } from "@shared/search";
import { currentMarketplace, useMarketplace } from "@/lib/marketplace";
import type { Product, Store } from "@/lib/types";
import { categories, products as sampleProducts, stores as sampleStores } from "@/data/marketplace";
import { storeCategoryLabel } from "@shared/universities";

/** A product's link slug: the API resolves it (GET /api/products/by-slug/:slug). */
export const liveProductSlug = productSlug;

/** Map an API listing to the buyer Product shape (pure; unit-tested). */
export function liveProductFromApi(row: PublicProduct, now = Date.now()): Product {
  const image = row.images[0];
  const isNew = isNewListing(row.created_at, now);
  return {
    id: row.id,
    slug: liveProductSlug(row.name, row.id),
    name: row.name,
    categorySlug: row.category,
    categoryOther: row.category_other ?? undefined,
    subcategory: row.subcategory ?? undefined,
    itemType: row.item_type ?? undefined,
    storeId: row.store_id,
    storeName: row.store_name,
    image: thumbUrl(image, 800) ?? undefined,
    imagePath: image,
    images: row.images.filter(Boolean),
    sellerId: row.seller_id,
    universitySlug: row.university_slug,
    featuredIn: row.featured_university_slug ?? undefined,
    live: true,
    price: Number(row.price),
    // Only a valid "was" price (greater than the selling price) marks an offer.
    originalPrice:
      row.original_price != null && row.original_price > Number(row.price)
        ? Number(row.original_price)
        : undefined,
    rating: row.rating,
    reviewCount: row.review_count,
    inStock: row.in_stock,
    condition: (row.condition as Product["condition"]) ?? "new",
    description: row.description,
    highlights: ["Listed by a verified campus seller", "Meet-up on campus"],
    variants: undefined,
    variantOptions: row.variant_options?.length ? row.variant_options : undefined,
    variantRows: row.variant_options?.length ? (row.variants ?? []) : undefined,
    sizeChart: row.size_chart ?? null,
    storeWhatsapp: row.store_whatsapp ?? null,
    tags: [
      ...(isNew ? (["new"] as const) : []),
      ...(row.original_price != null && row.original_price > Number(row.price)
        ? (["offer"] as const)
        : []),
    ],
    accentFrom: "from-primary-soft",
    accentTo: "to-accent-soft",
    createdAt: row.created_at,
  } satisfies Product;
}

const enc = encodeURIComponent;

/**
 * Right after this browser changes the catalogue (a new or edited listing, a review, a
 * featuring), its catalogue reads skip the CDN copy (up to ~90 s old) for two minutes, so
 * the change shows here at once. Everyone else sees it when the CDN copy expires.
 */
let freshUntil = 0;
const fresh = () => (Date.now() < freshUntil ? `&fresh=${freshUntil}` : "");

export async function refreshLiveProducts(qc: QueryClient): Promise<void> {
  freshUntil = Date.now() + 2 * 60_000;
  await Promise.all(
    ["catalog", "catalog-categories", "product", "products-lookup"].map((key) =>
      qc.invalidateQueries({ queryKey: [key] }),
    ),
  );
}

/** What a catalogue view asks for: the products page's filters plus page-specific ones. */
export interface CatalogFilters extends CatalogQuery {
  /** Only listings with a valid "was" price. */
  offers?: boolean | undefined;
  /** Only listings published in the last 30 days. */
  recent?: boolean | undefined;
  /** Only listings featured in the marketplace. */
  featured?: boolean | undefined;
}

/** GET /api/catalog's query string; equal filters always give the same string. */
export function catalogParams(
  university: string,
  f: CatalogFilters,
  page: number,
  limit: number,
): string {
  const p = new URLSearchParams({ university });
  const q = f.q?.trim();
  if (q) p.set("q", q);
  const cats = [...new Set([...(f.cats ?? []), ...(f.category ? [f.category] : [])])];
  if (cats.length) p.set("cats", cats.join(","));
  if (cats.length === 1 && f.sub) {
    p.set("sub", f.sub);
    if (f.item) p.set("item", f.item);
  }
  if (f.stores?.length) p.set("stores", f.stores.join(","));
  if (f.min !== undefined) p.set("min", String(f.min));
  if (f.max !== undefined) p.set("max", String(f.max));
  if (f.rating) p.set("rating", String(f.rating));
  if (f.instock) p.set("instock", "1");
  if (f.offers) p.set("offers", "1");
  if (f.recent) p.set("new", "1");
  if (f.featured) p.set("featured", "1");
  if (f.sort && f.sort !== "relevance") p.set("sort", f.sort);
  if (page > 1) p.set("page", String(page));
  if (limit !== CATALOG_PAGE_SIZE) p.set("limit", String(limit));
  return p.toString();
}

/** Dev-only sample listings (`npm run dev` with VITE_SAMPLE_CATALOG=true) for a view. */
function sampleMatches(f: CatalogFilters): Product[] {
  if (sampleProducts.length === 0) return [];
  return filterProducts(sampleProducts, f).filter(
    (p) =>
      (!f.offers || p.tags.includes("offer")) &&
      (!f.recent || p.tags.includes("new")) &&
      (!f.featured || Boolean(p.featuredIn)),
  );
}

/** A catalogue view's pages, for useCatalog and for a route loader that starts it early. */
export const catalogQuery = (university: string, filters: CatalogFilters, limit: number) =>
  infiniteQueryOptions({
    queryKey: ["catalog", catalogParams(university, filters, 1, limit)],
    queryFn: async ({ pageParam }) => {
      const page = await api<CatalogPage>(
        `/catalog?${catalogParams(university, filters, pageParam, limit)}${fresh()}`,
      );
      const now = Date.now();
      return {
        page: page.page,
        total: page.total,
        hasMore: page.has_more,
        products: page.items.map((row) => liveProductFromApi(row, now)),
      };
    },
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 30 * 1000,
  });

/**
 * A catalogue view, one page at a time ("Load more" adds the next). Filtering, sorting
 * and counting happen on the server; while new filters load, the previous results stay.
 */
export function useCatalog(
  filters: CatalogFilters,
  opts: { limit?: number; enabled?: boolean; university?: string } = {},
) {
  const selected = useMarketplace();
  const university = opts.university ?? selected;
  const limit = opts.limit ?? CATALOG_PAGE_SIZE;
  const query = useInfiniteQuery({
    ...catalogQuery(university, filters, limit),
    placeholderData: keepPreviousData,
    enabled: opts.enabled ?? true,
  });
  // Empty outside dev, so `products` keeps the memoised live array's identity.
  const samples = sampleMatches(filters);
  const live = useMemo(() => query.data?.pages.flatMap((p) => p.products) ?? [], [query.data]);
  return {
    products: samples.length ? [...live, ...samples] : live,
    total: (query.data?.pages[0]?.total ?? 0) + samples.length,
    /** First load, nothing to show yet. */
    isLoading: query.isLoading,
    /** Showing the previous filters' results while the new ones load. */
    isRefreshing: query.isPlaceholderData,
    isError: query.isError,
    hasMore: query.hasNextPage,
    loadingMore: query.isFetchingNextPage,
    loadMore: () => void query.fetchNextPage(),
    retry: () => void query.refetch(),
  };
}

export type CatalogView = ReturnType<typeof useCatalog>;

/** null for a 404 (unavailable here); any other failure is an error. */
async function orNullIfMissing<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

/** One listing by its link slug (null when unavailable), for the hook and the page loader. */
export const liveProductQuery = (university: string, slug: string) =>
  queryOptions({
    queryKey: ["product", university, slug],
    queryFn: async (): Promise<Product | null> => {
      const row = await orNullIfMissing(
        api<PublicProduct>(
          `/products/by-slug/${enc(slug)}?university=${enc(university)}${fresh()}`,
        ),
      );
      return row && liveProductFromApi(row);
    },
    staleTime: 30 * 1000,
  });

/**
 * For the product page's loader, so the page's title and description are the listing's
 * own: the listing, null when it is unavailable, undefined when it could not be loaded.
 */
export async function loadLiveProduct(
  qc: QueryClient,
  slug: string,
): Promise<Product | null | undefined> {
  const sample = sampleProducts.find((p) => p.slug === slug);
  if (sample) return sample;
  seedFromPage(qc, currentMarketplace(), slug);
  try {
    return await qc.ensureQueryData(liveProductQuery(currentMarketplace(), slug));
  } catch {
    return undefined;
  }
}

/**
 * The listing the server put in this page's HTML (shared/pageData.ts), once: it fills the
 * cache with the time the server read it, so a copy older than the query's staleTime is
 * shown at once and refreshed in the background.
 */
function seedFromPage(qc: QueryClient, university: string, slug: string) {
  const page = takePageData();
  if (!page || page.kind !== "product" || page.slug !== slug || page.university !== university)
    return;
  const key = liveProductQuery(university, slug).queryKey;
  if (qc.getQueryData(key) !== undefined) return;
  try {
    qc.setQueryData(key, liveProductFromApi(page.data as PublicProduct), {
      updatedAt: Math.min(page.at, Date.now()),
    });
  } catch {
    /* malformed: the query loads it as usual */
  }
}

/** One listing, by its link slug: `product` is null when it is unavailable. */
export function useLiveProduct(
  slug: string,
  opts: { enabled?: boolean } = {},
): {
  product: Product | null | undefined;
  isLoading: boolean;
  isError: boolean;
  retry: () => void;
} {
  const university = useMarketplace();
  const sample = sampleProducts.find((p) => p.slug === slug);
  const query = useQuery({
    ...liveProductQuery(university, slug),
    enabled: (opts.enabled ?? true) && Boolean(slug) && !sample,
  });
  if (sample) return { product: sample, isLoading: false, isError: false, retry: () => {} };
  return {
    product: query.data,
    isLoading: query.isLoading,
    isError: query.isError,
    retry: () => void query.refetch(),
  };
}

/** Today's details of specific listings (a cart), by id; unavailable ones are absent. */
export function useLiveProductsById(ids: string[]) {
  const university = useMarketplace();
  const wanted = [...new Set(ids)].sort().slice(0, PRODUCT_LOOKUP_MAX).join(",");
  const query = useQuery({
    queryKey: ["products-lookup", university, wanted],
    queryFn: async () => {
      const rows = await api<PublicProduct[]>(
        `/products/lookup?university=${enc(university)}&ids=${wanted}${fresh()}`,
      );
      const now = Date.now();
      return rows.map((row) => liveProductFromApi(row, now));
    },
    staleTime: 30 * 1000,
    placeholderData: keepPreviousData,
    enabled: wanted.length > 0,
  });
  const byId = useMemo(
    () => new Map([...sampleProducts, ...(query.data ?? [])].map((p) => [p.id, p])),
    [query.data],
  );
  return { byId, isLoading: query.isLoading };
}

const categoryByName = (name: string) =>
  categories.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());

/** Map an approved store from the API to the card shape the UI already uses. */
export function liveStoreToStore(s: PublicStoreSummary): Store {
  const category = categoryByName(s.category);
  return {
    id: s.id,
    slug: s.id,
    name: s.name,
    categorySlug: category?.slug ?? s.category,
    categoryName: storeCategoryLabel(s),
    description: s.description,
    rating: s.rating,
    reviewCount: s.review_count,
    productCount: s.product_count,
    status: "open",
    location: "On campus",
    responseTime: "Usually within a day",
    joinedAt: new Date(s.approved_at ?? s.created_at).toLocaleDateString("en-GB", {
      month: "short",
      year: "numeric",
    }),
    verified: true,
    featured: Boolean(s.featured_university_slug),
    accentFrom: "from-primary-soft",
    accentTo: "to-accent-soft",
    initials: s.name.slice(0, 2).toUpperCase(),
    logoUrl: s.logo_path,
  };
}

/** Approved stores of the current marketplace, plus dev-only samples when enabled. */
export function useLiveStores(opts: { enabled?: boolean } = {}) {
  const universitySlug = useMarketplace();
  const query = useQuery({
    queryKey: ["live-stores", universitySlug],
    staleTime: 30 * 1000,
    queryFn: async () =>
      (await api<PublicStoreSummary[]>(`/stores?university=${enc(universitySlug)}`)).map(
        liveStoreToStore,
      ),
    enabled: opts.enabled ?? true,
  });
  return { ...query, stores: [...(query.data ?? []), ...sampleStores] };
}

/** Number of live listings per category slug. */
export function useCategoryCounts(): Record<string, number> {
  const university = useMarketplace();
  const { data } = useQuery({
    queryKey: ["catalog-categories", university],
    queryFn: () =>
      api<CategoryCount[]>(`/catalog/categories?university=${enc(university)}${fresh()}`),
    staleTime: 60 * 1000,
  });
  return useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of data ?? []) counts[c.category] = c.count;
    for (const p of sampleProducts) counts[p.categorySlug] = (counts[p.categorySlug] ?? 0) + 1;
    return counts;
  }, [data]);
}

/** `value` once it has stopped changing for `ms`. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** Listing names for the search bar, best match first, and the text they were found for. */
export interface ProductSuggestions {
  names: string[];
  /** The (lowercase, trimmed) text the names match; typing may have moved on since. */
  forQuery: string;
}

/** Listing names matching `term`, typos included (asked for once typing pauses). */
export function useProductSuggestions(term: string, enabled: boolean): ProductSuggestions {
  const university = useMarketplace();
  const q = useSettled(term.trim().toLowerCase().slice(0, 80), 200);
  const { data } = useQuery({
    queryKey: ["catalog-suggest", university, q],
    queryFn: () =>
      api<CatalogSuggestions>(`/catalog/suggest?university=${enc(university)}&q=${enc(q)}`),
    staleTime: 60 * 1000,
    placeholderData: keepPreviousData,
    enabled: enabled && q.length > 0,
  });
  return useMemo(() => {
    const samples = q ? rankTexts(q, sampleProducts, (p) => p.name).map((p) => p.name) : [];
    // keepPreviousData: until the answer for `q` arrives, these are the previous text's.
    const forQuery = data && data.q !== undefined ? data.q : q;
    return { names: [...new Set([...(data?.products ?? []), ...samples])], forQuery };
  }, [data, q]);
}

export interface FeaturedLiveStore {
  id: string;
  name: string;
  category: string;
  category_other?: string | null;
  description: string;
}

/** Approved stores the admin featured for one university marketplace. */
export function useFeaturedLiveStores(universitySlug: string) {
  return useQuery({
    queryKey: ["featured-live-stores", universitySlug],
    staleTime: 30 * 1000,
    queryFn: async (): Promise<FeaturedLiveStore[]> =>
      api<PublicStore[]>(`/stores/featured?university=${enc(universitySlug)}`),
  });
}

/** One approved store with its listing count and rating; null when it isn't open here. */
export const liveStoreQuery = (university: string, id: string) =>
  queryOptions({
    queryKey: ["live-store", id, university],
    queryFn: () =>
      orNullIfMissing(api<PublicStoreSummary>(`/stores/${enc(id)}?university=${enc(university)}`)),
    // Like the other catalogue reads: the page doesn't ask again for what its loader just got.
    staleTime: 30 * 1000,
  });

/**
 * For the store page's loader: the store, null when it isn't open here, undefined when
 * it could not be loaded. Its first page of listings starts loading alongside it.
 */
export async function loadLiveStore(
  qc: QueryClient,
  id: string,
): Promise<PublicStoreSummary | null | undefined> {
  const university = currentMarketplace();
  void qc.prefetchInfiniteQuery(catalogQuery(university, { stores: [id] }, CATALOG_PAGE_SIZE));
  try {
    return await qc.ensureQueryData(liveStoreQuery(university, id));
  } catch {
    return undefined;
  }
}

export function useLiveStore(id: string, opts: { enabled?: boolean } = {}) {
  const university = useMarketplace();
  return useQuery({ ...liveStoreQuery(university, id), enabled: opts.enabled ?? true });
}

/**
 * The store card on a product page: that one store (GET /stores/:id), never the whole
 * directory. Dev-only sample stores resolve locally, as they did from the directory.
 */
export function useStoreCard(id: string): Store | undefined {
  const sample = sampleStores.find((s) => s.id === id);
  const { data } = useLiveStore(id, { enabled: !sample });
  return useMemo(() => sample ?? (data ? liveStoreToStore(data) : undefined), [sample, data]);
}
