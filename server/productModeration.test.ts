/**
 * Admin product moderation: a hidden product disappears from every buyer-facing path
 * (lists, store counts, reviews, search, chat, featuring, payment options, checkout),
 * the seller sees why and is notified, can't undo it, and every change is audited.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

describe.skipIf(!MONGO)("product moderation", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  const dbName = `cc_test_prodmod_${Date.now()}`;

  type Agent = ReturnType<typeof request.agent>;
  const post = (a: Agent, url: string, body?: object) =>
    a
      .post(url)
      .set("origin", ORIGIN)
      .send(body ?? {});

  async function signUp(email: string, name: string) {
    const a = request.agent(app);
    const r = await post(a, "/api/auth/sign-up/email", {
      email,
      password: "password123",
      confirmPassword: "password123",
      name,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return a;
  }

  let admin: Agent, seller: Agent, buyer: Agent, stranger: Agent;
  let store: string, hidden: string, other: string;

  beforeAll(async () => {
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    process.env["ADMIN_EMAILS"] = "mod-admin@diu.edu.bd";
    delete process.env["GMAIL_CLIENT_ID"];
    process.env["MONGODB_URI"] ??= MONGO;
    client = new MongoClient(MONGO!);
    await client.connect();
    db = await import("./lib/db");
    db.setDbForTests(client, dbName);
    await db.ensureIndexes();
    const { createApp } = await import("./app");
    app = createApp();

    admin = await signUp("mod-admin@diu.edu.bd", "Moderator");
    await client
      .db(dbName)
      .collection("user")
      .updateOne({ email: "mod-admin@diu.edu.bd" }, { $set: { emailVerified: true } });
    seller = await signUp("gadget-seller@diu.edu.bd", "Gadget Seller");
    buyer = await signUp("gadget-buyer@diu.edu.bd", "Gadget Buyer");
    stranger = await signUp("stranger@diu.edu.bd", "Stranger");

    const uid = (await seller.get("/api/me")).body.id as string;
    let r = await post(seller, "/api/seller/account", {
      university_slug: "diu",
      full_name: "Gadget Seller",
      phone: "01711111111",
      department: "CSE",
      batch: "60",
      student_id: "221-15-0002",
      student_id_image: `campuscart/student-id/${uid}/card`,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    r = await post(seller, "/api/seller/store", {
      name: "Gadget Corner",
      description: "Chargers and cables for students",
      category: "Electronics",
      contact_number: "01711111111",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    store = r.body.id;
    r = await post(admin, `/api/admin/stores/${store}/status`, { status: "approved" });
    expect(r.status).toBe(200);

    const product = async (name: string) => {
      const p = await post(seller, "/api/seller/products", {
        name,
        category: "Electronics",
        price: 450,
        condition: "new",
        description: "Fast charging",
        images: [],
      });
      expect(p.status, JSON.stringify(p.body)).toBe(201);
      return p.body.id as string;
    };
    hidden = await product("Counterfeit Charger");
    other = await product("Genuine Cable");
  });

  afterAll(async () => {
    delete process.env["ADMIN_EMAILS"];
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  const publicIds = async () =>
    ((await request(app).get("/api/products?university=diu")).body as Array<{ id: string }>).map(
      (p) => p.id,
    );
  const moderate = (id: string, body: object) =>
    post(admin, `/api/admin/products/${id}/moderation`, body);
  const sellerNotes = async (kind: string) =>
    (
      (await seller.get("/api/notifications?audience=seller")).body as Array<{
        kind: string;
        body: string;
      }>
    ).filter((n) => n.kind === kind);

  it("keeps moderation notes out of public listings", async () => {
    // Hide and restore the other product so it carries moderation fields.
    expect((await moderate(other, { action: "hide", reason: "Checking the listing" })).status).toBe(
      200,
    );
    expect((await moderate(other, { action: "show" })).status).toBe(200);
    const r = await request(app).get("/api/products?university=diu");
    expect(r.body.map((p: { id: string }) => p.id).sort()).toEqual([hidden, other].sort());
    expect(JSON.stringify(r.body)).not.toMatch(/moderat/);
  });

  it("hides a product from every buyer-facing path", async () => {
    const r = await moderate(hidden, { action: "hide", reason: "Reported as a counterfeit item" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({
      id: hidden,
      moderation: "hidden",
      moderation_reason: "Reported as a counterfeit item",
      store_name: "Gadget Corner",
    });

    expect(await publicIds()).toEqual([other]);
    const stores = await request(app).get("/api/stores?university=diu");
    expect(stores.body.find((s: { id: string }) => s.id === store).product_count).toBe(1);
    const card = await request(app).get(`/api/stores/${store}?university=diu`);
    expect(card.body.product_count).toBe(1);
    expect((await request(app).get(`/api/products/${hidden}/reviews?university=diu`)).body).toEqual(
      [],
    );
    const search = await request(app).get("/api/search?university=diu&q=charger");
    expect(search.body.marketplace).toEqual([]);

    expect(
      (await post(buyer, "/api/chat/open", { product_id: hidden, university: "diu" })).status,
    ).toBe(400);
    const options = await post(buyer, "/api/orders/payment-options", { product_ids: [hidden] });
    expect(options.body).toEqual([]);
    const order = await post(buyer, "/api/orders", {
      university: "diu",
      items: [{ product_id: hidden, quantity: 1 }],
      name: "Buyer",
      phone: "01700000000",
      address: "Hall 2, Room 7",
    });
    expect(order.status).toBe(400);
    expect(order.body.error).toContain("no longer available");
    expect(await db.col.orders().countDocuments({})).toBe(0);

    const featurable = await admin.get("/api/admin/featurable-products");
    expect(featurable.body.map((p: { id: string }) => p.id)).toEqual([other]);
    expect(
      (
        await post(admin, "/api/admin/feature", {
          kind: "product",
          id: hidden,
          universitySlug: "diu",
        })
      ).status,
    ).toBe(400);
  });

  it("shows the seller why, notifies them once, and doesn't let them undo it", async () => {
    const mine = await seller.get("/api/seller/products");
    const p = mine.body.find((x: { id: string }) => x.id === hidden);
    expect(p).toMatchObject({
      moderation: "hidden",
      moderation_reason: "Reported as a counterfeit item",
    });

    // Hiding again changes nothing and sends no second notification.
    expect((await moderate(hidden, { action: "hide", reason: "Again, same item" })).status).toBe(
      200,
    );
    const notes = await sellerNotes("product_hidden");
    expect(notes.filter((n) => n.body.includes("Counterfeit Charger"))).toHaveLength(1);
    expect(notes[0]!.body).toContain("Reported as a counterfeit item");

    // The seller can edit the listing, but the moderation field isn't theirs.
    const edit = await seller
      .patch(`/api/seller/products/${hidden}`)
      .set("origin", ORIGIN)
      .send({ name: "Charger (original)", is_active: true, moderation: "visible" });
    expect(edit.status).toBe(200);
    const doc = await db.col.products().findOne({ _id: hidden });
    expect(doc?.name).toBe("Charger (original)");
    expect(doc?.moderation).toBe("hidden");
    expect(await publicIds()).toEqual([other]);
  });

  it("lists, filters and audits moderation for admins", async () => {
    const list = await admin.get("/api/admin/products").query({ status: "hidden" });
    expect(list.status).toBe(200);
    expect(list.body.products.map((p: { id: string }) => p.id)).toEqual([hidden]);
    const byStore = await admin.get("/api/admin/products").query({ q: "gadget corner" });
    expect(byStore.body.total).toBe(2);
    const audit = await admin.get(`/api/admin/products/${hidden}/audit`);
    expect(audit.body.map((a: { action: string }) => a.action)).toEqual(["product_hide"]);
    expect(audit.body[0]).toMatchObject({
      actor_name: "Moderator",
      note: "Reported as a counterfeit item",
    });
  });

  it("restores a product and tells the seller", async () => {
    const r = await moderate(hidden, { action: "show" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ moderation: "visible", moderation_reason: null });
    expect((await publicIds()).sort()).toEqual([hidden, other].sort());
    // Positive controls for the paths checked above: they work again once restored.
    const search = await request(app).get("/api/search?university=diu&q=charger");
    expect(search.body.marketplace.map((p: { id: string }) => p.id)).toEqual([hidden]);
    expect(
      (await post(buyer, "/api/chat/open", { product_id: hidden, university: "diu" })).status,
    ).toBe(201); // a new conversation
    const options = await post(buyer, "/api/orders/payment-options", { product_ids: [hidden] });
    expect(options.body.map((o: { store_id: string }) => o.store_id)).toEqual([store]);
    expect(await sellerNotes("product_restored")).toHaveLength(2); // other + this one
    const audit = await admin.get(`/api/admin/products/${hidden}/audit`);
    expect(audit.body.map((a: { action: string }) => a.action)).toEqual([
      "product_show",
      "product_hide",
    ]);
  });

  it("validates input and is admin-only", async () => {
    expect((await moderate(hidden, { action: "hide" })).status).toBe(400);
    expect((await moderate(hidden, { action: "hide", reason: "bad" })).status).toBe(400);
    expect((await moderate("not-a-uuid", { action: "show" })).status).toBe(400);
    expect(
      (await moderate("00000000-0000-4000-8000-000000000000", { action: "show" })).status,
    ).toBe(404);
    expect((await stranger.get("/api/admin/products")).status).toBe(403);
    expect(
      (
        await post(stranger, `/api/admin/products/${hidden}/moderation`, {
          action: "hide",
          reason: "Not allowed to do this",
        })
      ).status,
    ).toBe(403);
    expect((await db.col.products().findOne({ _id: hidden }))?.moderation).toBe("visible");
  });
});
