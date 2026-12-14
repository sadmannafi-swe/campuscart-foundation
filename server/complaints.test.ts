/**
 * Marketplace complaints: who may file what, abuse limits, privacy (reporter + admins
 * only, no internal notes for the reporter), the admin workflow with notifications and
 * audit, and anonymising on account deletion.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

describe.skipIf(!MONGO)("marketplace complaints", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  let lib: typeof import("./lib/complaints");
  const dbName = `cc_test_complaints_${Date.now()}`;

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
  const idOf = async (a: Agent) => (await a.get("/api/me")).body.id as string;

  let admin: Agent, seller: Agent, buyer: Agent, other: Agent;
  let buyerId: string;
  let store: string, product: string, product2: string, order: string;

  beforeAll(async () => {
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    process.env["ADMIN_EMAILS"] = "complaints-admin@diu.edu.bd";
    delete process.env["GMAIL_CLIENT_ID"];
    process.env["MONGODB_URI"] ??= MONGO;
    client = new MongoClient(MONGO!);
    await client.connect();
    db = await import("./lib/db");
    lib = await import("./lib/complaints");
    db.setDbForTests(client, dbName);
    await db.ensureIndexes();
    const { createApp } = await import("./app");
    app = createApp();

    admin = await signUp("complaints-admin@diu.edu.bd", "Queue Admin");
    await client
      .db(dbName)
      .collection("user")
      .updateOne({ email: "complaints-admin@diu.edu.bd" }, { $set: { emailVerified: true } });
    seller = await signUp("shop-owner@diu.edu.bd", "Shop Owner");
    buyer = await signUp("unhappy-buyer@diu.edu.bd", "Unhappy Buyer");
    other = await signUp("someone-else@diu.edu.bd", "Someone Else");
    buyerId = await idOf(buyer);

    const uid = await idOf(seller);
    let r = await post(seller, "/api/seller/account", {
      university_slug: "diu",
      full_name: "Shop Owner",
      phone: "01722222222",
      department: "CSE",
      batch: "61",
      student_id: "000-00-0001",
      student_id_image: `campuscart/student-id/${uid}/card`,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    r = await post(seller, "/api/seller/store", {
      name: "Quick Gadgets",
      description: "Phone accessories for students",
      category: "Electronics",
      contact_number: "01722222222",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    store = r.body.id;
    expect(
      (await post(admin, `/api/admin/stores/${store}/status`, { status: "approved" })).status,
    ).toBe(200);
    const make = async (name: string) => {
      const p = await post(seller, "/api/seller/products", {
        name,
        category: "Electronics",
        price: 300,
        condition: "new",
        description: "Test listing",
        images: [],
      });
      expect(p.status, JSON.stringify(p.body)).toBe(201);
      return p.body.id as string;
    };
    product = await make("Fake Earbuds");
    product2 = await make("Phone Case");
    const o = await post(buyer, "/api/orders", {
      university: "diu",
      items: [{ product_id: product2, quantity: 1 }],
      name: "Unhappy Buyer",
      phone: "01733333333",
      fulfillment: "pickup",
      address: "Hall 1, Room 3",
    });
    expect(o.status, JSON.stringify(o.body)).toBe(201);
    order = o.body.ids[0];
  });

  afterAll(async () => {
    delete process.env["ADMIN_EMAILS"];
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  const file = (a: Agent, target_type: string, target_id: string, category: string, extra = {}) =>
    post(a, "/api/complaints", {
      target_type,
      target_id,
      category,
      description: "The earbuds are clearly a copy of a famous brand.",
      ...extra,
    });
  const notes = async (a: Agent, kind: string) =>
    (
      (await a.get("/api/notifications?audience=buyer")).body as Array<{
        kind: string;
        title: string;
        body: string;
      }>
    ).filter((n) => n.kind === kind);

  it("needs a sign-in and only accepts listed reasons and real targets", async () => {
    expect((await request(app).post("/api/complaints").set("origin", ORIGIN).send({})).status).toBe(
      401,
    );
    // A reason from another target type, and a description that is too short.
    let r = await file(buyer, "product", product, "not_delivered");
    expect(r.status).toBe(400);
    r = await file(buyer, "product", product, "counterfeit", { description: "bad" });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain("at least 10 characters");
    r = await file(buyer, "product", crypto.randomUUID(), "counterfeit");
    expect(r.status).toBe(404);
    // Sellers can't report their own listings or store.
    expect((await file(seller, "product", product, "counterfeit")).status).toBe(400);
    expect((await file(seller, "store", store, "scam")).status).toBe(400);
    // Order complaints: the buyer of that order only; others get the same 404 as a missing one.
    expect((await file(other, "order", order, "not_delivered")).status).toBe(404);
    expect(await db.col.complaints().countDocuments({})).toBe(0);
  });

  it("files product, store and order complaints, one open complaint per target", async () => {
    const p = await file(buyer, "product", product, "counterfeit");
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    expect(p.body).toMatchObject({
      target_type: "product",
      target_label: "Fake Earbuds",
      category: "counterfeit",
      status: "open",
      resolution_note: null,
    });
    expect(p.body.timeline).toEqual([{ status: "open", at: expect.any(String) }]);
    // The reporter's view never carries ids of other people or admin fields.
    expect(Object.keys(p.body)).not.toContain("reporter_id");
    expect(Object.keys(p.body)).not.toContain("history");

    const again = await file(buyer, "product", product, "misleading");
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("COMPLAINT_ALREADY_OPEN");

    const s = await file(buyer, "store", store, "unresponsive");
    expect(s.status).toBe(201);
    expect(s.body.target_label).toBe("Quick Gadgets");
    const o = await file(buyer, "order", order, "not_delivered");
    expect(o.status).toBe(201);
    expect(o.body.target_label).toBe(
      `Order #${order.slice(0, 8).toUpperCase()} from Quick Gadgets`,
    );

    // Another buyer may complain about the same product.
    expect((await file(other, "product", product, "counterfeit")).status).toBe(201);

    const mine = (await buyer.get("/api/complaints")).body as Array<{
      target_type: string;
      created_at: string;
    }>;
    expect(mine.map((c) => c.target_type).sort()).toEqual(["order", "product", "store"]);
    // Newest first.
    const times = mine.map((c) => Date.parse(c.created_at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect((await seller.get("/api/complaints")).body).toEqual([]);
  });

  it("caps complaints per day", async () => {
    const reporter = await signUp("busy-reporter@diu.edu.bd", "Busy Reporter");
    const rid = await idOf(reporter);
    const now = new Date();
    await db.col.complaints().insertMany(
      Array.from({ length: lib.COMPLAINTS_PER_DAY }, (_, i) => ({
        _id: crypto.randomUUID(),
        university_slug: "diu",
        target_type: "store" as const,
        target_id: crypto.randomUUID(),
        target_label: `Store ${i}`,
        store_id: null,
        reporter_id: rid,
        category: "scam" as const,
        description: "Seeded complaint for the daily cap",
        status: "dismissed" as const,
        resolution_note: "Seeded",
        history: [],
        closed_at: now,
        created_at: now,
        updated_at: now,
      })),
    );
    const r = await file(reporter, "store", store, "scam");
    expect(r.status).toBe(429);
    expect(r.body.error).toContain("try again tomorrow");
  });

  it("is admin-only on the admin side", async () => {
    expect((await buyer.get("/api/admin/complaints")).status).toBe(403);
    expect((await request(app).get("/api/admin/complaints")).status).toBe(401);
    const id = ((await buyer.get("/api/complaints")).body as Array<{ id: string }>)[0]!.id;
    expect(
      (await post(buyer, `/api/admin/complaints/${id}/status`, { status: "in_review" })).status,
    ).toBe(403);
  });

  it("runs the admin workflow with reporter notifications and an audit trail", async () => {
    const list = await admin.get("/api/admin/complaints?status=open&type=product");
    expect(list.status).toBe(200);
    expect(list.body.counts.open).toBe(4);
    expect(list.body.total).toBe(2);
    // The queue is oldest first.
    const ids = list.body.complaints.map((c: { id: string }) => c.id);
    const mineId = (
      (await buyer.get("/api/complaints")).body as Array<{
        id: string;
        target_type: string;
      }>
    ).find((c) => c.target_type === "product")!.id;
    expect(ids[0]).toBe(mineId);
    expect(list.body.complaints[0]).toMatchObject({
      reporter_name: "Unhappy Buyer",
      store_name: "Quick Gadgets",
      target_label: "Fake Earbuds",
    });

    let d = await admin.get(`/api/admin/complaints/${mineId}`);
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({
      reporter_email: "unhappy-buyer@diu.edu.bd",
      target_state: "Product is live in the marketplace",
      other_open_on_target: 1,
      reporter_total: 3,
    });

    // Start the review: the reporter is told, the internal note stays internal.
    d = await post(admin, `/api/admin/complaints/${mineId}/status`, {
      status: "in_review",
      note: "Asked the seller for the invoice",
    });
    expect(d.status, JSON.stringify(d.body)).toBe(200);
    expect(d.body.status).toBe("in_review");
    expect(await notes(buyer, "complaint_in_review")).toHaveLength(1);
    d = await post(admin, `/api/admin/complaints/${mineId}/notes`, {
      note: "Seller says it is genuine; no proof yet",
    });
    expect(d.status).toBe(200);
    expect(d.body.history.map((h: { action: string }) => h.action)).toEqual([
      "created",
      "in_review",
      "note",
    ]);
    expect(d.body.history[2].actor_name).toBe("Queue Admin");

    // Hiding the product shows up in the target state.
    await post(admin, `/api/admin/products/${product}/moderation`, {
      action: "hide",
      reason: "Counterfeit brand reported",
    });
    d = await admin.get(`/api/admin/complaints/${mineId}`);
    expect(d.body.target_state).toBe("Product is hidden by an admin");

    // Resolving needs a note the reporter sees.
    expect(
      (await post(admin, `/api/admin/complaints/${mineId}/status`, { status: "resolved" })).status,
    ).toBe(400);
    d = await post(admin, `/api/admin/complaints/${mineId}/status`, {
      status: "resolved",
      note: "We removed the listing and warned the seller.",
    });
    expect(d.status).toBe(200);
    const resolved = await notes(buyer, "complaint_resolved");
    expect(resolved).toHaveLength(1);
    expect(resolved[0]!.body).toContain("We removed the listing and warned the seller.");
    expect(resolved[0]!.body).toContain("“Fake Earbuds”");
    // Closed: can't be resolved twice.
    expect(
      (
        await post(admin, `/api/admin/complaints/${mineId}/status`, {
          status: "dismissed",
          note: "Changing my mind",
        })
      ).status,
    ).toBe(409);

    // The reporter sees the answer and the status steps, never the internal notes.
    const mine = ((await buyer.get("/api/complaints")).body as Array<Record<string, unknown>>).find(
      (c) => c["id"] === mineId,
    )!;
    expect(mine["resolution_note"]).toBe("We removed the listing and warned the seller.");
    expect((mine["timeline"] as Array<{ status: string }>).map((t) => t.status)).toEqual([
      "open",
      "in_review",
      "resolved",
    ]);
    expect(JSON.stringify(mine)).not.toContain("invoice");
    expect(JSON.stringify(mine)).not.toContain("Queue Admin");

    // Once closed, the reporter may complain about the same product again.
    const doc = await db.col.complaints().findOne({ _id: mineId });
    expect(doc?.open_key).toBeUndefined();

    // Reopening restores the lock and tells the reporter.
    d = await post(admin, `/api/admin/complaints/${mineId}/status`, { status: "in_review" });
    expect(d.status).toBe(200);
    expect(d.body).toMatchObject({ status: "in_review", resolution_note: null });
    expect(await notes(buyer, "complaint_reopened")).toHaveLength(1);
    expect((await db.col.complaints().findOne({ _id: mineId }))?.open_key).toBe(
      `${buyerId}:product:${product}`,
    );

    const audit = await db.col
      .adminAudit()
      .find({ target_type: "complaint", target_id: mineId })
      .sort({ created_at: 1 })
      .toArray();
    expect(audit.map((a) => a.action)).toEqual([
      "complaint_in_review",
      "complaint_note",
      "complaint_resolved",
      "complaint_reopened",
    ]);
  });

  it("won't reopen a complaint when the reporter has a newer open one about the same thing", async () => {
    const storeComplaint = (
      (await buyer.get("/api/complaints")).body as Array<{
        id: string;
        target_type: string;
      }>
    ).find((c) => c.target_type === "store")!.id;
    expect(
      (
        await post(admin, `/api/admin/complaints/${storeComplaint}/status`, {
          status: "dismissed",
          note: "The seller replied to you in chat.",
        })
      ).status,
    ).toBe(200);
    expect((await notes(buyer, "complaint_dismissed"))[0]!.title).toBe("Your complaint was closed");
    expect((await file(buyer, "store", store, "unresponsive")).status).toBe(201);
    const r = await post(admin, `/api/admin/complaints/${storeComplaint}/status`, {
      status: "in_review",
    });
    expect(r.status).toBe(409);
    expect(r.body.error).toContain("newer open complaint");
  });

  it("anonymises the reporter when their account is deleted", async () => {
    const { scrubUserData } = await import("./lib/accountDeletion");
    const reporter = await signUp("leaving-user@diu.edu.bd", "Leaving User");
    const rid = await idOf(reporter);
    expect((await file(reporter, "store", store, "harassment")).status).toBe(201);
    await scrubUserData(rid, "leaving-user@diu.edu.bd");
    expect(await db.col.complaints().countDocuments({ reporter_id: rid })).toBe(0);
    const kept = await db.col.complaints().findOne({ category: "harassment" });
    expect(kept?.reporter_id).toMatch(/^deleted-/);
    expect(kept?.open_key).toBeUndefined();
    const d = await admin.get(`/api/admin/complaints/${kept!._id}`);
    expect(d.body).toMatchObject({ reporter_name: "Deleted user", reporter_email: null });
    // Moving it along still works and notifies no one.
    expect(
      (await post(admin, `/api/admin/complaints/${kept!._id}/status`, { status: "in_review" }))
        .status,
    ).toBe(200);
  });
});
