/**
 * The paged public catalogue (Phase 3G): filters, sorting and paging on the server that
 * return exactly what the old in-browser filter returned, product links, cart lookups,
 * category counts and search suggestions.
 * The API parts run with TEST_DATABASE_URL (a local PostgreSQL server).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { openTestDatabase, TEST_DB, type TestDatabase } from "./testing/pgTestDb";
import {
  CATALOG_MAX_PAGE,
  CATALOG_PAGE_SIZE,
  CATALOG_SORTS,
  parseProductSlug,
  productSlug,
  slugify,
} from "../shared/catalog";
import type { CatalogPage, CategoryCount, PublicProduct } from "../shared/types";
import { catalogFilter, catalogSort, listParam, parseCatalogQuery } from "./lib/catalog";
import type { ProductDoc, PromotionDoc, ReviewDoc, StoreDoc } from "./lib/db";
import { filterProducts, type CatalogQuery as BrowserQuery } from "../src/lib/catalog";
import { liveProductFromApi, liveProductSlug } from "../src/lib/liveCatalog";
import { openCampusForTests } from "./testCampuses";

// Separation tests use a second campus (NSU), which is closed at launch.
openCampusForTests("nsu");

describe("product links", () => {
  it("builds the name + id-prefix slug the app has always used", () => {
    const id = "3f2a9c1e-0000-4000-8000-000000000001";
    expect(productSlug("Pro Calculus Notes (26-1)", id)).toBe("pro-calculus-notes-26-1-3f2a9c1e");
    expect(productSlug("!!!", id)).toBe("listing-3f2a9c1e");
    expect(slugify("  Café — Notes  ")).toBe("caf-notes");
    // The web app's helper is the shared one.
    expect(liveProductSlug("Pro Calculus Notes (26-1)", id)).toBe(
      productSlug("Pro Calculus Notes (26-1)", id),
    );
  });

  it("parses a slug back into its name and id prefix", () => {
    expect(parseProductSlug("pro-calculus-notes-26-1-3f2a9c1e")).toEqual({
      name: "pro-calculus-notes-26-1",
      idPrefix: "3f2a9c1e",
    });
    expect(parseProductSlug("PRO-NOTES-3F2A9C1E")).toEqual({
      name: "pro-notes",
      idPrefix: "3f2a9c1e",
    });
    expect(parseProductSlug("calculator-deadbeef-3f2a9c1e")).toEqual({
      name: "calculator-deadbeef",
      idPrefix: "3f2a9c1e",
    });
    for (const bad of [
      "",
      "3f2a9c1e",
      "-3f2a9c1e",
      "notes-3f2a9c1",
      "notes-3f2a9c1z",
      "notes-3f2a9c1e-x",
    ])
      expect(parseProductSlug(bad), bad).toBeNull();
  });
});

describe("catalogue query parsing", () => {
  it("defaults to the first page, newest first", () => {
    expect(parseCatalogQuery({})).toEqual({
      q: undefined,
      cats: [],
      stores: [],
      min: undefined,
      max: undefined,
      rating: undefined,
      instock: false,
      offers: false,
      fresh: false,
      featured: false,
      sort: "relevance",
      page: 1,
      limit: CATALOG_PAGE_SIZE,
    });
  });

  it("clamps paging and ignores anything invalid", () => {
    const store = "3f2a9c1e-0000-4000-8000-000000000001";
    expect(
      parseCatalogQuery({
        page: "0",
        limit: "1000",
        sort: "cheapest",
        rating: "-2",
        min: "-5",
        max: "abc",
        cats: "textbooks,../etc,ELECTRONICS",
        stores: ["not-a-uuid", store],
        instock: "yes",
        offers: "1",
        new: "true",
        featured: "0",
        q: "  notes  ",
      }),
    ).toMatchObject({
      page: 1,
      limit: 60,
      sort: "relevance",
      rating: undefined,
      min: undefined,
      max: undefined,
      cats: ["textbooks", "electronics"],
      stores: [store],
      instock: false,
      offers: true,
      fresh: true,
      featured: false,
      q: "notes",
    });
    expect(parseCatalogQuery({ page: "9999" }).page).toBe(100);
    expect(parseCatalogQuery({ rating: "7" }).rating).toBe(5);
    expect(parseCatalogQuery({ q: "x".repeat(200) }).q).toHaveLength(80);
    expect(parseCatalogQuery({ sort: "price-desc" }).sort).toBe("price-desc");
  });

  it("caps list parameters and drops duplicates and non-strings", () => {
    const many = Array.from({ length: 30 }, (_, i) => `c${i}`).join(",");
    expect(listParam(many, /^c\d+$/, 10)).toHaveLength(10);
    expect(listParam([1, null, "c1", "C1"], /^c\d+$/, 10)).toEqual(["c1"]);
  });
});

describe("catalogue filters", () => {
  const ctx = {
    storeIds: ["s1", "s2"],
    promoted: [["s1", "p9"]] as Array<[string, string]>,
    now: new Date("2026-06-01T00:00:00Z"),
  };
  const base = parseCatalogQuery({});
  const NOT_HIDDEN = { OR: [{ moderation: null }, { moderation: { not: "hidden" } }] };
  const visible = (storeIds: string[]) => ({
    AND: [NOT_HIDDEN],
    is_active: true,
    university_slug: "diu",
    store_id: { in: storeIds },
  });
  const parts = (f: { AND?: unknown }) => f.AND as Record<string, unknown>[];

  // The offers filter names a column (price), which needs a client; it never connects.
  beforeAll(async () => {
    const { setPrismaForTests } = await import("./lib/prisma");
    await setPrismaForTests("postgresql://unit:unit@127.0.0.1:1/unit_test_no_connection");
  });
  afterAll(async () => (await import("./lib/prisma")).closePrisma());

  it("always limits to active, visible listings of approved stores in this marketplace", () => {
    expect(catalogFilter("diu", base, ctx)).toEqual({ AND: [visible(["s1", "s2"])] });
  });

  it("never widens a store filter beyond the approved stores", () => {
    expect(parts(catalogFilter("diu", { ...base, stores: ["s2", "s3"] }, ctx))[0]).toEqual(
      visible(["s2"]),
    );
  });

  it("featured means the admin's pick or a running promotion bought by that store", () => {
    expect(parts(catalogFilter("diu", { ...base, featured: true }, ctx)).slice(1)).toEqual([
      { OR: [{ featured_university_slug: "diu" }, { store_id: "s1", id: "p9" }] },
    ]);
  });

  it("a search narrows to the listings it matched, under the same visibility rules", () => {
    const f = catalogFilter("diu", { ...base, q: "notes" }, { ...ctx, matchIds: ["p1", "p2"] });
    expect(f).toEqual({ AND: [visible(["s1", "s2"]), { id: { in: ["p1", "p2"] } }] });
    // The search text itself never reaches the database query.
    expect(JSON.stringify(f)).not.toContain("notes");
  });

  it("new = created in the last 3 days; offers compare the was-price with the price", () => {
    const f = parts(
      catalogFilter("diu", { ...base, fresh: true, offers: true, instock: true }, ctx),
    );
    expect(f).toContainEqual({ created_at: { gt: new Date("2026-05-29T00:00:00Z") } });
    expect(f).toContainEqual({ in_stock: true });
    const offer = f.find((p) => "original_price" in p) as {
      original_price: { gt: { name: string; modelName: string } };
    };
    // A column reference (original_price > price), not a fixed number.
    expect(offer.original_price.gt).toMatchObject({ name: "price", modelName: "Product" });
  });

  it("every sort ends in a unique tie-breaker so pages never overlap", () => {
    for (const s of CATALOG_SORTS) expect(catalogSort(s).at(-1)).toEqual({ id: "asc" });
  });
});

describe.skipIf(!TEST_DB)("catalogue API against PostgreSQL", () => {
  let t: TestDatabase;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  const NOW = Date.now();
  const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000);

  const S = {
    alpha: randomUUID(),
    gadget: randomUUID(),
    pending: randomUUID(),
    north: randomUUID(),
  };
  const store = (id: string, over: Partial<StoreDoc>): StoreDoc => ({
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
    approved_at: at(100_000),
    featured_university_slug: null,
    created_at: at(100_000),
    updated_at: at(100_000),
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
    created_at: at(1),
    updated_at: at(1),
    ...over,
  });

  const P = {
    notes: product({ name: "Calculus Notes", store_id: S.alpha, price: 150, created_at: at(10) }),
    notes2: product({
      name: "Physics Notes Bundle",
      store_id: S.alpha,
      price: 300,
      original_price: 450,
      created_at: at(20),
    }),
    charger: product({
      name: "USB-C Charger",
      store_id: S.gadget,
      category: "electronics",
      price: 900,
      description: "65W fast charging brick",
      featured_university_slug: "diu",
      created_at: at(30),
    }),
    headphones: product({
      name: "Wireless Headphones",
      store_id: S.gadget,
      category: "electronics",
      price: 2500,
      original_price: null, // no "was" price: not an offer (the database rejects one at or below the price)
      in_stock: false,
      created_at: at(40),
    }),
    mouse: product({
      name: "Gaming Mouse",
      store_id: S.gadget,
      category: "electronics",
      price: 1200,
      created_at: at(50),
    }),
    paper: product({
      name: "Graph Paper",
      store_id: S.alpha,
      category: "stationery",
      price: 50,
      created_at: at(60),
    }),
    lamp: product({
      name: "Desk Lamp",
      store_id: S.gadget,
      category: "hostel",
      price: 700,
      created_at: at(70),
    }),
    old: product({
      name: "Old Jersey",
      store_id: S.alpha,
      category: "fashion",
      price: 400,
      created_at: at(40 * 24 * 60),
    }),
    shirt: product({
      name: "Club T-Shirt",
      store_id: S.alpha,
      category: "fashion",
      price: 350,
      created_at: at(80),
      variant_options: [{ name: "Size", kind: "size", values: ["M", "L"] }],
      variants: [{ id: "v1", options: { Size: "M" }, price: 350, stock: 3, sku: "SECRET-SKU-M" }],
    }),
    // Ratings on rounding boundaries (shown as Math.round(avg * 10) / 10).
    coat: product({
      name: "Lab Coat",
      store_id: S.alpha,
      category: "services",
      created_at: at(85),
    }),
    goggles: product({
      name: "Lab Goggles",
      store_id: S.alpha,
      category: "services",
      created_at: at(86),
    }),
    calculator: product({
      name: "Scientific Calculator",
      store_id: S.gadget,
      category: "electronics",
      created_at: at(87),
    }),
    kit: product({
      name: "Drawing Kit",
      store_id: S.alpha,
      category: "stationery",
      created_at: at(88),
    }),
    pen1: product({
      _id: "abcdef12-0000-4000-8000-000000000001",
      name: "Blue Pen",
      store_id: S.alpha,
      category: "stationery",
      price: 20,
      created_at: at(5),
    }),
    pen2: product({
      _id: "abcdef12-0000-4000-8000-000000000002",
      name: "Red Pen",
      store_id: S.alpha,
      category: "stationery",
      price: 25,
      created_at: at(6),
    }),
  };
  const CATS = ["textbooks", "electronics", "stationery", "fashion", "food", "hostel", "sports"];
  const fillers = Array.from({ length: 22 }, (_, i) =>
    product({
      name: i < 2 ? "Notes Pack" : `Filler item ${i}`,
      store_id: i % 2 ? S.gadget : S.alpha,
      category: CATS[i % CATS.length]!,
      price: 100 * (i + 1),
      original_price: i % 5 === 0 ? 100 * (i + 1) + 50 : null,
      in_stock: i % 3 !== 0,
      created_at: at(100 + i),
    }),
  );
  const hidden = {
    hidden: product({ name: "Hidden Item", store_id: S.alpha, moderation: "hidden" }),
    inactive: product({ name: "Inactive Item", store_id: S.alpha, is_active: false }),
    pendingStore: product({ name: "Pending Store Item", store_id: S.pending }),
    north: product({ name: "North Item", store_id: S.north, university_slug: "nsu" }),
  };
  const visible = [...Object.values(P), ...fillers];

  const review = (product_id: string, rating: number, i: number): ReviewDoc => ({
    _id: randomUUID(),
    order_id: randomUUID(),
    product_id,
    buyer_id: `buyer-${i}`,
    author_name: "Buyer",
    rating,
    comment: "",
    created_at: at(1),
  });
  const promotion = (over: Partial<PromotionDoc>): PromotionDoc => ({
    _id: randomUUID(),
    store_id: S.gadget,
    seller_id: `seller-${S.gadget}`,
    seller_user_id: `user-${S.gadget}`,
    university_slug: "diu",
    package_id: "starter",
    package_name: "Starter",
    price: 100,
    duration_days: 1,
    duration_hours: 24,
    product_ids: [],
    status: "active",
    payment_submission_id: null,
    starts_at: at(1000),
    expires_at: new Date(NOW + 86_400_000),
    approved_by: null,
    approved_at: at(1000),
    created_at: at(1000),
    updated_at: at(1000),
    ...over,
  });

  beforeAll(async () => {
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    process.env["ADMIN_EMAILS"] = "admin@diu.edu.bd";
    t = await openTestDatabase("catalog");
    db = await import("./lib/db");
    const { createApp } = await import("./app");
    app = createApp();
    await t.col
      .stores()
      .insertMany([
        store(S.alpha, { name: "Alpha Books" }),
        store(S.gadget, { name: "Gadget Hub", category: "electronics" }),
        store(S.pending, { name: "Pending Shop", status: "pending", approved_at: null }),
        store(S.north, { name: "North Store", university_slug: "nsu" }),
      ]);
    await t.col.products().insertMany([...visible, ...Object.values(hidden)]);
    await t.col.reviews().insertMany([
      review(P.notes._id, 5, 1),
      review(P.notes._id, 4, 2),
      ...[4, 4, 3].map((r, i) => review(P.notes2._id, r, 10 + i)),
      review(P.charger._id, 3, 20),
      // 79 / 20 = 3.95, shown as 4.0: the "4★ & above" filter must keep it.
      ...Array.from({ length: 20 }, (_, i) => review(P.headphones._id, i === 0 ? 3 : 4, 30 + i)),
      // 69 / 20 = 3.45, shown as 3.5 (half up, not half to even): ties with a true 3.5.
      ...Array.from({ length: 20 }, (_, i) => review(P.coat._id, i < 11 ? 3 : 4, 100 + i)),
      review(P.goggles._id, 3, 200),
      review(P.goggles._id, 4, 201),
      // 59 / 20 = 2.95, shown as 3.0: the "3★ & above" filter must keep it.
      ...Array.from({ length: 20 }, (_, i) => review(P.calculator._id, i === 0 ? 2 : 3, 300 + i)),
      // 23 / 5 = 4.6: sorts above Calculus Notes' 4.5.
      ...[5, 5, 5, 4, 4].map((r, i) => review(P.kit._id, r, 400 + i)),
    ]);
    await t.col.promotions().insertMany([
      // Running: the mouse is featured; the paper belongs to another store, so it isn't.
      promotion({ product_ids: [P.mouse._id, P.paper._id] }),
      // Ended: the lamp is not featured any more.
      promotion({ product_ids: [P.lamp._id], starts_at: at(5000), expires_at: at(100) }),
    ]);
  });

  afterAll(async () => {
    await t.drop();
  });

  const legacy = async () => {
    const r = await request(app).get("/api/products?university=diu");
    expect(r.status).toBe(200);
    return r.body as PublicProduct[];
  };
  const catalog = async (params: Record<string, string>) => {
    const r = await request(app).get(
      `/api/catalog?${new URLSearchParams({ university: "diu", ...params })}`,
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as CatalogPage;
  };
  /** The query string the web app sends for a browser filter. */
  const toParams = (q: BrowserQuery): Record<string, string> => ({
    limit: "60",
    ...(q.q ? { q: q.q } : {}),
    ...(q.cats?.length ? { cats: q.cats.join(",") } : {}),
    ...(q.stores?.length ? { stores: q.stores.join(",") } : {}),
    ...(q.min !== undefined ? { min: String(q.min) } : {}),
    ...(q.max !== undefined ? { max: String(q.max) } : {}),
    ...(q.rating ? { rating: String(q.rating) } : {}),
    ...(q.instock ? { instock: "1" } : {}),
    ...(q.sort ? { sort: q.sort } : {}),
  });
  const ids = (list: Array<{ id: string }>) => list.map((p) => p.id);

  it("shows only active, visible listings of approved stores in this marketplace", async () => {
    const page = await catalog({ limit: "60" });
    expect(page.total).toBe(visible.length);
    expect(new Set(ids(page.items))).toEqual(new Set(visible.map((p) => p._id)));
  });

  it("pages through the whole catalogue in the legacy order, without repeats or gaps", async () => {
    const all = ids(await legacy());
    const paged: string[] = [];
    for (let page = 1; ; page++) {
      const p = await catalog({ page: String(page), limit: "7" });
      expect(p.total).toBe(all.length);
      expect(p.items.length).toBeLessThanOrEqual(7);
      paged.push(...ids(p.items));
      if (!p.has_more) break;
      expect(page).toBeLessThan(10);
    }
    expect(paged).toEqual(all);
    const past = await catalog({ page: "50", limit: "7" });
    expect(past).toMatchObject({ items: [], total: all.length, has_more: false });
  });

  it("offers no page past the last one it serves, however many listings match", async () => {
    // 101 one-per-page listings in another marketplace, so the diu fixtures stay as they are.
    const many = Array.from({ length: CATALOG_MAX_PAGE + 1 }, (_, i) =>
      product({
        name: `North listing ${i}`,
        store_id: S.north,
        university_slug: "nsu",
        created_at: at(200 + i),
      }),
    );
    await t.col.products().insertMany(many);
    try {
      const nsu = async (page: number) => {
        const r = await request(app).get(`/api/catalog?university=nsu&limit=1&page=${page}`);
        expect(r.status).toBe(200);
        return r.body as CatalogPage;
      };
      const before = await nsu(CATALOG_MAX_PAGE - 1);
      expect(before).toMatchObject({ page: CATALOG_MAX_PAGE - 1, has_more: true });
      const last = await nsu(CATALOG_MAX_PAGE);
      expect(last.total).toBeGreaterThan(CATALOG_MAX_PAGE);
      expect(last).toMatchObject({ page: CATALOG_MAX_PAGE, has_more: false });
      expect(last.items).toHaveLength(1);
      // A later page is served as the last one, still without a next page.
      expect(await nsu(CATALOG_MAX_PAGE + 1)).toMatchObject({
        page: CATALOG_MAX_PAGE,
        has_more: false,
      });
    } finally {
      await t.col.products().deleteMany({ _id: { $in: many.map((p) => p._id) } });
    }
  });

  it("every filter and sort returns exactly what the old in-browser filter did", async () => {
    const now = Date.now();
    const browserList = (await legacy()).map((row) => liveProductFromApi(row, now));
    // A search sorted by relevance is ranked differently now (next test); sorted any
    // other way it lists what the old search found, in the same order.
    const queries: BrowserQuery[] = [
      {},
      { q: "Textbooks", sort: "price-asc" },
      { q: "gadget", sort: "newest" },
      { q: "charging", sort: "price-desc" },
      { cats: ["textbooks", "electronics"] },
      { stores: [S.gadget] },
      { min: 300, max: 1200 },
      { rating: 3 },
      { rating: 4 },
      { instock: true },
      ...CATALOG_SORTS.map((sort) => ({ sort })),
      { q: "notes", sort: "price-desc", instock: true },
      { cats: ["electronics"], rating: 3, sort: "price-asc" },
      { stores: [S.alpha], min: 100, sort: "rating" },
    ];
    for (const q of queries) {
      const server = await catalog(toParams(q));
      const browser = filterProducts(browserList, q);
      expect(ids(server.items), JSON.stringify(q)).toEqual(ids(browser));
      expect(server.total, JSON.stringify(q)).toBe(browser.length);
      expect(browser.length, JSON.stringify(q)).toBeGreaterThan(0);
    }
    // Offers, new arrivals and featured were filtered by their pages, not filterProducts.
    const offers = await catalog({ offers: "1", limit: "60" });
    expect(ids(offers.items)).toEqual(
      ids(browserList.filter((p) => p.originalPrice !== undefined && p.originalPrice > p.price)),
    );
    expect(ids(offers.items)).not.toContain(P.headphones._id);
    const fresh = await catalog({ new: "1", limit: "60" });
    expect(ids(fresh.items)).toEqual(ids(browserList.filter((p) => p.tags.includes("new"))));
    expect(ids(fresh.items)).not.toContain(P.old._id);
    const featured = await catalog({ featured: "1", limit: "60" });
    expect(ids(featured.items)).toEqual(ids(browserList.filter((p) => p.featuredIn === "diu")));
    expect(new Set(ids(featured.items))).toEqual(new Set([P.charger._id, P.mouse._id]));
  });

  it("a search finds what the old text search found, listings named so first", async () => {
    const now = Date.now();
    const browserList = (await legacy()).map((row) => liveProductFromApi(row, now));
    // Names, descriptions, category slugs and names, and store names are all searched.
    for (const q of ["notes", "Textbooks", "gadget", "charging", "NOTES"]) {
      const server = await catalog({ q, limit: "60" });
      const old = filterProducts(browserList, { q });
      expect(new Set(ids(server.items)), q).toEqual(new Set(ids(old)));
      expect(server.total, q).toBe(old.length);
    }
    // Listings named after the search come first (the name starting with it first of
    // all), then those found by their category ("Textbooks & Notes"); ties: newest first.
    const notes = ids((await catalog({ q: "notes", limit: "60" })).items);
    expect(notes).toEqual(
      [fillers[0]!, fillers[1]!, P.notes, P.notes2, fillers[7]!, fillers[14]!, fillers[21]!].map(
        (p) => p._id,
      ),
    );
    // Pages split the ranked list without repeats or gaps.
    const paged: string[] = [];
    for (let page = 1; page <= 3; page++) {
      const p = await catalog({ q: "notes", limit: "3", page: String(page) });
      expect(p.total).toBe(notes.length);
      expect(p.has_more).toBe(page < 3);
      paged.push(...ids(p.items));
    }
    expect(paged).toEqual(notes);
    // Punctuation is ignored, never read as a pattern; text with nothing to search finds
    // nothing.
    expect(ids((await catalog({ q: "(notes", limit: "60" })).items)).toEqual(notes);
    for (const q of ["((((", ".*", "\\", "$", "--"]) {
      expect(await catalog({ q, limit: "60" }), q).toMatchObject({ items: [], total: 0 });
    }
    // A search with a rating filter ranks only the listings rated that high.
    const rated = await catalog({ q: "notes", rating: "4", limit: "60" });
    expect(ids(rated.items)).toEqual([P.notes._id]);
    // Hidden, inactive, unapproved-store and other-marketplace listings never show, even
    // searched by their exact name (the visible "Filler item"s match the word "item").
    for (const p of Object.values(hidden)) {
      const found = ids((await catalog({ q: p.name, limit: "60" })).items);
      expect(found, p.name).not.toContain(p._id);
      expect(found.length, p.name).toBeLessThanOrEqual(20);
    }
    expect(await catalog({ q: "hidden", limit: "60" })).toMatchObject({ total: 0 });
  });

  it("opens the listing behind a product link, also after a rename, and nothing else", async () => {
    const bySlug = (slug: string, university = "diu") =>
      request(app).get(
        `/api/products/by-slug/${encodeURIComponent(slug)}?university=${university}`,
      );
    for (const p of visible) {
      const r = await bySlug(liveProductSlug(p.name, p._id));
      expect(r.status, p.name).toBe(200);
      expect(r.body.id).toBe(p._id);
      expect(r.headers["cache-control"]).toMatch(/s-maxage=/);
    }
    // Two ids share the first 8 characters: the name picks the right one.
    expect((await bySlug("blue-pen-abcdef12")).body.id).toBe(P.pen1._id);
    expect((await bySlug("red-pen-abcdef12")).body.id).toBe(P.pen2._id);
    // An old link after a rename still opens the listing.
    expect((await bySlug(`old-name-${P.notes._id.slice(0, 8)}`)).body.id).toBe(P.notes._id);
    for (const p of Object.values(hidden)) {
      const r = await bySlug(liveProductSlug(p.name, p._id));
      expect(r.status, p.name).toBe(404);
      expect(r.headers["cache-control"]).toBe("no-store");
    }
    // Each marketplace shows only its own listings.
    expect((await bySlug(liveProductSlug(hidden.north.name, hidden.north._id), "nsu")).status).toBe(
      200,
    );
    expect((await bySlug("not-a-product")).status).toBe(404);
    expect((await bySlug("x".repeat(500))).status).toBe(404);
  });

  it("looks up a cart's listings and leaves out unavailable ones", async () => {
    const lookup = (list: string[]) =>
      request(app).get(`/api/products/lookup?university=diu&ids=${list.join(",")}`);
    const r = await lookup([
      P.notes._id,
      hidden.hidden._id,
      hidden.north._id,
      "not-a-uuid",
      P.charger._id,
    ]);
    expect(r.status).toBe(200);
    expect(new Set(ids(r.body))).toEqual(new Set([P.notes._id, P.charger._id]));
    expect((await lookup([])).body).toEqual([]);
    // At most 50 ids are read.
    const many = [...Array.from({ length: 50 }, () => randomUUID()), P.notes._id];
    expect((await lookup(many)).body).toEqual([]);
  });

  it("counts live listings per category like the old in-browser count", async () => {
    const r = await request(app).get("/api/catalog/categories?university=diu");
    expect(r.status).toBe(200);
    const counts: Record<string, number> = {};
    for (const p of await legacy()) counts[p.category] = (counts[p.category] ?? 0) + 1;
    const server = Object.fromEntries(
      (r.body as CategoryCount[]).map((c) => [c.category, c.count]),
    );
    expect(server).toEqual(counts);
  });

  it("suggests distinct names of matching listings, best match first", async () => {
    const suggest = async (q: string) => {
      const r = await request(app).get(
        `/api/catalog/suggest?university=diu&q=${encodeURIComponent(q)}`,
      );
      expect(r.status).toBe(200);
      return r.body as { products: string[]; q: string };
    };
    // Names only: listings found by their category ("Textbooks & Notes") are no name to
    // suggest.
    expect(await suggest("notes")).toEqual({
      products: ["Notes Pack", "Calculus Notes", "Physics Notes Bundle"],
      q: "notes",
    });
    // Small typos and partial words still suggest the name.
    expect((await suggest("calculas")).products).toEqual([
      "Calculus Notes",
      "Scientific Calculator",
    ]);
    expect((await suggest("Head")).products).toEqual(["Wireless Headphones"]);
    expect((await suggest("filler")).products).toHaveLength(5);
    expect(await suggest("")).toEqual({ products: [], q: "" });
    expect((await suggest("hidden")).products).toEqual([]);
  });

  it("never exposes owner ids, moderation notes or SKUs", async () => {
    const bodies = [
      JSON.stringify((await catalog({ limit: "60" })).items),
      JSON.stringify(
        (
          await request(app).get(
            `/api/products/by-slug/${liveProductSlug(P.shirt.name, P.shirt._id)}?university=diu`,
          )
        ).body,
      ),
      JSON.stringify(
        (await request(app).get(`/api/products/lookup?university=diu&ids=${P.shirt._id}`)).body,
      ),
    ];
    for (const body of bodies) {
      expect(body).not.toMatch(/"user_id"|"moderation|"sku"|SECRET-SKU|owner-/);
    }
    const shirt = (await catalog({ q: "club", limit: "60" })).items[0]!;
    // volume / weight are always present (null when unset), as variants made through the API
    // have them; the SKU is private.
    expect(shirt.variants).toEqual([
      { id: "v1", options: { Size: "M" }, price: 350, stock: 3, volume: null, weight: null },
    ]);
  });

  it("rejects an unknown marketplace without caching the error", async () => {
    for (const url of [
      "/api/catalog?university=nowhere",
      "/api/catalog/categories",
      "/api/catalog/suggest?university=nowhere&q=a",
      "/api/products/lookup?university=nowhere&ids=",
      "/api/products/by-slug/notes-abcdef12?university=nowhere",
    ]) {
      const r = await request(app).get(url);
      expect(r.status, url).toBe(400);
      expect(r.headers["cache-control"], url).toBe("no-store");
    }
  });
});
