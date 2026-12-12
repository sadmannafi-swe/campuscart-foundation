import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { PublicProduct, PublicStoreSummary } from "@shared/types";
import { liveProductFromApi } from "@/lib/liveCatalog";
import { liveProductHead, liveStoreHead, productJsonLd } from "@/lib/listingSeo";
import {
  HOME_DESCRIPTION,
  HOME_HEADING,
  HOME_TITLE,
  homeHead,
  metaDescription,
  SITE_ORIGIN,
  type PageHead,
} from "@/lib/seo";

const row = (over: Partial<PublicProduct> = {}): PublicProduct => ({
  id: "11111111-2222-4333-8444-555555555555",
  store_id: "22222222-2222-4333-8444-555555555555",
  university_slug: "diu",
  name: "Pro Calculus Notes",
  category: "books",
  price: 450,
  original_price: null,
  condition: "used",
  description: "Handwritten notes for MAT101.\n\nAll chapters, clean copies.",
  images: ["https://res.cloudinary.com/demo/image/upload/v1/cc/u1/notes.jpg"],
  in_stock: true,
  is_active: true,
  featured_university_slug: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  store_name: "Nafi's Notes",
  seller_id: "sel",
  rating: 0,
  review_count: 0,
  ...over,
});

const store = (over: Partial<PublicStoreSummary> = {}): PublicStoreSummary =>
  ({
    id: "22222222-2222-4333-8444-555555555555",
    name: "Nafi's Notes",
    category: "Books",
    description: "Lecture notes and used textbooks for first-year courses.",
    university_slug: "diu",
    logo_path: null,
    contact_number: "",
    ...over,
  }) as PublicStoreSummary;

/** The tags a head() gives, by kind. */
function tags(head: PageHead) {
  const meta = head.meta as Record<string, unknown>[];
  const byKey = (key: string) =>
    meta.find((m) => m["name"] === key || m["property"] === key)?.["content"] as string | undefined;
  return {
    title: meta.find((m) => "title" in m)?.["title"] as string | undefined,
    description: byKey("description"),
    robots: byKey("robots"),
    ogUrl: byKey("og:url"),
    ogImage: byKey("og:image"),
    jsonLd: meta.find((m) => "script:ld+json" in m)?.["script:ld+json"] as
      | Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
      | undefined,
    canonical: head.links?.find((l) => l.rel === "canonical")?.href,
  };
}

describe("meta descriptions", () => {
  it("collapses whitespace and keeps short text whole", () => {
    expect(metaDescription("  Two\n\nlines \t here ")).toBe("Two lines here");
  });

  it("cuts long text between words, within the limit", () => {
    const text = "Notes ".repeat(40) + "end.";
    const out = metaDescription(text, 160);
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith("Notes…")).toBe(true);
    expect(metaDescription("word, ".repeat(40), 50)).toMatch(/word…$/);
    // One very long word is cut where it has to be.
    expect(metaDescription("x".repeat(300), 160)).toHaveLength(160);
  });
});

describe("home page head", () => {
  const t = tags(homeHead());

  it("names the marketplace in a title and description of search-result length", () => {
    expect(t.title).toBe(HOME_TITLE);
    expect(HOME_TITLE.length).toBeLessThanOrEqual(60);
    expect(HOME_DESCRIPTION.length).toBeLessThanOrEqual(160);
    for (const phrase of [
      "CampusCart",
      "DIU marketplace",
      "Daffodil International University",
      "buy and sell",
    ])
      expect(HOME_DESCRIPTION).toContain(phrase);
    // No keyword stuffing: the brand once in the title, at most once in the description.
    expect(HOME_TITLE.match(/CampusCart/g)).toHaveLength(1);
    expect(HOME_DESCRIPTION.match(/CampusCart/g)).toHaveLength(1);
    expect(HOME_HEADING).toContain("Daffodil International University");
  });

  it("is the site's root, with the site's name and logo as structured data", () => {
    // Google shows a site name only for a home page at the root of the domain.
    expect(t.canonical).toBe(`${SITE_ORIGIN}/`);
    expect(HOME_TITLE.startsWith("CampusCart")).toBe(true);
    expect(t.robots).toBeUndefined();
    const [website, org] = t.jsonLd!["@graph"];
    expect(website).toMatchObject({
      "@type": "WebSite",
      name: "CampusCart",
      url: `${SITE_ORIGIN}/`,
    });
    expect(website.alternateName).toContain("DIU CampusCart");
    expect(org["@type"]).toBe("Organization");
    expect(existsSync("public" + new URL(org.logo).pathname)).toBe(true);
  });
});

