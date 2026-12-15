/**
 * What search engines and link previews read about each public page: title, description,
 * canonical address, image, indexing and structured data (JSON-LD).
 *
 * One source for both sides: the API writes these into the HTML it serves for listing and
 * store pages (server/routes/seoPages.ts), the build writes them into the HTML of the
 * fixed public pages (vite.config.ts), and the app renders the same tags once it runs
 * (src/lib/seo.ts, src/lib/listingSeo.ts). Only public facts go in: never a seller's
 * phone, e-mail or student ID, and never ratings that don't come from real reviews.
 */
import {
  OTHER_PRODUCT_CATEGORY,
  PRODUCT_CATEGORY_NAMES,
  productCategoryLabel,
  productCategoryName,
} from "./catalog";
import {
  cloudSrcSet,
  cloudThumb,
  PRODUCT_PHOTO_FALLBACK,
  PRODUCT_PHOTO_SIZES,
  PRODUCT_PHOTO_WIDTHS,
} from "./images";
import { DEFAULT_MARKETPLACE, SITE_ORIGIN } from "./site";
import { UNIVERSITIES, universityBySlug, type University } from "./universities";

export const BRAND = "CampusCart";
/** The image link previews show when a page has none of its own (public/og-image.jpg). */
export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og-image.jpg`;
/** The marketplaces that are open today (src/data/campuses.ts marks the same one live). */
export const LIVE_UNIVERSITIES: readonly string[] = [DEFAULT_MARKETPLACE];

/** A page's search and sharing details. */
export interface PageSeo {
  title: string;
  description: string;
  /** The page's one public address (a path on SITE_ORIGIN), or null for none. */
  path: string | null;
  /** Absolute image address for link previews; DEFAULT_OG_IMAGE when absent. */
  image?: string | undefined;
  /** Kept out of search results (links are still followed). */
  noindex?: boolean;
  ogType?: "website" | "product";
  jsonLd?: Record<string, unknown>[];
  /**
   * The page's main photo, fetched with the HTML instead of after the app starts. Must
   * name the same files as the page's <img> (src, srcset, sizes) or it's downloaded twice.
   */
  preloadImage?: { src: string; srcSet?: string; sizes?: string } | undefined;
}

/** The public address of a path on this site. */
export const absoluteUrl = (path: string) => `${SITE_ORIGIN}${path}`;

/** Whitespace collapsed to single spaces, trimmed. */
export const plainText = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Text for a meta description: whitespace collapsed, at most `max` characters. Longer
 * text is cut between words and ends with "…".
 */
export function metaDescription(text: string, max = 160): string {
  const flat = plainText(text);
  if (flat.length <= max) return flat;
  const room = flat.slice(0, max - 1);
  const space = room.lastIndexOf(" ");
  const words = space >= max / 2 ? room.slice(0, space) : room;
  return `${words.replace(/[\s.,;:!?—–-]+$/, "")}…`;
}

/** Taka as people write it: "৳1,250". */
export const taka = (amount: number) =>
  `৳${Math.round(amount).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

/** An image address search engines can fetch: absolute http(s), or a path on this site. */
export function publicImage(src: string | null | undefined, width = 1200): string | undefined {
  if (!src) return undefined;
  if (src.startsWith("/") && !src.startsWith("//")) return absoluteUrl(src);
  if (!/^https?:\/\//.test(src)) return undefined;
  // Cloudinary: a resized, compressed copy instead of the original upload.
  return src.includes("/image/upload/")
    ? src.replace("/image/upload/", `/image/upload/c_limit,w_${width},q_auto/`)
    : src;
}

const university = (slug: string | null | undefined): University =>
  universityBySlug(slug ?? DEFAULT_MARKETPLACE) ?? universityBySlug(DEFAULT_MARKETPLACE)!;

/** "DIU CampusCart": a marketplace's name. */
export const marketplaceTitle = (slug?: string | null) => `${university(slug).short_name} ${BRAND}`;

/** schema.org BreadcrumbList: the trail from the home page to this page. */
export function breadcrumbJsonLd(trail: { name: string; path: string }[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((step, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: step.name,
      item: absoluteUrl(step.path),
    })),
  };
}

const HOME_CRUMB = { name: "Home", path: "/" };

// ---- Home ------------------------------------------------------------------------

export const HOME_TITLE = "CampusCart — DIU Marketplace to Buy, Sell and Shop at DIU";
export const HOME_DESCRIPTION =
  "CampusCart is the DIU marketplace and online shop for Daffodil International University students: buy and sell books, gadgets, used items and more.";

/**
 * The site's name and owner, on the home page. Google takes a site's name from the home
 * page (WebSite) and the organisation behind it (Organization).
 */
export function homeJsonLd(logoPath: string): Record<string, unknown> {
  const site = `${SITE_ORIGIN}/`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${site}#website`,
        name: BRAND,
        // The names people search for: the brand alone, with the university, and the
        // country.
        alternateName: ["CampusCart DIU", "DIU CampusCart", "CampusCart BD"],
        url: site,
        inLanguage: "en-BD",
        publisher: { "@id": `${site}#organization` },
        // The site's own search (the products page reads ?q=).
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${SITE_ORIGIN}/products?q={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "Organization",
        "@id": `${site}#organization`,
        name: BRAND,
        alternateName: ["CampusCart DIU", "DIU CampusCart"],
        url: site,
        logo: absoluteUrl(logoPath),
        description:
          "CampusCart is the student marketplace of Daffodil International University (DIU) in Bangladesh, where verified students buy, sell and shop on campus.",
        areaServed: { "@type": "Country", name: "Bangladesh" },
      },
    ],
  };
}

