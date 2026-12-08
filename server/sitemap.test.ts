/**
 * The sitemap lists exactly the pages search engines may index (the public pages, approved
 * stores, visible listings of the default marketplace), at the addresses those pages give
 * as canonical, and robots.txt points to it.
 * Database tests run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0.
 */
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";
import { productSlug } from "../shared/catalog";
import { vercelRoutes } from "../scripts/routes.mjs";
import { SITE_ORIGIN } from "../shared/site";
import type { ProductDoc, StoreDoc } from "./lib/db";
import { SITEMAP_CACHE, SITEMAP_PAGES, sitemapXml } from "./routes/sitemap";

const MONGO = process.env["TEST_MONGODB_URI"];

/** The addresses a sitemap lists, in order. */
const locs = (xml: string) =>
  [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]!.replace(/&amp;/g, "&"));

describe("sitemap document", () => {
  it("names each page at the site's address, with its last change when known", () => {
    const xml = sitemapXml(
      [
        { path: "/diu" },
        { path: "/products/notes-1a2b3c4d", lastmod: new Date("2026-11-02T10:20:30.000Z") },
        { path: "/stores/x", lastmod: new Date("not a date") },
      ],
      "https://example.test",
    );
    expect(xml).toBe(
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
        "<url><loc>https://example.test/diu</loc></url>\n" +
        "<url><loc>https://example.test/products/notes-1a2b3c4d</loc>" +
        "<lastmod>2026-11-02T10:20:30.000Z</lastmod></url>\n" +
        "<url><loc>https://example.test/stores/x</loc></url>\n" +
        "</urlset>\n",
    );
  });

  it("escapes what XML can't carry as text", () => {
    const xml = sitemapXml([{ path: `/a?b=1&c=<d>"'` }], "https://example.test");
    expect(xml).toContain("<loc>https://example.test/a?b=1&amp;c=&lt;d&gt;&quot;&apos;</loc>");
  });

  it("lists public pages that name themselves as canonical and are not noindex", () => {
    const sources = [
      ...readdirSync("src/routes").map((f) => `src/routes/${f}`),
      "src/lib/seo.ts",
    ].map((file) => ({
      file,
      // seo.ts defines NOINDEX for the pages that use it (and holds the home page's head).
      text: readFileSync(file, "utf8").replace(/^export const NOINDEX\b.*$/m, ""),
    }));
    for (const path of SITEMAP_PAGES) {
      const page = sources.filter((s) => s.text.includes(`canonical("${path}")`));
      expect(
        page.map((p) => p.file),
        path,
      ).toHaveLength(1);
      expect(page[0]!.text, path).not.toMatch(/NOINDEX|noindex/);
    }
  });
});

describe("robots.txt and the site's address", () => {
  const robots = readFileSync("public/robots.txt", "utf8");

  it("points crawlers to the sitemap and closes nothing", () => {
    expect(robots).toMatch(new RegExp(`^Sitemap: ${SITE_ORIGIN}/sitemap\\.xml$`, "m"));
    // Pages load their content from /api: a crawler blocked from it sees empty pages.
    expect(robots).not.toMatch(/^Disallow:\s*\S/im);
    // Naming the admin console's address would only advertise it.
    expect(robots).not.toMatch(/admin/i);
  });

  it("is one address everywhere: https, no trailing slash, in index.html's images", () => {
    expect(SITE_ORIGIN).toMatch(/^https:\/\/[a-z0-9.-]+$/);
    const html = readFileSync("index.html", "utf8");
    const images = [...html.matchAll(/content="(https?:\/\/[^"]*og-image[^"]*)"/g)].map(
      (m) => m[1],
    );
    expect(images).toEqual([`${SITE_ORIGIN}/og-image.jpg`, `${SITE_ORIGIN}/og-image.jpg`]);
  });

  it("is routed to the API, before static files", () => {
    const routes = vercelRoutes("");
    const at = routes.findIndex((r) => r.src === "^/sitemap\\.xml$");
    expect(routes[at]).toEqual({ src: "^/sitemap\\.xml$", dest: "/api" });
    expect(at).toBeGreaterThan(routes.findIndex((r) => r.src === "^/api(/.*)?$"));
    expect(at).toBeLessThan(routes.findIndex((r) => r.handle === "filesystem"));
    expect(new RegExp("^/sitemap\\.xml$").test("/sitemap.xml")).toBe(true);
    expect(new RegExp("^/sitemap\\.xml$").test("/sitemap-xml")).toBe(false);
  });
});