describe("seller listing head", () => {
  it("uses the listing's own name, description and address", () => {
    const product = liveProductFromApi(row());
    const t = tags(liveProductHead(product));
    expect(t.title).toBe("Pro Calculus Notes Price in Bangladesh | DIU CampusCart");
    expect(t.description).toBe(
      "Pro Calculus Notes: ৳450, used, sold by Nafi's Notes on DIU CampusCart, the DIU student marketplace. Handwritten notes for MAT101. All chapters, clean copies.",
    );
    expect(t.description!.length).toBeLessThanOrEqual(160);
    expect(t.canonical).toBe(`${SITE_ORIGIN}/products/${product.slug}`);
    expect(t.ogUrl).toBe(t.canonical);
    expect(t.ogImage).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_limit,w_1200,q_auto/v1/cc/u1/notes.jpg",
    );
    expect(t.robots).toBeUndefined();
  });

  it("describes a listing without a description by its store", () => {
    const t = tags(liveProductHead(liveProductFromApi(row({ description: "  " }))));
    expect(t.description).toBe(
      "Pro Calculus Notes: ৳450, used, sold by Nafi's Notes on DIU CampusCart, the DIU student marketplace.",
    );
  });

  it("keeps an unavailable listing out of search results, not one that failed to load", () => {
    const gone = tags(liveProductHead(null));
    expect(gone.robots).toBe("noindex");
    expect(gone.canonical).toBeUndefined();
    expect(gone.jsonLd).toBeUndefined();
    const failed = tags(liveProductHead(undefined));
    expect(failed.robots).toBeUndefined();
    expect(failed.canonical).toBeUndefined();
    expect(failed.title).toBe("Product Details — CampusCart");
  });

  it("describes the offer in taka, with stock, condition and seller", () => {
    const product = liveProductFromApi(row());
    const ld = tags(liveProductHead(product)).jsonLd!;
    expect(ld).toMatchObject({
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Pro Calculus Notes",
      category: "books",
      image: [
        "https://res.cloudinary.com/demo/image/upload/c_limit,w_1200,q_auto/v1/cc/u1/notes.jpg",
      ],
      offers: {
        "@type": "Offer",
        price: 450,
        priceCurrency: "BDT",
        availability: "https://schema.org/InStock",
        itemCondition: "https://schema.org/UsedCondition",
        url: `${SITE_ORIGIN}/products/${product.slug}`,
        seller: { "@type": "Organization", name: "Nafi's Notes" },
      },
    });
    expect(ld).not.toHaveProperty("aggregateRating");
    const sold = productJsonLd(liveProductFromApi(row({ in_stock: false, condition: "new" })));
    expect(sold["offers"]).toMatchObject({
      availability: "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/NewCondition",
    });
  });

  it("rates a listing only once it has reviews", () => {
    const ld = productJsonLd(liveProductFromApi(row({ rating: 4.666, review_count: 3 })));
    expect(ld["aggregateRating"]).toEqual({
      "@type": "AggregateRating",
      ratingValue: 4.7,
      reviewCount: 3,
      bestRating: 5,
      worstRating: 1,
    });
  });

  it("gives a price range when variants cost different amounts", () => {
    const variants = [
      { id: "a", options: { Size: "S" }, price: null, stock: 2 },
      { id: "b", options: { Size: "L" }, price: 600, stock: 1 },
    ];
    const product = liveProductFromApi(
      row({ variant_options: [{ name: "Size", values: ["S", "L"] }], variants } as never),
    );
    expect(productJsonLd(product)["offers"]).toMatchObject({
      "@type": "AggregateOffer",
      lowPrice: 450,
      highPrice: 600,
      offerCount: 2,
      priceCurrency: "BDT",
    });
    // Same price for every variant: a single offer.
    const same = liveProductFromApi(
      row({
        variant_options: [{ name: "Size", values: ["S", "L"] }],
        variants: variants.map((v) => ({ ...v, price: null })),
      } as never),
    );
    expect(productJsonLd(same)["offers"]).toMatchObject({ "@type": "Offer", price: 450 });
  });

  it("gives search engines only images they can fetch", () => {
    const local = { ...liveProductFromApi(row()), image: "/uploads/x.jpg", imagePath: undefined };
    expect(productJsonLd(local)["image"]).toEqual([`${SITE_ORIGIN}/uploads/x.jpg`]);
    for (const image of [undefined, "data:image/png;base64,AAAA", "//cdn.example/x.jpg"]) {
      const p = { ...liveProductFromApi(row()), image, imagePath: undefined };
      expect(productJsonLd(p)).not.toHaveProperty("image");
      expect(tags(liveProductHead(p)).ogImage).toBeUndefined();
    }
  });
});

describe("seller store head", () => {
  it("uses the store's own name, description and address", () => {
    const t = tags(liveStoreHead(store()));
    expect(t.title).toBe("Nafi's Notes — Books Store | DIU CampusCart");
    expect(t.description).toBe(
      "Nafi's Notes — Books store at DIU. Lecture notes and used textbooks for first-year courses.",
    );
    expect(t.canonical).toBe(`${SITE_ORIGIN}/stores/${store().id}`);
    expect(t.robots).toBeUndefined();
    expect(tags(liveStoreHead(store({ description: "" }))).description).toBe(
      "Nafi's Notes — a verified Books student store at Daffodil International University on CampusCart.",
    );
  });

  it("keeps a closed store out of search results, not one that failed to load", () => {
    expect(tags(liveStoreHead(null)).robots).toBe("noindex");
    const failed = tags(liveStoreHead(undefined));
    expect(failed.robots).toBeUndefined();
    expect(failed.canonical).toBeUndefined();
  });
});