export function homeSeo(logoPath: string): PageSeo {
  return {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    path: "/",
    jsonLd: [homeJsonLd(logoPath)],
  };
}

// ---- Fixed public pages ----------------------------------------------------------

/**
 * The fixed pages search engines should find, by path. The build writes each one's HTML
 * with these tags, the app renders the same, and the sitemap lists them.
 */
export const STATIC_SEO: Readonly<Record<string, PageSeo>> = {
  "/products": {
    title: "All Products — Prices in Bangladesh | DIU CampusCart",
    description:
      "Browse products from verified DIU student stores with prices in taka: electronics, textbooks, stationery, campus fashion, hostel essentials and more.",
    path: "/products",
  },
  "/stores": {
    title: "Student Stores at DIU | CampusCart",
    description:
      "Verified student-run stores at Daffodil International University. Browse each store's products, prices and reviews from real buyers on CampusCart.",
    path: "/stores",
  },
  "/categories": {
    title: "Shop by Category | DIU CampusCart",
    description:
      "Shop DIU student stores by category: textbooks and notes, electronics, stationery, campus fashion, food, hostel essentials, sports and student services.",
    path: "/categories",
  },
  "/offers": {
    title: "Offers and Discounts from DIU Student Stores | CampusCart",
    description:
      "Listings that DIU student stores have reduced from their earlier price, with the old and new price in taka.",
    path: "/offers",
  },
  "/new-arrivals": {
    title: "New Arrivals | DIU CampusCart",
    description:
      "The latest products listed by verified student stores at Daffodil International University on CampusCart.",
    path: "/new-arrivals",
  },
  "/about": {
    title: "About CampusCart — University Marketplace in Bangladesh",
    description:
      "CampusCart is a university marketplace in Bangladesh: verified student stores, used items, rooms near campus and blood donors, starting at DIU.",
    path: "/about",
  },
  "/sell": {
    title: "Sell on CampusCart — Open a Student Store at DIU",
    description:
      "DIU students can open a verified store on CampusCart, list products with prices in taka and sell to students on campus.",
    path: "/sell",
  },
  "/preowned": {
    title: "Used and Second-Hand Items at DIU — Pre-Owned | CampusCart",
    description:
      "Second-hand books, laptops, calculators and more from DIU students, with condition and price in taka. Buy used items on campus with CampusCart Pre-Owned.",
    path: "/preowned",
  },
  "/basha": {
    title: "BashaLagbe — Rooms, Flats and Roommates near DIU | CampusCart",
    description:
      "Find single rooms, shared rooms, flats and roommates near Daffodil International University, listed by students, with monthly rent in taka.",
    path: "/basha",
  },
  "/blood": {
    title: "Blood Donation at DIU — Donors and Requests | CampusCart",
    description:
      "Find student blood donors and post blood requests in the DIU community. Donors decide what they share. In an emergency, also contact a hospital or blood bank.",
    path: "/blood",
  },
  "/universities": {
    title: "Universities on CampusCart — DIU, NSU, BRAC, DU, EWU",
    description:
      "CampusCart is open at Daffodil International University (DIU). Marketplaces for NSU, BRAC University, University of Dhaka and East West University are planned.",
    path: "/universities",
  },
  "/help": {
    title: "Help and Contact | DIU CampusCart",
    description:
      "How to order, pay sellers by cash, bKash or Nagad, report a problem, open a student store and contact CampusCart support.",
    path: "/help",
  },
  "/seller-rules": {
    title: "Seller Rules — Selling on DIU CampusCart",
    description:
      "Who can open a store on CampusCart, listing rules, items you can't sell, orders and delivery, the monthly platform fee and how reports are handled.",
    path: "/seller-rules",
  },
  "/privacy": {
    title: "Privacy Policy | DIU CampusCart",
    description:
      "What CampusCart collects, why, who can see it, the services we use, cookies, and how to delete your account.",
    path: "/privacy",
  },
  "/terms": {
    title: "Terms of Use | DIU CampusCart",
    description:
      "The rules for using CampusCart, the DIU student marketplace: accounts, buying, selling, community listings and what is not allowed.",
    path: "/terms",
  },
};

