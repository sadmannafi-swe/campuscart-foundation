/**
 * Relevance search (server/lib/search.ts, shared/search.ts): partial words, typos, other
 * spellings and words in any order find listings, exact matches rank first, and the
 * live visibility rules, filters, sorts and paging still apply.
 * The API parts run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";
import type { CatalogPage, PreOwnedListing, ScopedSearchResult } from "../shared/types";
import { parseSearch } from "../shared/search";
import type { PreOwnedDoc, ProductDoc, StoreDoc } from "./lib/db";
import {
  buildSearchIndex,
  clearSearchIndexes,
  forgetSearchIndex,
  rankListings,
  SEARCH_MAX_MATCHES,
  searchListings,
  type SearchListing,
} from "./lib/search";
import { openCampusForTests } from "./testCampuses";

// Separation tests use a second campus (NSU), which is closed at launch.
openCampusForTests("nsu");

const MONGO = process.env["TEST_MONGODB_URI"];

/** The listings the brief names, a few look-alikes and some unrelated ones. */
const NAMES = {
  s24: "Samsung Galaxy S24 Ultra",
  s23: "Samsung Galaxy S23",
  charger: "Samsung 25W Fast Charger",
  air: "Apple MacBook Air M3",
  pro: "Apple MacBook Pro M3 Pro",
  m1: "MacBook Air M1",
  case: "Phone Case for Galaxy S24",
  calculus: "Calculus Textbook (Thomas)",
  casio: "Casio Scientific Calculator fx-991EX",
  cooler: "Air Cooler",
} as const;
type Key = keyof typeof NAMES;

/** What a search must find, from the brief: partial names, typos, words in any order. */
const MUST_FIND: Array<[string, Key]> = [
  ["Samsung", "s24"],
  ["Galaxy", "s24"],
  ["S24", "s24"],
  ["Samsung S24", "s24"],
  ["Galxy", "s24"],
  ["Samsng Galaxy", "s24"],
  ["Galaxy Ultra", "s24"],
  ["ultra galaxy samsung", "s24"],
  ["galaxys24", "s24"],
  ["MacBook", "air"],
  ["Macbook Air", "air"],
  ["Apple M3", "air"],
  ["Macbok", "air"],
  ["Air M3", "air"],
  ["mac book air", "air"],
  ["macbookair m3", "air"],
  ["calculas", "calculus"],
  ["calculator casio", "casio"],
];

