/**
 * "Others" categories end to end against a real MongoDB replica set: products, stores and
 * Pre-Owned listings take a checked custom category name; listed categories can't be
 * repeated; older records keep working; buyers can filter and search by the new names;
 * "Something else" reports need details.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";
import { openCampusForTests } from "./testCampuses";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";
const CLOUD = "https://res.cloudinary.com/testcloud/image/upload/v1";

describe.skipIf(!MONGO)("Others categories", () => {
  // Separation tests use a second campus (NSU), which is closed at launch.
  openCampusForTests("nsu");
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  const dbName = `cc_cat_${Date.now()}`;

  beforeAll(async () => {
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    process.env["ADMIN_EMAILS"] = "admin@diu.edu.bd";
    delete process.env["GMAIL_CLIENT_ID"];
    process.env["MONGODB_URI"] ??= MONGO;
    client = new MongoClient(MONGO!);
    await client.connect();
    db = await import("./lib/db");
    db.setDbForTests(client, dbName);
    await db.ensureIndexes();
    const { createApp } = await import("./app");
    app = createApp();
  });

  afterAll(async () => {
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  const agent = () => request.agent(app);
  type Agent = ReturnType<typeof agent>;
  const post = (a: Agent, url: string, body?: object) =>
    a
      .post(url)
      .set("origin", ORIGIN)
      .send(body ?? {});
  const patch = (a: Agent, url: string, body: object) =>
    a.patch(url).set("origin", ORIGIN).send(body);
  /** A live listing as buyers get it, or undefined. */
  const listed = async (id: string) =>
    (await request(app).get(`/api/products/lookup?university=diu&ids=${id}`)).body[0];

  async function signUp(email: string, name: string) {
    const a = agent();
    const r = await post(a, "/api/auth/sign-up/email", {
      email,
      password: "password123",
      confirmPassword: "password123",
      name,
      phone: "01700000000",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return a;
  }
  const userIdOf = async (a: Agent) => (await a.get("/api/me")).body.id as string;

  async function sellerAccount(a: Agent) {
    const uid = await userIdOf(a);
    const r = await post(a, "/api/seller/account", {
      university_slug: "diu",
      full_name: "Store Owner",
      phone: "01711111111",
      department: "CSE",
      batch: "60",
      student_id: "221-15-0001",
      student_id_image: `campuscart/student-id/${uid}/card`,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
  }
  const storeBody = (extra: object) => ({
    name: "Strings & Things",
    description: "Second-hand instruments for campus musicians",
    contact_number: "01711111111",
    ...extra,
  });

  let admin: Agent, seller: Agent, buyer: Agent, other: Agent;
  let store: string;

  it("sets up an admin, a buyer and an approved store in Others", async () => {
    admin = await signUp("admin@diu.edu.bd", "Admin");
    await client
      .db(dbName)
      .collection("user")
      .updateOne({ email: "admin@diu.edu.bd" }, { $set: { emailVerified: true } });
    buyer = await signUp("buyer@diu.edu.bd", "Buyer");
    seller = await signUp("seller@diu.edu.bd", "Seller");
    other = await signUp("other@diu.edu.bd", "Other Seller");
    await sellerAccount(seller);

    // Others needs a real name, and not one of the listed categories
    let r = await post(seller, "/api/seller/store", storeBody({ category: "Others" }));
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("Name the category.");
    r = await post(
      seller,
      "/api/seller/store",
      storeBody({ category: "Others", category_other: "electronic" }),
    );
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/“Electronics” is already a category/);
    r = await post(
      seller,
      "/api/seller/store",
      storeBody({ category: "Others", category_other: "<b>Music</b>" }),
    );
    expect(r.status).toBe(400);
    r = await post(
      seller,
      "/api/seller/store",
      storeBody({ category: "Others", category_other: "  musical   instruments " }),
    );
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ category: "Others", category_other: "Musical instruments" });
    store = r.body.id;
    expect(
      (await post(admin, `/api/admin/stores/${store}/status`, { status: "approved" })).status,
    ).toBe(200);

    // the public store shows the name
    const pub = await request(app).get(`/api/stores/${store}?university=diu`);
    expect(pub.status).toBe(200);
    expect(pub.body).toMatchObject({ category: "Others", category_other: "Musical instruments" });
    const list = await request(app).get("/api/stores?university=diu");
    expect(list.body.find((s: { id: string }) => s.id === store)).toMatchObject({
      category_other: "Musical instruments",
    });
  });

  it("a listed store category saves no custom name", async () => {
    await sellerAccount(other);
    const r = await post(
      other,
      "/api/seller/store",
      storeBody({ name: "Gadget Corner", category: "Electronics", category_other: "Ignored" }),
    );
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.category_other).toBeNull();
  });

  const product = (extra: object) => ({
    name: "Yamaha acoustic guitar",
    price: 7500,
    condition: "used",
    description: "Six strings, soft case included",
    images: [],
    ...extra,
  });
  let guitar: string;

  it("products: Others needs a checked name; listed categories are slugs", async () => {
    const cases: [object, number, RegExp?][] = [
      [{ category: "others" }, 400, /Name the category/],
      [{ category: "others", category_other: "Others" }, 400, /what kind of item/],
      [{ category: "others", category_other: "Stationary" }, 400, /“Stationery”/],
      [{ category: "others", category_other: "notes and textbooks" }, 400, /“Textbooks & Notes”/],
      [{ category: "others", category_other: "x".repeat(41) }, 400, /at most 40/],
      [{ category: "gadgets" }, 400, /listed categories, or Others/],
      [{ category: "" }, 400],
    ];
    for (const [body, status, message] of cases) {
      const r = await post(seller, "/api/seller/products", product(body));
      expect(r.status, JSON.stringify(body)).toBe(status);
      if (message) expect(r.body.error, JSON.stringify(body)).toMatch(message);
    }
    // a display name still works and is stored as its slug; a stray custom name is dropped
    let r = await post(
      seller,
      "/api/seller/products",
      product({ name: "Casio calculator", category: "Electronics", category_other: "x" }),
    );
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ category: "electronics", category_other: null });

    r = await post(
      seller,
      "/api/seller/products",
      product({ category: "OTHERS", category_other: "musical instruments" }),
    );
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ category: "others", category_other: "Musical instruments" });
    guitar = r.body.id;
  });

  it("buyers see the name, filter by Others and find it by its name", async () => {
    expect(await listed(guitar)).toMatchObject({
      category: "others",
      category_other: "Musical instruments",
    });

    const others = await request(app).get("/api/catalog?university=diu&cats=others");
    expect(others.body.items.map((p: { id: string }) => p.id)).toEqual([guitar]);
    const electronics = await request(app).get("/api/catalog?university=diu&cats=electronics");
    expect(electronics.body.items.map((p: { name: string }) => p.name)).toEqual([
      "Casio calculator",
    ]);

    const counts = (await request(app).get("/api/catalog/categories?university=diu")).body;
    expect(counts).toEqual(
      expect.arrayContaining([
        { category: "others", count: 1 },
        { category: "electronics", count: 1 },
      ]),
    );

    for (const q of ["instruments", "musical", "instrumnts", "others"]) {
      const r = await request(app).get(`/api/catalog?university=diu&q=${q}`);
      expect(
        r.body.items.map((p: { id: string }) => p.id),
        q,
      ).toContain(guitar);
    }
    // another marketplace never sees it
    const nsu = await request(app).get("/api/catalog?university=nsu&q=instruments");
    expect(nsu.body.items).toEqual([]);
  });

  it("editing keeps the name unless the category changes", async () => {
    const url = `/api/seller/products/${guitar}`;
    const read = async () =>
      (await db.col
        .products()
        .findOne({ _id: guitar }, { projection: { category: 1, category_other: 1 } }))!;

    expect((await patch(seller, url, { price: 7000 })).status).toBe(200);
    expect(await read()).toMatchObject({
      category: "others",
      category_other: "Musical instruments",
    });

    // a new name alone is checked against the saved category
    let r = await patch(seller, url, { category_other: "food" });
    expect(r.status).toBe(400);
    expect((await patch(seller, url, { category_other: "String instruments" })).status).toBe(200);
    expect((await read()).category_other).toBe("String instruments");

    // a listed category clears it; going back to Others needs a name again
    expect((await patch(seller, url, { category: "sports" })).status).toBe(200);
    expect(await read()).toMatchObject({ category: "sports", category_other: null });
    r = await patch(seller, url, { category: "others" });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("Name the category.");
    r = await patch(seller, url, { category: "others", category_other: "Guitars" });
    expect(r.status).toBe(200);
    expect(await read()).toMatchObject({ category: "others", category_other: "Guitars" });

    // only the owner can change it
    expect((await patch(other, url, { category_other: "Drums" })).status).toBe(404);
    expect((await patch(other, url, { category: "others", category_other: "Drums" })).status).toBe(
      404,
    );
    expect((await read()).category_other).toBe("Guitars");
  });

  it("older listings with an unlisted category keep working", async () => {
    const now = new Date();
    await db.col.products().insertOne({
      _id: "00000000-0000-4000-8000-00000000c0de",
      store_id: store,
      user_id: await userIdOf(seller),
      university_slug: "diu",
      name: "Vintage ukulele",
      category: "Gadgets",
      price: 2000,
      condition: "used",
      description: "Listed before Others existed",
      images: [],
      in_stock: true,
      is_active: true,
      featured_university_slug: null,
      created_at: now,
      updated_at: now,
    });
    const id = "00000000-0000-4000-8000-00000000c0de";
    expect((await listed(id))?.category).toBe("Gadgets");
    const found = await request(app).get("/api/catalog?university=diu&q=gadgets");
    expect(found.body.items.map((p: { id: string }) => p.id)).toContain(id);
    // a price change doesn't touch the category
    expect((await patch(seller, `/api/seller/products/${id}`, { price: 1800 })).status).toBe(200);
    expect((await db.col.products().findOne({ _id: id }))!.category).toBe("Gadgets");
    // re-saving it from the form moves it to Others under its old name
    expect(
      (
        await patch(seller, `/api/seller/products/${id}`, {
          category: "others",
          category_other: "Gadgets",
        })
      ).status,
    ).toBe(200);
    expect(await db.col.products().findOne({ _id: id })).toMatchObject({
      category: "others",
      category_other: "Gadgets",
    });
  });

  // ---- Pre-Owned ----------------------------------------------------------------------

  const img = (uid: string) => `${CLOUD}/campuscart/preowned/${uid}/a.jpg`;
  const listing = (uid: string, extra: object) => ({
    university_slug: "diu",
    title: "Catan board game",
    description: "Complete set, played a handful of times.",
    price: 1500,
    condition: "good",
    images: [img(uid)],
    location: "Hall 3",
    ...extra,
  });
  let catan: string;

  it("Pre-Owned: Other needs a checked name", async () => {
    const uid = await userIdOf(buyer);
    let r = await post(buyer, "/api/preowned", listing(uid, { category: "Other" }));
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("Name the category.");
    r = await post(
      buyer,
      "/api/preowned",
      listing(uid, { category: "Other", category_other: "Hostel essentials" }),
    );
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/“Hostel Essentials”/);
    r = await post(
      buyer,
      "/api/preowned",
      listing(uid, { category: "Other", category_other: "board games" }),
    );
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ category: "Other", category_other: "Board games" });
    catan = r.body.id;
    r = await post(
      buyer,
      "/api/preowned",
      listing(uid, { title: "Desk lamp", category: "Hostel Essentials", category_other: "x" }),
    );
    expect(r.status).toBe(201);
    expect(r.body.category_other).toBeNull();
  });

  it("Pre-Owned: filter by Other and search by the custom name", async () => {
    const filtered = await request(app).get("/api/preowned?university=diu&category=Other");
    expect(filtered.body.map((l: { id: string }) => l.id)).toEqual([catan]);
    for (const q of ["board", "games", "bord games"]) {
      const r = await request(app).get(`/api/preowned?university=diu&q=${encodeURIComponent(q)}`);
      expect(
        r.body.map((l: { id: string }) => l.id),
        q,
      ).toContain(catan);
    }
    const scoped = await request(app).get(
      "/api/search?university=diu&scope=preowned&q=board%20game",
    );
    expect(scoped.body.preowned.map((l: { id: string }) => l.id)).toContain(catan);
  });

  it("Pre-Owned: older unnamed Other listings stay editable", async () => {
    const uid = await userIdOf(buyer);
    const now = new Date();
    const id = "00000000-0000-4000-8000-0000000001d5";
    await db.col.preowned().insertOne({
      _id: id,
      owner_id: uid,
      university_slug: "diu",
      title: "Old fan",
      description: "Listed before custom names existed.",
      category: "Other",
      price: 500,
      original_price: null,
      condition: "fair",
      images: [img(uid)],
      location: "Hall 3",
      status: "available",
      moderation: "visible",
      sold_at: null,
      created_at: now,
      updated_at: now,
    });
    // the form sends the whole listing back, without a name: still fine
    let r = await patch(buyer, `/api/preowned/${id}`, {
      ...listing(uid, { title: "Old table fan", category: "Other", category_other: "" }),
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await db.col.preowned().findOne({ _id: id })).toMatchObject({
      title: "Old table fan",
      category: "Other",
      category_other: null,
    });
    // a name given later is checked and kept; it can't be cleared again while Other
    r = await patch(buyer, `/api/preowned/${id}`, { category_other: "Fans & coolers" });
    expect(r.status).toBe(200);
    r = await patch(buyer, `/api/preowned/${id}`, { category_other: "" });
    expect(r.status).toBe(400);
    expect((await db.col.preowned().findOne({ _id: id }))!.category_other).toBe("Fans & coolers");
    // a named listing moved to Other must be named
    r = await patch(buyer, `/api/preowned/${catan}`, { category: "Electronics" });
    expect(r.status).toBe(200);
    expect((await db.col.preowned().findOne({ _id: catan }))!.category_other).toBeNull();
    r = await patch(buyer, `/api/preowned/${catan}`, { category: "Other" });
    expect(r.status).toBe(400);
  });

  it("reports: Something else needs details", async () => {
    const target = { target_type: "preowned", target_id: "00000000-0000-4000-8000-0000000001d5" };
    let r = await post(seller, "/api/reports", { ...target, reason: "other" });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/Tell us what is wrong/);
    r = await post(seller, "/api/reports", { ...target, reason: "other", details: "  ok  " });
    expect(r.status).toBe(400);
    r = await post(seller, "/api/reports", {
      ...target,
      reason: "other",
      details: "Photo is of a different fan",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    // other reasons still need no details
    r = await post(other, "/api/reports", { ...target, reason: "spam" });
    expect(r.status).toBe(201);
  });
});
