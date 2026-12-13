import type { ProductVariant as LiveVariant, SizeChart, VariantDimension } from "@shared/variants";
/**
 * Domain types for DIU CampusCart.
 * Buyer-facing product/store shapes; live API data is mapped into them,
 * so UI components never need to change when real data arrives.
 */

export type StoreStatus = "open" | "closed" | "busy";

export interface Category {
  id: string;
  slug: string;
  name: string;
  icon: string;
  productCount: number;
}

export interface Store {
  id: string;
  slug: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  description: string;
  rating: number;
  reviewCount: number;
  productCount: number;
  status: StoreStatus;
  location: string;
  responseTime: string;
  joinedAt: string;
  verified: boolean;
  featured: boolean;
  accentFrom: string;
  accentTo: string;
  initials: string;
  /** Store logo (live stores only). */
  logoUrl?: string | null;
}

export interface ProductVariant {
  id: string;
  label: string;
  options: string[];
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  categorySlug: string;
  /** Live listings in "Others": the seller's own category name. */
  categoryOther?: string | undefined;
  /** Subcategory / item type slugs (Home & Living). */
  subcategory?: string | undefined;
  itemType?: string | undefined;
  storeId: string;
  /** live listings carry their own store name (seeded catalogue looks it up) */
  storeName?: string | undefined;
  /** live listings carry a photo URL; seeded catalogue uses gradient art */
  image?: string | undefined;
  /** storage path of the live listing photo (for re-signing) */
  imagePath?: string | undefined;
  /** live listings: every photo, original addresses, in the seller's order */
  images?: string[] | undefined;
  /** live listings: owning seller + university marketplace */
  sellerId?: string | undefined;
  universitySlug?: string | undefined;
  /** university marketplace this live listing is featured in (admin-set) */
  featuredIn?: string | undefined;
  /** true for real seller listings that can be ordered */
  live?: boolean | undefined;
  price: number;
  originalPrice?: number | undefined;
  rating: number;
  reviewCount: number;
  inStock: boolean;
  condition: "new" | "like-new" | "used";
  description: string;
  highlights: string[];
  variants?: ProductVariant[] | undefined;
  /** Live listings: option dimensions + sellable variants with their own price/stock. */
  variantOptions?: VariantDimension[] | undefined;
  variantRows?: LiveVariant[] | undefined;
  sizeChart?: SizeChart | null | undefined;
  /** Live listings: the store's WhatsApp digits after +880 (when set). */
  storeWhatsapp?: string | null | undefined;
  tags: Array<"featured" | "trending" | "new" | "offer">;
  /** Seller listings: when it was first published (server time); drives the "New" badge. */
  createdAt?: string | undefined;
  accentFrom: string;
  accentTo: string;
}

export interface Review {
  id: string;
  productId: string;
  author: string;
  rating: number;
  title: string;
  body: string;
  date: string;
  verifiedPurchase: boolean;
}