describe("ranking listings (no database)", () => {
  let t = 0;
  const listing = (
    key: Key,
    category: string,
    description = "",
    storeName = "",
  ): SearchListing => ({
    id: key,
    name: NAMES[key],
    category,
    description,
    storeName,
    createdAt: ++t,
  });
  const index = buildSearchIndex([
    listing("s24", "electronics Electronics", "256GB, Titanium Gray, with S Pen"),
    listing("s23", "electronics Electronics", "128GB phone in good condition"),
    listing("charger", "electronics Electronics"),
    listing("air", "electronics Electronics", "13-inch, 8GB RAM, 256GB SSD"),
    listing("pro", "electronics Electronics"),
    listing("m1", "electronics Electronics"),
    listing("case", "electronics Electronics", "Silicone, black"),
    listing("calculus", "textbooks Textbooks & Notes", "", "Alpha Books"),
    listing("casio", "stationery Stationery", "For engineering students", "Alpha Books"),
    listing("cooler", "hostel Hostel Essentials", "Keeps the room cool"),
  ]);
  const search = (q: string) => rankListings(index, parseSearch(q)!).map((h) => h.id);

  it("finds a listing by part of its name, a typo, another spelling or words in any order", () => {
    for (const [q, key] of MUST_FIND) expect(search(q), q).toContain(key);
  });

  it("ranks the exact name first", () => {
    for (const key of Object.keys(NAMES) as Key[]) expect(search(NAMES[key])[0], key).toBe(key);
    expect(search("Galaxy S24 Ultra")[0]).toBe("s24");
    expect(search("Air M3")[0]).toBe("air");
  });

  it("does not widen a precise search", () => {
    // Both words: only the S24, not every Samsung or every S24 accessory.
    expect(search("Samsung S24")).toEqual(["s24"]);
    // Model numbers never match with a typo.
    expect(search("s23")).toEqual(["s23"]);
    expect(search("m2")).toEqual([]);
    expect(new Set(search("Apple M3"))).toEqual(new Set(["air", "pro"]));
    // A close match pushes out loose ones: "case" is not "Casio".
    expect(search("case")).toEqual(["case"]);
    // Filler words and stray letters find nothing.
    expect(search("the")).toEqual([]);
    expect(search("a")).toEqual([]);
    expect(search("qwertyuiop")).toEqual([]);
  });

  it("searches categories, store names and descriptions, below names", () => {
    expect(search("phone")).toEqual(["case", "s23"]);
    expect(search("hostel")).toEqual(["cooler"]);
    expect(new Set(search("alpha books"))).toEqual(new Set(["calculus", "casio"]));
    expect(search("ssd")).toEqual(["air"]);
    expect(search("students")).toEqual(["casio"]);
    // Short and filler words are not looked for in descriptions.
    expect(search("s pen")).toEqual([]);
  });

  it("returns at most the cap, best first, ties newest first", () => {
    const many = buildSearchIndex(
      Array.from({ length: SEARCH_MAX_MATCHES + 50 }, (_, i) => ({
        id: String(i),
        name: `Notes ${i}`,
        category: "",
        description: "",
        storeName: "",
        createdAt: i,
      })),
    );
    const hits = rankListings(many, parseSearch("notes")!);
    expect(hits).toHaveLength(SEARCH_MAX_MATCHES);
    expect(hits[0]!.id).toBe(String(SEARCH_MAX_MATCHES + 49));
  });
});

describe("sound-alike spellings and other names (no database)", () => {
  // Any listing a seller adds: nothing here is a list of misspellings per product.
  const items: Array<[string, string, string]> = [
    ["sneakers", "Nike Running Sneakers", "fashion Campus Fashion"],
    ["headphones", "Over-ear Wireless Headphones", "electronics Electronics"],
    ["backpack", "Everyday Campus Backpack", "fashion Campus Fashion"],
    ["calculator", "Casio Scientific Calculator fx-991EX", "stationery Stationery"],
    // Look-alikes that must not come up for the searches above.
    ["snacks", "Snacks Box", "food Food"],
    ["speaker", "Bluetooth Speaker", "electronics Electronics"],
    ["shorts", "Sports Shorts", "fashion Campus Fashion"],
    ["blackpen", "Black Pen Pack", "stationery Stationery"],
    ["headband", "Sports Headband", "fashion Campus Fashion"],
  ];
  const index = buildSearchIndex(
    items.map(([id, name, category], i) => ({
      id,
      name,
      category,
      description: "",
      storeName: "",
      createdAt: i,
    })),
  );
  const search = (q: string) => rankListings(index, parseSearch(q)!).map((h) => h.id);

  it("finds a listing from the way its name sounds, and only that listing", () => {
    const cases: Array<[string, string]> = [
      ["sneakers", "sneakers"],
      ["snikaras", "sneakers"],
      ["snekars", "sneakers"],
      ["snekers", "sneakers"],
      ["snikers", "sneakers"],
      ["SNIKERS", "sneakers"],
      ["hedphone", "headphones"],
      ["headfone", "headphones"],
      ["hedfone", "headphones"],
      ["bagpack", "backpack"],
      ["bakpak", "backpack"],
      ["calculater", "calculator"],
      ["kalkulator", "calculator"],
    ];
    for (const [q, id] of cases) expect(search(q), q).toEqual([id]);
  });

  it("finds a listing by another name for the same thing", () => {
    expect(search("keds")).toEqual(["sneakers"]);
    expect(search("headset")).toEqual(["headphones"]);
    expect(search("rucksack")).toEqual(["backpack"]);
  });

  it("ranks the exact word above sound-alikes and leaves unrelated words out", () => {
    expect(search("sneakers")[0]).toBe("sneakers");
    expect(search("snacks")).toEqual(["snacks"]);
    expect(search("speaker")).toEqual(["speaker"]);
    expect(search("shorts")).toEqual(["shorts"]);
    expect(search("headband")).toEqual(["headband"]);
    expect(search("qwerty")).toEqual([]);
  });

  it("keeps words with digits exact", () => {
    expect(search("fx991ex")).toEqual(["calculator"]);
  });
});

