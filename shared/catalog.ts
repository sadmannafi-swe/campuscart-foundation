import { hasBangla, romanizeBangla } from "./search";

/**
 * Marketplace catalogue rules shared by the API and the web app: product links, the
 * category names search matches on, and the paging limits of the public catalogue.
 */

/** The category a seller picks when none fits; they then name it (`category_other`). */
export const OTHER_PRODUCT_CATEGORY = "others";

/** Marketplace categories (slugs as stored on products) and their display names. */
export const PRODUCT_CATEGORY_NAMES: Readonly<Record<string, string>> = {
  textbooks: "Textbooks & Notes",
  electronics: "Electronics",
  stationery: "Stationery",
  fashion: "Campus Fashion",
  food: "Food & Snacks",
  hostel: "Hostel Essentials",
  sports: "Sports & Fitness",
  services: "Student Services",
  "home-living": "Home & Living",
  [OTHER_PRODUCT_CATEGORY]: "Others",
};

/** The display name of a category slug, or undefined for a slug that isn't listed. */
export const productCategoryName = (slug: string): string | undefined =>
  Object.prototype.hasOwnProperty.call(PRODUCT_CATEGORY_NAMES, slug)
    ? PRODUCT_CATEGORY_NAMES[slug]
    : undefined;

/** Names a custom ("Others") category must not repeat. */
export const LISTED_PRODUCT_CATEGORIES = Object.entries(PRODUCT_CATEGORY_NAMES)
  .filter(([slug]) => slug !== OTHER_PRODUCT_CATEGORY)
  .map(([, name]) => name);

/** The slug a seller's category means: a slug or a display name, in any letter case. */
export function toProductCategory(value: string): string | null {
  const v = value.trim().toLowerCase();
  if (productCategoryName(v)) return v;
  const byName = Object.entries(PRODUCT_CATEGORY_NAMES).find(([, n]) => n.toLowerCase() === v);
  return byName ? byName[0] : null;
}

/** A listing's category as buyers read it: the seller's own name for "Others". */
export const productCategoryLabel = (category: string, custom?: string | null): string =>
  (category === OTHER_PRODUCT_CATEGORY && custom) || productCategoryName(category) || category;

/**
 * Lowercase, hyphen-separated form of a listing name, as used in product links. Bangla
 * names are spelled in Latin letters first ("ঘড়ি" → "ghori"), so their links say what
 * they are instead of "listing"; old links still work (they redirect by id).
 */
export const slugify = (value: string) =>
  (hasBangla(value) ? romanizeBangla(value) : value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

/** A product's public link slug: its name, then the first 8 characters of its id. */
export const productSlug = (name: string, id: string) =>
  `${slugify(name) || "listing"}-${id.slice(0, 8)}`;

/**
 * Splits a product slug into its name part and id prefix, or null when it isn't one.
 * Product ids are UUIDs, so the prefix is 8 lowercase hex characters.
 */
export function parseProductSlug(slug: string): { name: string; idPrefix: string } | null {
  const match = /^(.+)-([0-9a-f]{8})$/.exec(slug.trim().toLowerCase());
  return match ? { name: match[1]!, idPrefix: match[2]! } : null;
}

/** "relevance" and "newest" both mean newest first (the catalogue's natural order). */
export const CATALOG_SORTS = ["relevance", "price-asc", "price-desc", "rating", "newest"] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];

/** Listings per page unless the client asks for fewer or more (up to the maximum). */
export const CATALOG_PAGE_SIZE = 24;
export const CATALOG_MAX_LIMIT = 60;
/** Deepest page served: 100 pages of up to 60 listings. */
export const CATALOG_MAX_PAGE = 100;
/** Most products one lookup (a cart) can ask for. */
export const PRODUCT_LOOKUP_MAX = 50;
/**
 * A listing is "new" for exactly this many days after it was first published (its
 * server-set `created_at`, which edits never change).
 */
export const NEW_LISTING_DAYS = 3;
export const NEW_LISTING_MS = NEW_LISTING_DAYS * 86_400_000;

/** Whether a listing published at `createdAt` is still new at `now` (checked at render time). */
export function isNewListing(
  createdAt: string | Date | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!createdAt) return false;
  const t = new Date(createdAt).getTime();
  return Number.isFinite(t) && now - t < NEW_LISTING_MS && now - t > -60_000;
}
