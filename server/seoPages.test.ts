/**
 * Listing and store pages arrive with their own head tags and the right status
 * (server/routes/seoPages.ts), and carry nothing private.
 * Database tests run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";
import { productSlug } from "../shared/catalog";
import { PAGE_DATA_ID, type PageData } from "../shared/pageData";
import { SITE_ORIGIN } from "../shared/site";
import { scriptJson, withPageSeo } from "../shared/seo";
import {
  cloudSrcSet,
  cloudThumb,
  PRODUCT_PHOTO_FALLBACK,
  PRODUCT_PHOTO_SIZES,
  PRODUCT_PHOTO_WIDTHS,
} from "../shared/images";
import type { BashaDoc, PreOwnedDoc, ProductDoc, StoreDoc } from "./lib/db";
import { setSpaShell } from "./lib/spaShell";
import { SEO_MISSING_CACHE, SEO_PAGE_CACHE } from "./routes/seoPages";

const MONGO = process.env["TEST_MONGODB_URI"];

/** index.html as it ships, cut down: default head tags, the app's script, #root. */
const SHELL =
  '<!doctype html><html lang="en"><head><meta charset="utf-8" />' +
  "<title data-head-default>CampusCart</title>" +
  '<meta name="description" content="Default" data-head-default />' +
  '<meta property="og:title" content="Default" data-head-default />' +
  '<meta property="og:image:width" content="1200" data-head-default="og:image" />' +
  '<script type="module" src="/assets/index.js"></script>' +
  '</head><body><div id="root"></div></body></html>';