describe("the search index cache", () => {
  const listings = (name: string): SearchListing[] => [
    { id: "1", name, category: "", description: "", storeName: "", createdAt: 1 },
  ];

  it("reads a marketplace's listings once per minute, shared by searches running together", async () => {
    clearSearchIndexes();
    let loads = 0;
    const load = async () => {
      loads++;
      return listings(loads === 1 ? "Blue Pen" : "Red Pen");
    };
    const opts = { now: 1_000, ttlMs: 60_000 };
    const [a, b] = await Promise.all([
      searchListings("k", "pen", load, opts),
      searchListings("k", "blue", load, opts),
    ]);
    expect(loads).toBe(1);
    expect(a).toEqual([{ id: "1", score: expect.any(Number) }]);
    expect(b).toHaveLength(1);
    expect(await searchListings("k", "red", load, { ...opts, now: 50_000 })).toEqual([]);
    expect(loads).toBe(1);
    // A minute later the listings are read again.
    expect(await searchListings("k", "red", load, { ...opts, now: 61_000 })).toHaveLength(1);
    expect(loads).toBe(2);
    // Each marketplace has its own index.
    await searchListings("other", "pen", load, opts);
    expect(loads).toBe(3);
  });

  it("reads nothing for a search without letters or digits", async () => {
    clearSearchIndexes();
    let loads = 0;
    const load = async () => {
      loads++;
      return listings("Pen");
    };
    expect(await searchListings("k", " .*() ", load)).toBeNull();
    expect(loads).toBe(0);
  });

  it("forgets a failed read, so the next search tries again", async () => {
    clearSearchIndexes();
    await expect(
      searchListings("k", "pen", () => Promise.reject(new Error("db down"))),
    ).rejects.toThrow("db down");
    expect(await searchListings("k", "pen", async () => listings("Pen"))).toHaveLength(1);
  });

  it("reads one marketplace again at once after a seller's change", async () => {
    clearSearchIndexes();
    const opts = { now: 1_000, ttlMs: 60_000 };
    let name = "Blue Pen";
    let loads = 0;
    const load = async () => {
      loads++;
      return listings(name);
    };
    await searchListings("k", "pen", load, opts);
    await searchListings("other", "pen", load, opts);
    name = "Red Pen";
    forgetSearchIndex("k");
    expect(await searchListings("k", "red", load, opts)).toHaveLength(1);
    expect(loads).toBe(3);
    // the other marketplace keeps its index
    await searchListings("other", "pen", load, opts);
    expect(loads).toBe(3);
  });

  it("does not keep a read that was running when the change came", async () => {
    clearSearchIndexes();
    const opts = { now: 1_000, ttlMs: 60_000 };
    let release!: () => void;
    const slow = () =>
      new Promise<SearchListing[]>((resolve) => {
        release = () => resolve(listings("Blue Pen"));
      });
    const before = searchListings("k", "pen", slow, opts);
    forgetSearchIndex("k"); // a listing was renamed while the old read was running
    const after = searchListings("k", "red", async () => listings("Red Pen"), opts);
    expect(await after).toHaveLength(1);
    release();
    expect(await before).toHaveLength(1); // the waiting search still gets an answer
    // ...but the stale read isn't cached: the renamed listing is still found
    expect(await searchListings("k", "red", async () => [], opts)).toHaveLength(1);
  });
});

