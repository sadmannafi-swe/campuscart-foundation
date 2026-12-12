import type { PublicStoreSummary } from "@shared/types";
import { variantPrice } from "@shared/variants";
import {
  productJsonLd as sharedProductJsonLd,
  productSeo,
  storeSeo,
  UNAVAILABLE_PRODUCT_SEO,
  UNAVAILABLE_STORE_SEO,
  type ProductSeoInput,
} from "@shared/seo";
import { storeCategoryLabel } from "@shared/universities";
import { pageHead, type PageHead } from "@/lib/seo";
import type { Product } from "@/lib/types";

// The heads of seller listings and stores. Their pages' loaders build them, so this code
// (and what it imports) loads with those pages, not with the app. The tags themselves
// come from shared/seo.ts, which the API also writes into these pages' HTML.

/** What shared/seo.ts needs to know about a listing, from the app's Product. */
export function productSeoInput(product: Product): ProductSeoInput {
  const prices = product.variantRows?.length
    ? product.variantRows.map((v) => variantPrice(product.price, v))
    : [product.price];
  return {
    name: product.name,
    slug: product.slug,
    description: product.description,
    prices,
    inStock: product.inStock,
    condition: product.condition,
    categorySlug: product.categorySlug,
    categoryOther: product.categoryOther,
    storeName: product.storeName,
    storeId: product.storeId,
    universitySlug: product.universitySlug,
    image: product.imagePath ?? product.image,
    rating: product.rating,
    reviewCount: product.reviewCount,
  };
}

/** schema.org Product for a listing (Google's product results). */
export const productJsonLd = (product: Product) => sharedProductJsonLd(productSeoInput(product));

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
export function liveProductHead(product: Product | null | undefined): PageHead {
  if (product === null) return pageHead(UNAVAILABLE_PRODUCT_SEO);
  if (!product) return PRODUCT_FALLBACK_HEAD;
  return pageHead(productSeo(productSeoInput(product)));
}

/**
 * head() of a seller's store page: null when the store isn't open (kept out of search
 * results), undefined when it could not be loaded.
 */
export function liveStoreHead(store: PublicStoreSummary | null | undefined): PageHead {
  if (store === null) return pageHead(UNAVAILABLE_STORE_SEO);
  if (!store)
    return {
      meta: [
        { title: "Campus store — CampusCart" },
        { name: "description", content: "A verified student store on CampusCart." },
      ],
    };
  return pageHead(
    storeSeo({
      id: store.id,
      name: store.name,
      description: store.description,
      categoryLabel: storeCategoryLabel(store),
      universitySlug: store.university_slug,
      logo: store.logo_path,
      productCount: store.product_count,
    }),
  );
}