/** The parts of a page's HTML that search engines read. */
function head(html: string) {
  const metas = (key: string) =>
    [...html.matchAll(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`, "g"))].map(
      (m) => m[1]!.replace(/&amp;/g, "&").replace(/&quot;/g, '"'),
    );
  return {
    titles: [...html.matchAll(/<title[^>]*>([^<]*)<\/title>/g)].map((m) => m[1]),
    description: metas("description"),
    robots: metas("robots"),
    canonical: [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((m) => m[1]),
    jsonLd: [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([^<]*)<\/script>/g)].map(
      (m) => JSON.parse(m[1]!) as Record<string, unknown>,
    ),
  };
}

describe("page head in HTML", () => {
  it("replaces index.html's defaults and keeps the rest of the document", () => {
    const html = withPageSeo(SHELL, {
      title: 'Notes & "More"',
      description: "<b>bold</b>",
      path: "/products/notes-1a2b3c4d",
      jsonLd: [{ name: "</script><script>alert(1)</script>" }],
    });
    const h = head(html);
    expect(h.titles).toEqual(["Notes &amp; &quot;More&quot;"]);
    expect(h.description).toEqual(["&lt;b&gt;bold&lt;/b&gt;"]);
    expect(h.canonical).toEqual([`${SITE_ORIGIN}/products/notes-1a2b3c4d`]);
    expect(html).not.toContain("Default");
    expect(html).not.toContain("</script><script>alert");
    expect(h.jsonLd[0]!["name"]).toBe("</script><script>alert(1)</script>");
    expect(html).toContain('<script type="module" src="/assets/index.js"></script>');
    expect(html).toContain('<div id="root"></div>');
    expect(scriptJson(" <")).toBe('"\\u2028\\u003c"');
  });
});

describe.skipIf(!MONGO)("listing and store pages", () => {
  let client: MongoClient;
  let app: import("express").Express;
  const dbName = `cc_test_seo_pages_${Date.now()}`;
  const now = new Date("2026-11-20T08:00:00.000Z");

  const store = (over: Partial<StoreDoc> = {}): StoreDoc => ({
    _id: randomUUID(),
    seller_id: "seller-secret",
    user_id: "user-secret",
    university_slug: "diu",
    name: "Gadget Corner",
    description: "Calculators and chargers for DIU students.",
    category: "Electronics",
    contact_number: "01711111111",
    logo_path: null,
    status: "approved",
    rejection_reason: null,
    approved_at: now,
    featured_university_slug: null,
    created_at: now,
    updated_at: now,
    ...over,
  });
  const open = store();
  const pending = store({ status: "pending", approved_at: null });

  const product = (over: Partial<ProductDoc> = {}): ProductDoc => ({
    _id: randomUUID(),
    store_id: open._id,
    user_id: "user-secret",
    university_slug: "diu",
    name: "HP Laptop 15s",
    category: "electronics",
    price: 42000,
    original_price: null,
    condition: "used",
    description: "Core i5, 8 GB RAM.",
    images: ["https://res.cloudinary.com/demo/image/upload/v1/cc/u/laptop.jpg"],
    in_stock: true,
    is_active: true,
    featured_university_slug: null,
    created_at: now,
    updated_at: now,
    ...over,
  });
  const laptop = product();
  const hidden = product({ name: "Hidden Phone", moderation: "hidden" });

  const used: PreOwnedDoc = {
    _id: randomUUID(),
    owner_id: "owner-secret",
    university_slug: "diu",
    title: "Casio fx-991EX",
    description: "Used for two semesters.",
    category: "Electronics",
    price: 1200,
    original_price: null,
    condition: "good",
    images: [],
    location: "DIU Smart City",
    status: "available",
    moderation: "visible",
    sold_at: null,
    created_at: now,
    updated_at: now,
  };
  const soldUsed: PreOwnedDoc = { ...used, _id: randomUUID(), status: "sold" };
  const hiddenUsed: PreOwnedDoc = { ...used, _id: randomUUID(), moderation: "hidden" };

  const room: BashaDoc = {
    _id: randomUUID(),
    owner_id: "owner-secret",
    university_slug: "diu",
    title: "Single room near DIU",
    type: "single_room",
    rent: 4500,
    advance: null,
    available_from: now,
    area: "Ashulia",
    address: "House 7, Hidden Lane",
    address_public: false,
    map_url: null,
    images: [],
    description: "Quiet room for a student.",
    facilities: {} as BashaDoc["facilities"],
    roommate: null,
    status: "available",
    moderation: "visible",
    created_at: now,
    updated_at: now,
  };
  const rented: BashaDoc = { ...room, _id: randomUUID(), status: "rented" };

  beforeAll(async () => {
    process.env["MONGODB_URI"] ??= MONGO;
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    setSpaShell(SHELL);
    client = new MongoClient(MONGO!);
    await client.connect();
    const db = await import("./lib/db");
    db.setDbForTests(client, dbName);
    const { createApp } = await import("./app");
    app = createApp();
    await db.col.stores().insertMany([open, pending]);
    await db.col.products().insertMany([laptop, hidden]);
    await db.col.preowned().insertMany([used, soldUsed, hiddenUsed]);
    await db.col.basha().insertMany([room, rented]);
  });

  afterAll(async () => {
    setSpaShell(null);
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  const PRIVATE = /secret|01711111111|Hidden Lane/;
  /** The page without the listing data for the app (checked on its own below). */
  const withoutPageData = (html: string) =>
    html.replace(
      new RegExp(`<script type="application/json" id="${PAGE_DATA_ID}">[^<]*</script>`),
      "",
    );

  it("gives a listing its own title, description, canonical and Product data", async () => {
    const slug = productSlug(laptop.name, laptop._id);
    const r = await request(app).get(`/products/${slug}`);
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toMatch(/^text\/html/);
    expect(r.headers["cache-control"]).toBe(SEO_PAGE_CACHE);
    const h = head(r.text);
    expect(h.titles).toEqual(["HP Laptop 15s Price in Bangladesh | DIU CampusCart"]);
    expect(h.description[0]).toContain("৳42,000");
    expect(h.canonical).toEqual([`${SITE_ORIGIN}/products/${slug}`]);
    expect(h.robots).toEqual([]);
    const [ld, crumbs] = h.jsonLd;
    expect(ld).toMatchObject({
      "@type": "Product",
      name: "HP Laptop 15s",
      offers: {
        "@type": "Offer",
        price: 42000,
        priceCurrency: "BDT",
        availability: "https://schema.org/InStock",
        itemCondition: "https://schema.org/UsedCondition",
        seller: { name: "Gadget Corner" },
      },
    });
    // No reviews yet: no rating.
    expect(ld).not.toHaveProperty("aggregateRating");
    expect(crumbs).toMatchObject({ "@type": "BreadcrumbList" });
    expect(withoutPageData(r.text)).not.toMatch(PRIVATE);
  });

  it("starts the listing's main photo with the HTML, the same copies the page shows", async () => {
    const r = await request(app).get(`/products/${productSlug(laptop.name, laptop._id)}`);
    const links = [...r.text.matchAll(/<link rel="preload" as="image"[^>]*>/g)].map((m) => m[0]);
    expect(links).toHaveLength(1);
    const attr = (name: string) => links[0]!.match(new RegExp(`${name}="([^"]*)"`))?.[1];
    const photo = laptop.images[0]!;
    expect(attr("href")).toBe(cloudThumb(photo, PRODUCT_PHOTO_FALLBACK));
    expect(attr("imagesrcset")).toBe(cloudSrcSet(photo, PRODUCT_PHOTO_WIDTHS));
    expect(attr("imagesizes")).toBe(PRODUCT_PHOTO_SIZES);
    expect(attr("fetchpriority")).toBe("high");
  });

  it("hands the app the listing it shows, the same public copy the API gives anyone", async () => {
    const slug = productSlug(laptop.name, laptop._id);
    const [page, api] = await Promise.all([
      request(app).get(`/products/${slug}`),
      request(app).get(`/api/products/by-slug/${slug}?university=diu`),
    ]);
    const m = page.text.match(
      new RegExp(`<script type="application/json" id="${PAGE_DATA_ID}">([^<]*)</script></body>`),
    );
    expect(m).not.toBeNull();
    const data = JSON.parse(m![1]!) as PageData;
    expect(data).toMatchObject({ kind: "product", university: "diu", slug });
    expect(Math.abs(Date.now() - data.at)).toBeLessThan(60_000);
    // Exactly the public API's copy (which names the store's seller for the cart), and
    // never the owner's account id, phone numbers or addresses.
    expect(data.data).toEqual(api.body);
    expect(m![1]).not.toMatch(/user-secret|01711111111|Hidden Lane/);
    // Missing listings carry nothing.
    const missing = await request(app).get("/products/nothing-1a2b3c4d");
    expect(missing.text).not.toContain(PAGE_DATA_ID);
  });

  it("moves a renamed listing's old address to its current one", async () => {
    const r = await request(app).get(`/products/old-name-${laptop._id.slice(0, 8)}`);
    expect(r.status).toBe(308);
    expect(r.headers["location"]).toBe(`/products/${productSlug(laptop.name, laptop._id)}`);
  });

  it("answers 404, noindex, for listings that aren't public or don't exist", async () => {
    for (const path of [
      `/products/${productSlug(hidden.name, hidden._id)}`,
      "/products/nothing-1a2b3c4d",
      "/products/not-a-slug",
    ]) {
      const r = await request(app).get(path);
      expect(r.status, path).toBe(404);
      expect(r.headers["cache-control"], path).toBe(SEO_MISSING_CACHE);
      const h = head(r.text);
      expect(h.robots, path).toEqual(["noindex"]);
      expect(h.canonical, path).toEqual([]);
      expect(r.text, path).toContain('<div id="root"></div>');
    }
  });

  it("serves approved stores only, without contact details", async () => {
    const r = await request(app).get(`/stores/${open._id}`);
    expect(r.status).toBe(200);
    const h = head(r.text);
    expect(h.titles[0]).toBe("Gadget Corner — Electronics Store | DIU CampusCart");
    expect(h.description[0]).toContain("1 product listed");
    expect(h.canonical).toEqual([`${SITE_ORIGIN}/stores/${open._id}`]);
    expect(r.text).not.toMatch(PRIVATE);
    for (const path of [`/stores/${pending._id}`, "/stores/not-an-id"])
      expect((await request(app).get(path)).status, path).toBe(404);
  });

  it("describes used items as used, and keeps sold or hidden ones out", async () => {
    const r = await request(app).get(`/preowned/${used._id}`);
    expect(r.status).toBe(200);
    const h = head(r.text);
    expect(h.robots).toEqual([]);
    expect(h.jsonLd[0]).toMatchObject({
      "@type": "Product",
      offers: {
        price: 1200,
        priceCurrency: "BDT",
        itemCondition: "https://schema.org/UsedCondition",
        availability: "https://schema.org/InStock",
      },
    });
    // A person sells it: no seller in the structured data.
    expect(JSON.stringify(h.jsonLd[0])).not.toContain("seller");
    expect(r.text).not.toMatch(PRIVATE);
    const sold = await request(app).get(`/preowned/${soldUsed._id}`);
    expect(sold.status).toBe(200);
    expect(head(sold.text).robots).toEqual(["noindex"]);
    expect((await request(app).get(`/preowned/${hiddenUsed._id}`)).status).toBe(404);
  });

  it("shows a room's area and rent, never its private address", async () => {
    const r = await request(app).get(`/basha/${room._id}`);
    expect(r.status).toBe(200);
    const h = head(r.text);
    expect(h.titles[0]).toBe("Single Room for Rent in Ashulia — ৳4,500/month | BashaLagbe");
    expect(h.robots).toEqual([]);
    expect(r.text).not.toMatch(PRIVATE);
    expect(head((await request(app).get(`/basha/${rented._id}`)).text).robots).toEqual(["noindex"]);
  });

  it("has no extra sitemap files while one is enough", async () => {
    expect((await request(app).get("/sitemap-1.xml")).status).toBe(404);
    expect((await request(app).get("/sitemap.xml")).status).toBe(200);
  });
});
