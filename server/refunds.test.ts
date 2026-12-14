/**
 * Admin-recorded refunds on delivered orders: who may record them, the 0..subtotal cap
 * (also under concurrency), corrections, privacy of the history, net earnings, and how
 * they meet platform-fee bills (an issued bill never changes; an unbilled month uses
 * the refund). Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

describe.skipIf(!MONGO)("order refunds", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let billing: typeof import("./lib/billing");
  const dbName = `cc_test_refunds_${Date.now()}`;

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
  const orders = () => client.db(dbName).collection<Record<string, unknown>>("orders");
  const notes = (userId: string, orderId: string) =>
    client
      .db(dbName)
      .collection("notifications")
      .find({ user_id: userId, order_id: orderId, kind: "order_refund" })
      .sort({ created_at: 1 })
      .toArray();

  let admin: Agent, seller: Agent, buyer: Agent, other: Agent;
  let buyerId: string, sellerId: string;
  let store: string, big: string, small: string;

  async function placeOrder(productId: string) {
    const r = await post(buyer, "/api/orders", {
      university: "diu",
      items: [{ product_id: productId, quantity: 1 }],
      name: "Refund Buyer",
      phone: "01744444444",
      fulfillment: "pickup",
      address: "Hall 2, Room 9",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.ids[0] as string;
  }
  async function deliveredOrder(productId: string) {
    const id = await placeOrder(productId);
    const r = await post(seller, `/api/seller/orders/${id}/status`, { status: "delivered" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return id;
  }
  const refund = (id: string, amount: unknown, extra: object = {}) =>
    post(admin, `/api/admin/orders/${id}/refunds`, {
      amount,
      note: "Buyer returned it; seller paid back by bKash.",
      ...extra,
    });

  beforeAll(async () => {
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    process.env["ADMIN_EMAILS"] = "refund-admin@diu.edu.bd";
    delete process.env["GMAIL_CLIENT_ID"];
    process.env["MONGODB_URI"] ??= MONGO;
    client = new MongoClient(MONGO!);
    await client.connect();
    const db = await import("./lib/db");
    billing = await import("./lib/billing");
    db.setDbForTests(client, dbName);
    await db.ensureIndexes();
    const { createApp } = await import("./app");
    app = createApp();

    admin = await signUp("refund-admin@diu.edu.bd", "Refund Admin");
    await client
      .db(dbName)
      .collection("user")
      .updateOne({ email: "refund-admin@diu.edu.bd" }, { $set: { emailVerified: true } });
    seller = await signUp("refund-seller@diu.edu.bd", "Refund Seller");
    buyer = await signUp("refund-buyer@diu.edu.bd", "Refund Buyer");
    other = await signUp("refund-other@diu.edu.bd", "Not An Admin");
    buyerId = await idOf(buyer);
    sellerId = await idOf(seller);

    let r = await post(seller, "/api/seller/account", {
      university_slug: "diu",
      full_name: "Refund Seller",
      phone: "01755555555",
      department: "CSE",
      batch: "62",
      student_id: "000-00-0002",
      student_id_image: `campuscart/student-id/${sellerId}/card`,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    r = await post(seller, "/api/seller/store", {
      name: "Return Corner",
      description: "Earbuds and chargers for students",
      category: "Electronics",
      contact_number: "01755555555",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    store = r.body.id;
    expect(
      (await post(admin, `/api/admin/stores/${store}/status`, { status: "approved" })).status,
    ).toBe(200);
    const make = async (name: string, price: number) => {
      const p = await post(seller, "/api/seller/products", {
        name,
        category: "Electronics",
        price,
        condition: "new",
        description: "Test listing",
        images: [],
      });
      expect(p.status, JSON.stringify(p.body)).toBe(201);
      return p.body.id as string;
    };
    big = await make("Wireless Earbuds", 4500);
    small = await make("USB Charger", 1000);
  });

  afterAll(async () => {
    delete process.env["ADMIN_EMAILS"];
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  it("only admins can see or record refunds", async () => {
    const id = await deliveredOrder(small);
    expect((await other.get(`/api/admin/orders/${id}/refunds`)).status).toBe(403);
    expect((await post(other, `/api/admin/orders/${id}/refunds`, { amount: 10 })).status).toBe(403);
    expect((await post(seller, `/api/admin/orders/${id}/refunds`, { amount: 10 })).status).toBe(
      403,
    );
    expect((await admin.get(`/api/admin/orders/${crypto.randomUUID()}/refunds`)).status).toBe(404);
    expect((await admin.get("/api/admin/orders/not-an-id/refunds")).status).toBe(404);
    // The admin order list still answers from the admin router.
    expect((await admin.get("/api/admin/orders")).status).toBe(200);
  });

  it("refunds need a delivered order", async () => {
    const id = await placeOrder(small);
    const r = await refund(id, 100);
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/delivered orders/);
    const view = await admin.get(`/api/admin/orders/${id}/refunds`);
    expect(view.body).toMatchObject({ status: "confirmed", refunded_amount: 0, billing: null });
  });

  it("validates the amount and the note", async () => {
    const id = await deliveredOrder(small);
    for (const body of [
      { amount: -5, note: "Paid back by bKash" },
      { amount: 0, note: "Paid back by bKash" },
      { amount: "500", note: "Paid back by bKash" },
      { amount: 100, note: "ok" },
      { amount: 100, note: "Paid back by bKash", kind: "bonus" },
    ])
      expect((await post(admin, `/api/admin/orders/${id}/refunds`, body)).status).toBe(400);
    const untouched = await orders().findOne({ _id: id as never });
    expect(untouched?.["refunded_amount"]).toBeUndefined();
    expect(untouched?.["refunds"]).toBeUndefined();
  });

  let main: string;

  it("records a refund with history, audit and notices, and leaves the order's dates alone", async () => {
    main = await deliveredOrder(big);
    const before = await orders().findOne({ _id: main as never });
    const r = await refund(main, 500);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({
      order_id: main,
      store_name: "Return Corner",
      status: "delivered",
      subtotal: 4500,
      refunded_amount: 500,
      refundable: 4000,
    });
    expect(r.body.refunds).toHaveLength(1);
    expect(r.body.refunds[0]).toMatchObject({
      kind: "refund",
      amount: 500,
      actor_name: "Refund Admin",
      note: "Buyer returned it; seller paid back by bKash.",
    });
    const key = billing.monthKeyOf(before!["delivered_at"] as Date);
    expect(r.body.billing).toMatchObject({ billing_month: key });

    const after = await orders().findOne({ _id: main as never });
    expect(after?.["refunded_amount"]).toBe(500);
    // Billing dates older orders by updated_at: a refund must not move the order.
    expect(after?.["updated_at"]).toEqual(before?.["updated_at"]);
    expect(after?.["delivered_at"]).toEqual(before?.["delivered_at"]);

    const audit = await client
      .db(dbName)
      .collection("admin_audit_log")
      .findOne({ action: "order_refund", target_id: main });
    expect(audit?.["target_type"]).toBe("order");
    expect(audit?.["note"]).toMatch(/^৳500 · Buyer returned it/);

    const [toBuyer] = await notes(buyerId, main);
    expect(toBuyer?.["title"]).toBe("Refund recorded");
    expect(toBuyer?.["body"]).toMatch(/৳500 refund to you/);
    const [toSeller] = await notes(sellerId, main);
    expect(toSeller?.["audience"]).toBe("seller");
    expect(toSeller?.["body"]).toMatch(/৳500 refund to the buyer .*৳500 in total/);
  });

  it("caps the refunded total at the product subtotal", async () => {
    let r = await refund(main, 4000);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ refunded_amount: 4500, refundable: 0 });
    r = await refund(main, 1);
    expect(r.status).toBe(409);
    expect(r.body.error).toBe("This order is already fully refunded.");

    const id = await deliveredOrder(small);
    r = await refund(id, 1000.01);
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/more than the ৳1000 still refundable/);
    r = await refund(id, 999.99);
    expect(r.status).toBe(201);
    expect(r.body.refundable).toBe(0.01);
  });

  it("corrections lower the total but never below zero", async () => {
    let r = await refund(main, 500, {
      kind: "correction",
      note: "Typed 4000, the seller paid back 3500.",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ refunded_amount: 4000, refundable: 500 });
    expect(r.body.refunds.map((e: { kind: string }) => e.kind)).toEqual([
      "refund",
      "refund",
      "correction",
    ]);
    expect(
      await client
        .db(dbName)
        .collection("admin_audit_log")
        .countDocuments({ action: "order_refund_correction", target_id: main }),
    ).toBe(1);
    const buyerNotes = await notes(buyerId, main);
    expect(buyerNotes.at(-1)?.["title"]).toBe("Refund record corrected");
    expect(buyerNotes.at(-1)?.["body"]).toMatch(/৳4000 refunded to you in total/);

    r = await refund(main, 5000, { kind: "correction", note: "Too large a correction." });
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/at most the ৳4000/);
  });

  it("shows buyers and sellers the refunded total, never the history", async () => {
    const mine = await buyer.get("/api/orders");
    expect(mine.status).toBe(200);
    const o = mine.body.find((x: { id: string }) => x.id === main);
    expect(o.refunded_amount).toBe(4000);
    expect(o).not.toHaveProperty("refunds");
    expect(JSON.stringify(mine.body)).not.toContain("paid back by bKash");

    const sold = await seller.get("/api/seller/orders");
    const s = sold.body.find((x: { id: string }) => x.id === main);
    expect(s.refunded_amount).toBe(4000);
    expect(s).not.toHaveProperty("refunds");
    expect(JSON.stringify(sold.body)).not.toContain("paid back by bKash");

    // A never-refunded order says 0, not null or missing.
    const fresh = mine.body.find((x: { refunded_amount: number }) => x.refunded_amount === 0);
    expect(fresh).toBeTruthy();
  });

  it("seller earnings and the admin summary are net of refunds", async () => {
    const r = await seller.get("/api/seller/earnings");
    expect(r.status).toBe(200);
    const t = r.body.transactions.find((x: { order_id: string }) => x.order_id === main);
    expect(t).toMatchObject({ amount: 500, refunded: 4000 });
    const all = await orders()
      .find({ store_id: store, status: "delivered" } as never)
      .toArray();
    const net = all.reduce(
      (n, o) => n + (o["subtotal"] as number) - ((o["refunded_amount"] as number | null) ?? 0),
      0,
    );
    expect(r.body.total_earnings).toBeCloseTo(net, 2);

    const list = await admin.get("/api/admin/orders");
    expect(list.body.summaries[store].deliveredSales).toBeCloseTo(net, 2);
  });

  it("never changes a bill already issued; an unbilled month uses the refund", async () => {
    // January 2027: delivered, billed, then refunded.
    const jan = await deliveredOrder(big);
    await orders().updateOne(
      { _id: jan as never },
      { $set: { delivered_at: new Date("2027-01-15T06:00:00Z") } },
    );
    const storeDoc = await client
      .db(dbName)
      .collection("stores")
      .findOne({ _id: store as never });
    const issued = await billing.invoiceStoreMonth(storeDoc as never, "2027-01");
    expect(issued).toMatchObject({ eligible_sales: 4500, fee: 225 });
    let r = await refund(jan, 1000);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body.billing).toEqual({
      billing_month: "2027-01",
      fee_free: false,
      invoice: { fee: 225, eligible_sales: 4500, status: "pending" },
    });
    const invoice = await client
      .db(dbName)
      .collection("platform_invoices")
      .findOne({ store_id: store, billing_month: "2027-01" });
    expect(invoice).toMatchObject({ fee: 225, eligible_sales: 4500 });
    expect((await notes(sellerId, jan))[0]?.["body"]).toMatch(
      /January 2027 platform-fee bill was already issued and isn't changed/,
    );

    // February 2027: not billed yet, so the bill will use the refund.
    const feb = await deliveredOrder(big);
    await orders().updateOne(
      { _id: feb as never },
      { $set: { delivered_at: new Date("2027-02-10T06:00:00Z") } },
    );
    r = await refund(feb, 500);
    expect(r.body.billing).toEqual({ billing_month: "2027-02", fee_free: false, invoice: null });
    const sales = await billing.eligibleSales(
      store,
      billing.monthStart("2027-02"),
      billing.monthEnd("2027-02"),
    );
    expect(sales).toEqual({ sales: 4000, orders: 1 });
    expect((await notes(sellerId, feb))[0]?.["body"]).toMatch(
      /your February 2027 platform fee use the new amount/,
    );

    // Before charging starts (December 2026 is free) nothing about fees changes.
    const dec = await deliveredOrder(small);
    await orders().updateOne(
      { _id: dec as never },
      { $set: { delivered_at: new Date("2026-12-20T06:00:00Z") } },
    );
    r = await refund(dec, 100);
    expect(r.body.billing).toEqual({ billing_month: "2026-12", fee_free: true, invoice: null });
  });

  it("two admins at once can't push the total past the subtotal", async () => {
    const id = await deliveredOrder(small);
    const results = await Promise.all([refund(id, 600), refund(id, 600)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const o = await orders().findOne({ _id: id as never });
    expect(o?.["refunded_amount"]).toBe(600);
    expect(o?.["refunds"]).toHaveLength(1);
  });

  it("keeps at most 20 entries per order", async () => {
    const id = await deliveredOrder(small);
    for (let i = 0; i < 20; i++) expect((await refund(id, 1)).status).toBe(201);
    const r = await refund(id, 1);
    expect(r.status).toBe(409);
    expect(r.body.error).toMatch(/most refund entries/);
    expect((await orders().findOne({ _id: id as never }))?.["refunded_amount"]).toBe(20);
  });
});
