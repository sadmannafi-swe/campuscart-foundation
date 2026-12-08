import type { PublicStoreSummary } from "@shared/types";
import { variantPrice } from "@shared/variants";
import { DEFAULT_MARKETPLACE, marketplaceName } from "@/lib/marketplace";
import {
  absoluteUrl,
  canonical,
  jsonLd,
  metaDescription,
  NOINDEX,
  plainText,
  type PageHead,
} from "@/lib/seo";
import type { Product } from "@/lib/types";

// The heads of seller listings and stores. Their pages' loaders build them, so this code
// (and what it imports) loads with those pages, not with the app.

/** An image address search engines can fetch: absolute, http(s). */
function publicImage(src: string | undefined): string | undefined {
  if (!src) return undefined;
  if (src.startsWith("/") && !src.startsWith("//")) return absoluteUrl(src);
  return /^https?:\/\//.test(src) ? src : undefined;
}

const SCHEMA_CONDITION: Record<Product["condition"], string> = {
  new: "https://schema.org/NewCondition",
  "like-new": "https://schema.org/UsedCondition",
  used: "https://schema.org/UsedCondition",
};

/**
 * schema.org Product for a listing (Google's product results). The price is in taka; a
 * listing whose variants cost different amounts gets a price range. The rating is
 * included only once the listing has reviews.
 */
export function productJsonLd(
  product: Product,
  url: string,
  categoryName?: string,
): Record<string, unknown> {
  const prices = product.variantRows?.length
    ? product.variantRows.map((v) => variantPrice(product.price, v))
    : [product.price];
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const terms = {
    priceCurrency: "BDT",
    availability: `https://schema.org/${product.inStock ? "InStock" : "OutOfStock"}`,
    itemCondition: SCHEMA_CONDITION[product.condition] ?? SCHEMA_CONDITION.new,
    url,
    ...(product.storeName ? { seller: { "@type": "Organization", name: product.storeName } } : {}),
  };
  const description = plainText(product.description).slice(0, 5000);
  const image = publicImage(product.image);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    ...(description ? { description } : {}),
    ...(image ? { image: [image] } : {}),
    ...(categoryName ? { category: categoryName } : {}),
    offers:
      low === high
        ? { "@type": "Offer", price: low, ...terms }
        : {
            "@type": "AggregateOffer",
            lowPrice: low,
            highPrice: high,
            offerCount: prices.length,
            ...terms,
          },
    ...(product.reviewCount > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Math.round(product.rating * 10) / 10,
            reviewCount: product.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

/** head() of a listing page whose listing could not be loaded (a network error). */
export const PRODUCT_FALLBACK_HEAD: PageHead = {
  meta: [
    { title: "Product Details — CampusCart" },
    {
      name: "description",
      content: "View campus seller products and verified purchase reviews on CampusCart.",
    },
  ],
};

/**
 * head() of a seller's listing page. `product` is null when the listing is unavailable
 * (kept out of search results) and undefined when it could not be loaded: then the
 * address may well be fine, so the page stays indexable with a general description.
 */
export function liveProductHead(
  product: Product | null | undefined,
  categoryName?: string,
): PageHead {
  if (product === null) return { meta: [{ title: "Product unavailable — CampusCart" }, NOINDEX] };
  if (!product) return PRODUCT_FALLBACK_HEAD;
  const site = `${marketplaceName(product.universitySlug ?? DEFAULT_MARKETPLACE)} CampusCart`;
  const title = `${product.name} — ${site}`;
  const url = absoluteUrl(`/products/${product.slug}`);
  const description =
    metaDescription(product.description) ||
    `${product.name}, sold by ${product.storeName ?? "a verified student store"} on ${site}.`;
  const image = publicImage(product.image);
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: url },
      ...(image ? [{ property: "og:image", content: image }] : []),
      { name: "twitter:card", content: image ? "summary_large_image" : "summary" },
      jsonLd(productJsonLd(product, url, categoryName)),
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

/**
 * head() of a seller's store page: null when the store isn't open (kept out of search
 * results), undefined when it could not be loaded.
 */
export function liveStoreHead(store: PublicStoreSummary | null | undefined): PageHead {
  if (store === null) return { meta: [{ title: "Store unavailable — CampusCart" }, NOINDEX] };
  if (!store)
    return {
      meta: [
        { title: "Campus store — CampusCart" },
        { name: "description", content: "A verified student store on CampusCart." },
      ],
    };
  const site = `${marketplaceName(store.university_slug)} CampusCart`;
  const title = `${store.name} — ${site}`;
  const path = `/stores/${store.id}`;
  const description =
    metaDescription(store.description) || `${store.name}, a verified student store on ${site}.`;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:url", content: absoluteUrl(path) },
    ],
    links: [canonical(path)],
  };
}