describe.skipIf(!MONGO)("GET /sitemap.xml", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  let entries: typeof import("./routes/sitemap").sitemapEntries;
  const dbName = `cc_test_sitemap_${Date.now()}`;
  const day = (n: number) => new Date(Date.UTC(2026, 10, n, 8, 0, 0));

  const S = {
    alpha: randomUUID(),
    beta: randomUUID(),
    pending: randomUUID(),
    suspended: randomUUID(),
    north: randomUUID(),
  };
  const store = (id: string, over: Partial<StoreDoc> = {}): StoreDoc => ({
    _id: id,
    seller_id: `seller-${id}`,
    user_id: `user-${id}`,
    university_slug: "diu",
    name: "Store",
    description: "",
    category: "textbooks",
    contact_number: "01700000000",
    logo_path: null,
    status: "approved",
    rejection_reason: null,
    approved_at: day(1),
    featured_university_slug: null,
    created_at: day(1),
    updated_at: day(2),
    ...over,
  });
  const product = (
    over: Partial<ProductDoc> & Pick<ProductDoc, "name" | "store_id">,
  ): ProductDoc => ({
    _id: randomUUID(),
    user_id: `owner-${over.store_id}`,
    university_slug: "diu",
    category: "textbooks",
    price: 100,
    original_price: null,
    condition: "new",
    description: "A campus listing",
    images: [],
    in_stock: true,
    is_active: true,
    featured_university_slug: null,
    created_at: day(3),
    updated_at: day(4),
    ...over,
  });
  const P = {
    notes: product({ name: "Calculus Notes", store_id: S.alpha }),
    soldOut: product({ name: "Lab Coat", store_id: S.alpha, in_stock: false }),
    cafe: product({ name: "Café & Tea — নোট <Special>", store_id: S.beta, updated_at: day(9) }),
  };
  const hidden = {
    moderated: product({ name: "Hidden Item", store_id: S.alpha, moderation: "hidden" }),
    inactive: product({ name: "Paused Item", store_id: S.alpha, is_active: false }),
    pendingStore: product({ name: "Pending Item", store_id: S.pending }),
    suspendedStore: product({ name: "Suspended Item", store_id: S.suspended }),
    otherCampus: product({ name: "North Item", store_id: S.north, university_slug: "nsu" }),
  };

  beforeAll(async () => {
    process.env["MONGODB_URI"] ??= MONGO;
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    client = new MongoClient(MONGO!);
    await client.connect();
    db = await import("./lib/db");
    db.setDbForTests(client, dbName);
    entries = (await import("./routes/sitemap")).sitemapEntries;
    const { createApp } = await import("./app");
    app = createApp();
    await db.col
      .stores()
      .insertMany([
        store(S.alpha),
        store(S.beta, { approved_at: day(5), updated_at: day(6) }),
        store(S.pending, { status: "pending", approved_at: null }),
        store(S.suspended, { status: "suspended" }),
        store(S.north, { university_slug: "nsu" }),
      ]);
    await db.col.products().insertMany([...Object.values(P), ...Object.values(hidden)]);
  });

  afterAll(async () => {
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  const pageUrl = (p: ProductDoc) => `${SITE_ORIGIN}/products/${productSlug(p.name, p._id)}`;

  it("lists the public pages, approved stores and visible listings: nothing else", async () => {
    const r = await request(app).get("/sitemap.xml");
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toBe("application/xml; charset=utf-8");
    expect(r.headers["cache-control"]).toBe(SITEMAP_CACHE);
    expect(r.text.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset')).toBe(true);
    expect(locs(r.text)).toEqual([
      ...SITEMAP_PAGES.map((p) => SITE_ORIGIN + p),
      // Stores newest-approved first, listings newest first.
      `${SITE_ORIGIN}/stores/${S.beta}`,
      `${SITE_ORIGIN}/stores/${S.alpha}`,
      ...[P.notes, P.soldOut, P.cafe]
        .sort((a, b) => b.created_at.getTime() - a.created_at.getTime())
        .map(pageUrl),
    ]);
    expect(r.text).toContain(
      `<url><loc>${pageUrl(P.cafe).replace(/&/g, "&amp;")}</loc>` +
        `<lastmod>${day(9).toISOString()}</lastmod></url>`,
    );
    expect(r.text).toContain(
      `<url><loc>${SITE_ORIGIN}/stores/${S.beta}</loc><lastmod>${day(6).toISOString()}</lastmod></url>`,
    );
    // Only addresses: no seller, owner or contact details.
    expect(r.text).not.toMatch(/seller-|user-|owner-|01700000000/);
  });

  it("lists addresses the pages themselves resolve, and leaves out those they don't", async () => {
    for (const p of Object.values(P)) {
      const slug = productSlug(p.name, p._id);
      const r = await request(app).get(`/api/products/by-slug/${slug}?university=diu`);
      expect(r.status, p.name).toBe(200);
      expect(r.body.id, p.name).toBe(p._id);
    }
    for (const id of [S.alpha, S.beta])
      expect((await request(app).get(`/api/stores/${id}?university=diu`)).status).toBe(200);
    const xml = (await request(app).get("/sitemap.xml")).text;
    for (const [why, p] of Object.entries(hidden)) {
      expect(xml, why).not.toContain(p._id.slice(0, 8));
      const slug = productSlug(p.name, p._id);
      expect(
        (await request(app).get(`/api/products/by-slug/${slug}?university=diu`)).status,
        why,
      ).toBe(404);
    }
    for (const id of [S.pending, S.suspended, S.north]) {
      expect(xml).not.toContain(id);
      expect((await request(app).get(`/api/stores/${id}?university=diu`)).status).toBe(404);
    }
  });

  it("stops at the size limit, never asking the database for 'no limit'", async () => {
    const n = SITEMAP_PAGES.length;
    expect((await entries("diu", 3)).map((e) => e.path)).toEqual(SITEMAP_PAGES.slice(0, 3));
    expect(await entries("diu", n)).toHaveLength(n);
    const one = await entries("diu", n + 1);
    expect(one.map((e) => e.path).slice(n)).toEqual([`/stores/${S.beta}`]);
    expect(await entries("diu", n + 3)).toHaveLength(n + 3);
  });

  it("answers 503 without a database, like the API", async () => {
    const uri = process.env["MONGODB_URI"];
    delete process.env["MONGODB_URI"];
    try {
      const r = await request(app).get("/sitemap.xml");
      expect(r.status).toBe(503);
      expect(r.headers["cache-control"] ?? "").not.toMatch(/s-maxage/);
    } finally {
      process.env["MONGODB_URI"] = uri;
    }
  });
});