// ---- Universities ----------------------------------------------------------------

/** The university's own page. Universities that aren't open yet stay out of the index. */
export function universitySeo(slug: string): PageSeo | null {
  const u = universityBySlug(slug);
  if (!u) return null;
  const path = `/universities/${u.slug}`;
  const live = LIVE_UNIVERSITIES.includes(u.slug);
  const crumbs = breadcrumbJsonLd([
    HOME_CRUMB,
    { name: "Universities", path: "/universities" },
    { name: u.short_name, path },
  ]);
  if (!live)
    return {
      title: `${u.short_name} CampusCart — Coming Soon | ${u.name}`,
      description: `The ${u.name} (${u.short_name}) marketplace on CampusCart is not open yet. CampusCart is open today at Daffodil International University.`,
      path,
      noindex: true,
      jsonLd: [crumbs],
    };
  return {
    title: `${u.short_name} Marketplace — Buy and Sell at ${u.short_name} | CampusCart`,
    description: `The ${u.name} (${u.short_name}) student marketplace: verified student stores, used items, rooms near campus and blood donors.`,
    path,
    jsonLd: [crumbs],
  };
}

/** Every university's slug, in the order the site lists them. */
export const UNIVERSITIES_FOR_SEO: readonly string[] = [...UNIVERSITIES]
  .sort((a, b) => a.sort_order - b.sort_order)
  .map((u) => u.slug);

// ---- Categories ------------------------------------------------------------------

/**
 * What each marketplace category holds, in a sentence: shown above the category's
 * listings and used as its description. Written to describe, not to repeat keywords.
 */
export const CATEGORY_INTROS: Readonly<Record<string, string>> = {
  textbooks:
    "Course textbooks, lecture notes, guides and printed materials from DIU students and student stores.",
  electronics:
    "Laptops, phones, calculators, headphones, chargers and other gadgets sold by DIU student stores, with prices in taka.",
  stationery: "Pens, notebooks, files, drawing tools and other class supplies for DIU students.",
  fashion:
    "Shirts, t-shirts, hoodies, bags and accessories from student-run fashion stores at DIU.",
  food: "Snacks, home-made food and drinks from student sellers on campus.",
  hostel: "Bedding, kitchenware, storage and everyday essentials for hostel and mess life.",
  sports: "Sports gear, gym and fitness equipment and jerseys from DIU student stores.",
  services: "Printing, design, tutoring and other services offered by DIU students.",
  "home-living":
    "Bedding, mattresses, curtains, kitchen and dining, storage, lighting and home decor from student stores.",
  [OTHER_PRODUCT_CATEGORY]: "Products that don't fit the other categories.",
};

/** The category page: /products?category=<slug>. Null for a slug that isn't listed. */
export function categorySeo(slug: string): PageSeo | null {
  const name = productCategoryName(slug);
  if (!name) return null;
  const path = `/products?category=${encodeURIComponent(slug)}`;
  return {
    title: `${name} — Prices in Bangladesh | DIU CampusCart`,
    description: metaDescription(
      `${CATEGORY_INTROS[slug] ?? name} Buy on campus at Daffodil International University.`,
    ),
    path,
    jsonLd: [
      breadcrumbJsonLd([HOME_CRUMB, { name: "Categories", path: "/categories" }, { name, path }]),
    ],
  };
}