describe.skipIf(!MONGO)("search API against MongoDB", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  const dbName = `cc_search_${Date.now()}`;
  const NOW = Date.now();
  const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000);

  const S = { tech: randomUUID(), books: randomUUID(), pending: randomUUID(), north: randomUUID() };
  const store = (id: string, over: Partial<StoreDoc>): StoreDoc => ({
    _id: id,
    seller_id: `seller-${id}`,
    user_id: `user-${id}`,
    university_slug: "diu",
    name: "Store",
    description: "",
    category: "electronics",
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
  const product = (over: Partial<ProductDoc> & Pick<ProductDoc, "name">): ProductDoc => ({
    _id: randomUUID(),
    user_id: "owner",
    store_id: S.tech,
    university_slug: "diu",
    category: "electronics",
    price: 1000,
    original_price: null,
    condition: "new",
    description: "",
    images: [],
    in_stock: true,
    is_active: true,
    featured_university_slug: null,
    created_at: at(1),
    updated_at: at(1),
    ...over,
  });
  const P: Record<Key, ProductDoc> = {
    s24: product({
      name: NAMES.s24,
      price: 145_000,
      description: "256GB, Titanium Gray, with S Pen",
      created_at: at(10),
    }),
    s23: product({
      name: NAMES.s23,
      price: 85_000,
      description: "128GB phone in good condition",
      created_at: at(20),
    }),
    charger: product({ name: NAMES.charger, price: 1_500, in_stock: false, created_at: at(30) }),
    air: product({
      name: NAMES.air,
      price: 135_000,
      description: "13-inch, 8GB RAM, 256GB SSD",
      created_at: at(40),
    }),
    pro: product({ name: NAMES.pro, price: 250_000, created_at: at(50) }),
    m1: product({ name: NAMES.m1, price: 70_000, created_at: at(60) }),
    case: product({ name: NAMES.case, price: 500, created_at: at(70) }),
    calculus: product({
      name: NAMES.calculus,
      store_id: S.books,
      category: "textbooks",
      price: 900,
      created_at: at(80),
    }),
    casio: product({
      name: NAMES.casio,
      store_id: S.books,
      category: "stationery",
      price: 1_800,
      created_at: at(90),
    }),
    cooler: product({ name: NAMES.cooler, category: "hostel", price: 6_000, created_at: at(100) }),
  };
  // The same name, but never shown: hidden, inactive, unapproved store, another marketplace.
  const unseen = [
    product({ name: NAMES.s24, moderation: "hidden" }),
    product({ name: NAMES.s24, is_active: false }),
    product({ name: NAMES.s24, store_id: S.pending }),
    product({ name: NAMES.s24, store_id: S.north, university_slug: "nsu" }),
  ];
  const unseenIds = unseen.map((p) => p._id);

  const preowned = (over: Partial<PreOwnedDoc> & Pick<PreOwnedDoc, "title">): PreOwnedDoc => ({
    _id: randomUUID(),
    owner_id: "student-1",
    university_slug: "diu",
    description: "",
    category: "Electronics",
    price: 1000,
    original_price: null,
    condition: "good",
    images: [],
    location: "Hall 1",
    status: "available",
    moderation: "visible",
    sold_at: null,
    created_at: at(5),
    updated_at: at(5),
    ...over,
  });
  const U = {
    casio: preowned({ title: "Casio fx-991EX calculator", category: "Stationery", price: 900 }),
    air: preowned({ title: "Used MacBook Air M1 13-inch", price: 60_000, created_at: at(6) }),
    sold: preowned({
      title: "Engineering Drawing Set",
      category: "Stationery",
      status: "sold",
      sold_at: at(1),
    }),
    hidden: preowned({ title: "Casio calculator", category: "Stationery", moderation: "hidden" }),
    north: preowned({ title: "Casio calculator", category: "Stationery", university_slug: "nsu" }),
    cheap: preowned({
      title: "Basic calculator",
      category: "Stationery",
      price: 150,
      description: "Casio, works fine",
      created_at: at(7),
    }),
  };

  beforeAll(async () => {
    process.env["MONGODB_URI"] ??= MONGO;
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    client = new MongoClient(MONGO!);
    await client.connect();
    db = await import("./lib/db");
    db.setDbForTests(client, dbName);
    const { createApp } = await import("./app");
    app = createApp();
    await db.col
      .stores()
      .insertMany([
        store(S.tech, { name: "Tech Corner" }),
        store(S.books, { name: "Alpha Books", category: "textbooks" }),
        store(S.pending, { name: "Pending Shop", status: "pending", approved_at: null }),
        store(S.north, { name: "North Store", university_slug: "nsu" }),
      ]);
    await db.col.products().insertMany([...Object.values(P), ...unseen]);
    await db.col.preowned().insertMany(Object.values(U));
  });

  afterAll(async () => {
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  const catalog = async (params: Record<string, string>, university = "diu") => {
    const r = await request(app).get(
      `/api/catalog?${new URLSearchParams({ university, limit: "60", ...params })}`,
    );
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return r.body as CatalogPage;
  };
  const found = async (q: string, params: Record<string, string> = {}) =>
    (await catalog({ q, ...params })).items.map((p) => p.id);
  const keysOf = (ids: string[]) =>
    ids.map((id) => (Object.keys(P) as Key[]).find((k) => P[k]._id === id) ?? id);

  it("finds the brief's listings by partial names, typos, spellings and word order", async () => {
    for (const [q, key] of MUST_FIND) expect(keysOf(await found(q)), q).toContain(key);
  });

  it("ranks exact matches first, then close ones", async () => {
    expect(keysOf(await found("Samsung Galaxy S24 Ultra"))[0]).toBe("s24");
    expect(keysOf(await found("Apple MacBook Air M3"))).toEqual(["air", "pro"]);
    expect(keysOf(await found("Macbook Air"))).toEqual(["m1", "air"]);
    expect(keysOf(await found("Samsung S24"))).toEqual(["s24"]);
    expect(keysOf(await found("s23"))).toEqual(["s23"]);
    expect(keysOf(await found("phone"))).toEqual(["case", "s23"]);
    expect(new Set(keysOf(await found("alpha books")))).toEqual(new Set(["calculus", "casio"]));
  });

  it("never shows hidden, inactive, unapproved-store or other-marketplace listings", async () => {
    for (const q of [NAMES.s24, "samsung", "galaxy ultra", "samsng"]) {
      const ids = await found(q);
      for (const id of unseenIds) expect(ids, q).not.toContain(id);
    }
    // The other marketplace finds only its own listing.
    const north = await catalog({ q: NAMES.s24 }, "nsu");
    expect(north.items.map((p) => p.id)).toEqual([unseen[3]!._id]);
  });

  it("applies filters, sorts and paging to the matches", async () => {
    expect(keysOf(await found("samsung"))).toEqual(["s24", "s23", "charger"]);
    expect(keysOf(await found("samsung", { instock: "1" }))).toEqual(["s24", "s23"]);
    expect(keysOf(await found("samsung", { sort: "price-asc" }))).toEqual([
      "charger",
      "s23",
      "s24",
    ]);
    expect(keysOf(await found("samsung", { max: "100000" }))).toEqual(["s23", "charger"]);
    expect(keysOf(await found("calculator", { cats: "stationery" }))).toEqual(["casio"]);
    expect(keysOf(await found("calculator", { stores: S.tech }))).toEqual([]);
    const first = await catalog({ q: "samsung", limit: "2" });
    expect(first).toMatchObject({ total: 3, has_more: true });
    const second = await catalog({ q: "samsung", limit: "2", page: "2" });
    expect(second).toMatchObject({ total: 3, has_more: false });
    expect(keysOf([...first.items, ...second.items].map((p) => p.id))).toEqual([
      "s24",
      "s23",
      "charger",
    ]);
  });

  it("reads long, odd or malformed search text safely", async () => {
    expect(keysOf(await found(`samsung s24 ${"x".repeat(500)}`))).toEqual(["s24"]);
    for (const q of ["$where", '{"$gt": ""}', ".*", "\\", "((((", "%00", "<script>"]) {
      const r = await request(app).get(`/api/catalog?university=diu&q=${encodeURIComponent(q)}`);
      expect(r.status, q).toBe(200);
      expect(r.body.total, q).toBe(0);
    }
    // A repeated parameter is no search: the whole catalogue, as without one.
    const r = await request(app).get("/api/catalog?university=diu&q=samsung&q=apple&limit=60");
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(Object.keys(P).length);
  });

  it("suggests listing names for partial and misspelled text", async () => {
    const suggest = async (q: string) =>
      (await request(app).get(`/api/catalog/suggest?university=diu&q=${encodeURIComponent(q)}`))
        .body as { products: string[]; q: string };
    expect(await suggest("Macbok")).toEqual({
      products: [NAMES.air, NAMES.pro, NAMES.m1],
      q: "macbok",
    });
    expect((await suggest("samsng gal")).products).toEqual([NAMES.s24, NAMES.s23]);
    expect((await suggest("zzzz")).products).toEqual([]);
  });

  it("keeps the global search's scopes apart, both ranked", async () => {
    const s = async (q: string, scope?: string) => {
      const r = await request(app).get(
        `/api/search?university=diu&q=${encodeURIComponent(q)}${scope ? `&scope=${scope}` : ""}`,
      );
      expect(r.status).toBe(200);
      return r.body as ScopedSearchResult;
    };
    const market = await s("samsng");
    expect(market.scope).toBe("marketplace");
    expect(keysOf(market.marketplace.map((p) => p.id))).toEqual(["s24", "s23", "charger"]);
    expect(market.preowned).toEqual([]);
    const pre = await s("calculater", "preowned");
    expect(pre.marketplace).toEqual([]);
    expect(pre.preowned.map((l) => l.id)).toEqual([U.casio._id, U.cheap._id]);
    const all = await s("macbok air", "all");
    // One mixed list, alternating sources by relevance. Both words: the two Airs
    // (equal scores, newest first), not the Pro; and the Pre-Owned Air.
    const mix = all.items ?? [];
    expect(mix.map((i) => i.kind)).toEqual(["product", "preowned", "product"]);
    expect(keysOf(mix.flatMap((i) => (i.kind === "product" ? [i.product.id] : [])))).toEqual([
      "air",
      "m1",
    ]);
    expect(mix.flatMap((i) => (i.kind === "preowned" ? [i.listing.id] : []))).toEqual([U.air._id]);
    expect(all).toMatchObject({ page: 1, total: 3, has_more: false });
    for (const id of unseenIds) expect(market.marketplace.map((p) => p.id)).not.toContain(id);
  });

  it("ranks Pre-Owned searches and keeps their filters and visibility", async () => {
    const list = async (params: string) => {
      const r = await request(app).get(`/api/preowned?university=diu${params}`);
      expect(r.status).toBe(200);
      return (r.body as PreOwnedListing[]).map((l) => l.id);
    };
    // Title first, then a description match; hidden, sold and other-marketplace ones never.
    expect(await list("&q=casio")).toEqual([U.casio._id, U.cheap._id]);
    expect(await list("&q=calculater")).toEqual([U.casio._id, U.cheap._id]);
    expect(await list("&q=calculator&sort=price_asc")).toEqual([U.cheap._id, U.casio._id]);
    expect(await list("&q=macbok")).toEqual([U.air._id]);
    expect(await list("&q=drawing")).toEqual([]);
    expect(await list("&q=drawing&status=sold")).toEqual([U.sold._id]);
    expect(await list("&q=calculator&category=Electronics")).toEqual([]);
    expect(await list("&q=calculator&max=500")).toEqual([U.cheap._id]);
    expect(await list("&q=((((")).toEqual([]);
    const north = await request(app).get("/api/preowned?university=nsu&q=casio");
    expect((north.body as PreOwnedListing[]).map((l) => l.id)).toEqual([U.north._id]);
  });
});
