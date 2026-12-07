/**
 * Marketplace catalogue rules shared by the API and the web app: product links, the
 * category names search matches on, and the paging limits of the public catalogue.
 */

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
};

/** Lowercase, hyphen-separated form of a listing name, as used in product links. */
export const slugify = (value: string) =>
  value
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
/** A listing is "new" for this many days after it was published. */
export const NEW_LISTING_DAYS = 30;