/** Category slugs with a page of their own. */
export const categorySlugs = () => Object.keys(PRODUCT_CATEGORY_NAMES);

// ---- Marketplace listings --------------------------------------------------------

/** What a listing's page needs: the same facts the app and the API both have. */
export interface ProductSeoInput {
  name: string;
  /** The listing's link slug (shared/catalog.ts productSlug). */
  slug: string;
  description: string;
  /** Every price the listing sells at (one per variant, or just its price). */
  prices: number[];
  inStock: boolean;
  /** "new", "like-new" or "used". */
  condition: string;
  categorySlug: string;
  categoryOther?: string | null | undefined;
  storeName?: string | null | undefined;
  storeId?: string | null | undefined;
  universitySlug?: string | null | undefined;
  /** The listing's first photo (any address publicImage accepts). */
  image?: string | null | undefined;
  images?: string[] | undefined;
  /** From real buyer reviews only. */
  rating: number;
  reviewCount: number;
}

const ITEM_CONDITION: Record<string, string> = {
  new: "https://schema.org/NewCondition",
  "like-new": "https://schema.org/UsedCondition",
  used: "https://schema.org/UsedCondition",
  good: "https://schema.org/UsedCondition",
  fair: "https://schema.org/UsedCondition",
};

const CONDITION_LABEL: Record<string, string> = {
  new: "New",
  "like-new": "Like new",
  used: "Used",
  good: "Used, good",
  fair: "Used, fair",
};

/**
 * schema.org Product for a listing (Google's product results). Prices in taka; a listing
 * whose variants cost different amounts gets a price range. A rating only once real
 * buyers have reviewed it.
 */
export function productJsonLd(p: ProductSeoInput): Record<string, unknown> {
  const url = absoluteUrl(`/products/${p.slug}`);
  const prices = p.prices.length ? p.prices : [0];
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const terms = {
    priceCurrency: "BDT",
    availability: `https://schema.org/${p.inStock ? "InStock" : "OutOfStock"}`,
    itemCondition: ITEM_CONDITION[p.condition] ?? ITEM_CONDITION["new"],
    url,
    ...(p.storeName ? { seller: { "@type": "Organization", name: p.storeName } } : {}),
  };
  const description = plainText(p.description).slice(0, 5000);
  const images = (p.images?.length ? p.images : p.image ? [p.image] : [])
    .map((src) => publicImage(src))
    .filter((src): src is string => !!src)
    .slice(0, 6);
  const category = productCategoryLabel(p.categorySlug, p.categoryOther);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.name,
    url,
    ...(description ? { description } : {}),
    ...(images.length ? { image: images } : {}),
    ...(category ? { category } : {}),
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
    ...(p.reviewCount > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Math.round(p.rating * 10) / 10,
            reviewCount: p.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

/** A listing's page. */
export function productSeo(p: ProductSeoInput): PageSeo {
  const site = marketplaceTitle(p.universitySlug);
  const u = university(p.universitySlug);
  const path = `/products/${p.slug}`;
  const low = Math.min(...(p.prices.length ? p.prices : [0]));
  const condition = CONDITION_LABEL[p.condition];
  const facts = [
    `${p.name}: ${p.prices.length > 1 ? "from " : ""}${taka(low)}`,
    condition ? `${condition.toLowerCase()}` : "",
    p.storeName ? `sold by ${p.storeName}` : "",
  ]
    .filter(Boolean)
    .join(", ");
  const description = metaDescription(
    `${facts} on ${site}, the ${u.short_name} student marketplace. ${plainText(p.description)}`,
  );
  const category = productCategoryLabel(p.categorySlug, p.categoryOther);
  const categoryPath = productCategoryName(p.categorySlug)
    ? `/products?category=${encodeURIComponent(p.categorySlug)}`
    : "/products";
  return {
    title: `${p.name} Price in Bangladesh | ${site}`,
    description,
    path,
    image: publicImage(p.images?.[0] ?? p.image),
    preloadImage: productPhotoPreload(p.images?.[0] ?? p.image),
    ogType: "product",
    jsonLd: [
      productJsonLd(p),
      breadcrumbJsonLd([
        HOME_CRUMB,
        { name: category || "Products", path: categoryPath },
        { name: p.name, path },
      ]),
    ],
  };
}

/** The preload for a product page's main photo: Cloudinary uploads only. */
function productPhotoPreload(src: string | null | undefined): PageSeo["preloadImage"] {
  const srcSet = cloudSrcSet(src, PRODUCT_PHOTO_WIDTHS);
  if (!src || !srcSet) return undefined;
  return {
    src: cloudThumb(src, PRODUCT_PHOTO_FALLBACK),
    srcSet,
    sizes: PRODUCT_PHOTO_SIZES,
  };
}

/** A listing that isn't for sale (removed, hidden, or never existed). */
export const UNAVAILABLE_PRODUCT_SEO: PageSeo = {
  title: "Product unavailable — CampusCart",
  description: "This listing is no longer available on CampusCart.",
  path: null,
  noindex: true,
};

// ---- Stores ----------------------------------------------------------------------

export interface StoreSeoInput {
  id: string;
  name: string;
  description: string;
  /** The category as buyers read it. */
  categoryLabel: string;
  universitySlug: string;
  logo?: string | null | undefined;
  productCount?: number | undefined;
}

export function storeSeo(s: StoreSeoInput): PageSeo {
  const site = marketplaceTitle(s.universitySlug);
  const u = university(s.universitySlug);
  const path = `/stores/${s.id}`;
  const count =
    s.productCount && s.productCount > 0
      ? ` ${s.productCount} product${s.productCount === 1 ? "" : "s"} listed.`
      : "";
  const description = metaDescription(
    plainText(s.description)
      ? `${s.name} — ${s.categoryLabel} store at ${u.short_name}.${count} ${plainText(s.description)}`
      : `${s.name} — a verified ${s.categoryLabel} student store at ${u.name} on ${BRAND}.${count}`,
  );
  return {
    title: `${s.name} — ${s.categoryLabel} Store | ${site}`,
    description,
    path,
    image: publicImage(s.logo, 600),
    jsonLd: [
      breadcrumbJsonLd([HOME_CRUMB, { name: "Stores", path: "/stores" }, { name: s.name, path }]),
    ],
  };
}

export const UNAVAILABLE_STORE_SEO: PageSeo = {
  title: "Store unavailable — CampusCart",
  description: "This store is not open on CampusCart.",
  path: null,
  noindex: true,
};

// ---- Pre-Owned -------------------------------------------------------------------

export interface PreownedSeoInput {
  id: string;
  title: string;
  description: string;
  price: number;
  condition: string;
  categoryLabel: string;
  images: string[];
  location: string;
  sold: boolean;
  universitySlug: string;
}

/**
 * A used item. Its page stays out of the index once it has sold; the owner is a person,
 * so structured data names no seller.
 */
export function preownedSeo(l: PreownedSeoInput): PageSeo {
  const u = university(l.universitySlug);
  const path = `/preowned/${l.id}`;
  const condition = CONDITION_LABEL[l.condition] ?? "Used";
  const description = metaDescription(
    `Used ${l.title} for ${taka(l.price)} (${condition.toLowerCase()})${
      l.location ? `, ${plainText(l.location)}` : ""
    }, from a ${u.short_name} student on ${BRAND} Pre-Owned. ${plainText(l.description)}`,
  );
  const images = l.images
    .map((src) => publicImage(src))
    .filter((src): src is string => !!src)
    .slice(0, 6);
  return {
    title: `${l.title} (Used) — ${taka(l.price)} | ${u.short_name} Pre-Owned | ${BRAND}`,
    description,
    path,
    image: images[0],
    noindex: l.sold,
    ogType: "product",
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "Product",
        name: l.title,
        url: absoluteUrl(path),
        ...(plainText(l.description)
          ? { description: plainText(l.description).slice(0, 5000) }
          : {}),
        ...(images.length ? { image: images } : {}),
        category: l.categoryLabel,
        offers: {
          "@type": "Offer",
          price: l.price,
          priceCurrency: "BDT",
          itemCondition: "https://schema.org/UsedCondition",
          availability: `https://schema.org/${l.sold ? "SoldOut" : "InStock"}`,
          url: absoluteUrl(path),
        },
      },
      breadcrumbJsonLd([
        HOME_CRUMB,
        { name: "Pre-Owned", path: "/preowned" },
        { name: l.title, path },
      ]),
    ],
  };
}

export const UNAVAILABLE_LISTING_SEO: PageSeo = {
  title: "Listing unavailable — CampusCart",
  description: "This listing is no longer available on CampusCart.",
  path: null,
  noindex: true,
};

// ---- BashaLagbe ------------------------------------------------------------------

export interface BashaSeoInput {
  id: string;
  title: string;
  typeLabel: string;
  rent: number;
  /** The general area only: the street address is private unless the owner shares it. */
  area: string;
  description: string;
  images: string[];
  available: boolean;
  universitySlug: string;
}

/** A room or flat. Taken or withdrawn ones stay out of the index. */
export function bashaSeo(l: BashaSeoInput): PageSeo {
  const u = university(l.universitySlug);
  const path = `/basha/${l.id}`;
  const area = plainText(l.area);
  return {
    title: `${l.typeLabel} for Rent${area ? ` in ${area}` : ""} — ${taka(l.rent)}/month | BashaLagbe`,
    description: metaDescription(
      `${l.title}: ${l.typeLabel.toLowerCase()} for ${taka(l.rent)} a month${
        area ? ` in ${area}` : ""
      }, near ${u.name}. Listed by a student on BashaLagbe. ${plainText(l.description)}`,
    ),
    path,
    image: publicImage(l.images[0]),
    noindex: !l.available,
    jsonLd: [
      breadcrumbJsonLd([
        HOME_CRUMB,
        { name: "BashaLagbe", path: "/basha" },
        { name: l.title, path },
      ]),
    ],
  };
}

// ---- Rendering -------------------------------------------------------------------

const esc = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** JSON for inside <script>: nothing in a listing's text can end the element. */
export const scriptJson = (data: unknown) =>
  JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

/**
 * The page's tags for <head>. Each carries data-head-default, so the app drops it once it
 * renders its own tag of the same name (src/lib/headDefaults.ts).
 */
export function seoHeadTags(seo: PageSeo, mark = "data-head-default"): string {
  const image = seo.image ?? DEFAULT_OG_IMAGE;
  const url = seo.path ? absoluteUrl(seo.path) : null;
  const meta = (key: "name" | "property", name: string, content: string, attr = mark) =>
    `<meta ${key}="${name}" content="${esc(content)}" ${attr}>`;
  return [
    `<title ${mark}>${esc(seo.title)}</title>`,
    meta("name", "description", seo.description),
    ...(seo.noindex ? [meta("name", "robots", "noindex")] : []),
    ...(url ? [`<link rel="canonical" href="${esc(url)}" ${mark}>`] : []),
    meta("property", "og:site_name", BRAND),
    meta("property", "og:type", seo.ogType ?? "website"),
    meta("property", "og:title", seo.title),
    meta("property", "og:description", seo.description),
    ...(url ? [meta("property", "og:url", url)] : []),
    meta("property", "og:image", image),
    ...(seo.image
      ? []
      : [
          meta("property", "og:image:width", "1200", `${mark}="og:image"`),
          meta("property", "og:image:height", "630", `${mark}="og:image"`),
        ]),
    meta("property", "og:locale", "en_BD"),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", seo.title),
    meta("name", "twitter:description", seo.description),
    meta("name", "twitter:image", image),
    ...(seo.jsonLd ?? []).map(
      (data) => `<script type="application/ld+json" ${mark}>${scriptJson(data)}</script>`,
    ),
    ...(seo.preloadImage ? [preloadTag(seo.preloadImage, mark)] : []),
  ].join("");
}

function preloadTag(img: NonNullable<PageSeo["preloadImage"]>, mark: string): string {
  const attrs = [
    `rel="preload"`,
    `as="image"`,
    `href="${esc(img.src)}"`,
    ...(img.srcSet ? [`imagesrcset="${esc(img.srcSet)}"`] : []),
    ...(img.sizes ? [`imagesizes="${esc(img.sizes)}"`] : []),
    `fetchpriority="high"`,
  ];
  return `<link ${attrs.join(" ")} ${mark}>`;
}

/** Tags index.html marks as defaults (title, description, social tags). */
const DEFAULT_TAG = /<(title|meta|link)\b[^>]*\bdata-head-default\b[^>]*>(?:[^<]*<\/title>)?\s*/g;

/**
 * index.html with its default head tags replaced by the page's own. The rest of the
 * document (scripts, styles, #root) is untouched.
 */
export function withPageSeo(indexHtml: string, seo: PageSeo): string {
  if (!indexHtml.includes("</head>")) throw new Error("index.html has no </head>");
  const stripped = indexHtml.replace(DEFAULT_TAG, "");
  return stripped.replace("</head>", () => `${seoHeadTags(seo)}</head>`);
}
