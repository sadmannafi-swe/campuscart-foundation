/**
 * DIU public launch guarantees, under the default (launch) configuration:
 * - only DIU is open: closed campuses (NSU, BRAC, EWU, DU) are refused by the API for
 *   the catalogue, stores, orders, seller registration and Pre-Owned listings;
 * - a store that hasn't saved delivery settings is pickup only;
 * - Moderators see orders without payment records (TrxIDs, wallet and sender numbers);
 * - the seller's new-order notice says when an online payment is waiting to be checked.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";
import { UNIVERSITIES, isOpenUniversity } from "../shared/universities";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";
const CLOSED = ["nsu", "brac", "ewu", "du"];

describe("launch configuration (no database)", () => {
  it("opens DIU only, and keeps the other campuses defined for later", () => {
    expect(UNIVERSITIES.filter((u) => u.is_open).map((u) => u.slug)).toEqual(["diu"]);
    for (const slug of CLOSED) {
      expect(UNIVERSITIES.some((u) => u.slug === slug)).toBe(true);
      expect(isOpenUniversity(slug)).toBe(false);
    }
    expect(isOpenUniversity("diu")).toBe(true);
    expect(isOpenUniversity(undefined)).toBe(false);
  });
});

describe.skipIf(!MONGO)("DIU public launch (API)", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  const dbName = `cc_launch_${Date.now()}`;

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
  const put = (a: Agent, url: string, body: object) => a.put(url).set("origin", ORIGIN).send(body);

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

  const sellerAccount = (uid: string, university_slug: string) => ({
    university_slug,
    full_name: "Store Owner",
    phone: "01711111111",
    department: "CSE",
    batch: "60",
    student_id: "221-15-0001",
    student_id_image: `campuscart/student-id/${uid}/card`,
  });

  let admin: Agent, buyer: Agent, seller: Agent, mod: Agent;
  let sellerId: string, store: string, pen: string;

  it("sets up an admin, a buyer, an approved DIU store and a Moderator", async () => {
    admin = await signUp("admin@diu.edu.bd", "Admin");
    await client
      .db(dbName)
      .collection("user")
      .updateOne({ email: "admin@diu.edu.bd" }, { $set: { emailVerified: true } });
    buyer = await signUp("buyer@diu.edu.bd", "Buyer One");
    seller = await signUp("seller@diu.edu.bd", "Seller");
    sellerId = await userIdOf(seller);

    let r = await post(seller, "/api/seller/account", sellerAccount(sellerId, "diu"));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    r = await post(seller, "/api/seller/store", {
      name: "Pen House",
      description: "Things students need on campus",
      category: "Electronics",
      contact_number: "01711111111",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    store = r.body.id;
    expect(
      (await post(admin, `/api/admin/stores/${store}/status`, { status: "approved" })).status,
    ).toBe(200);
    r = await post(seller, "/api/seller/products", {
      name: "Gel Pen Pack",
      category: "stationery",
      price: 100,
      condition: "new",
      online_payment: true,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    pen = r.body.id;

    mod = await signUp("mod@gmail.com", "Mod Person");
    r = await post(admin, "/api/admin/roles", { email: "mod@gmail.com", role: "moderator" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    r = await put(mod, "/api/account/staff/profile", {
      full_name: "Mod Person",
      phone: "01812345678",
      university_slug: "diu",
      department: "CSE",
      affiliation: "student",
      id_number: "221-15-9999",
      confirm: true,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  });

  it("a Moderator can mark the role notice as read (its id isn't a plain UUID)", async () => {
    const modId = await userIdOf(mod);
    const notes = (await mod.get("/api/notifications")).body as { id: string; read_at: unknown }[];
    const role = notes.find((n) => n.id.startsWith("staff-role-"));
    expect(role, JSON.stringify(notes)).toBeTruthy();
    const r = await post(mod, "/api/notifications/read", { ids: notes.map((n) => n.id) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await db.col.notifications().countDocuments({ user_id: modId, read_at: null })).toBe(0);
  });

  describe("only DIU is open", () => {
    it("serves the DIU catalogue and refuses closed campuses", async () => {
      expect((await request(app).get("/api/products?university=diu")).status).toBe(200);
      for (const slug of CLOSED) {
        for (const url of [`/api/products?university=${slug}`, `/api/stores?university=${slug}`]) {
          const r = await request(app).get(url);
          expect(r.status, url).toBe(400);
        }
      }
    });

    it("refuses orders, seller registration and Pre-Owned listings for a closed campus", async () => {
      let r = await post(buyer, "/api/orders", {
        university: "nsu",
        items: [{ product_id: pen, quantity: 1 }],
        name: "Buyer",
        phone: "01700000000",
        fulfillment: "pickup",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(400);

      const other = await signUp("nsu-seller@gmail.com", "NSU Seller");
      const otherId = await userIdOf(other);
      r = await post(other, "/api/seller/account", sellerAccount(otherId, "nsu"));
      expect(r.status, JSON.stringify(r.body)).toBe(400);
      expect(await db.col.sellers().countDocuments({ user_id: otherId })).toBe(0);

      const buyerId = await userIdOf(buyer);
      r = await post(buyer, "/api/preowned", {
        university_slug: "nsu",
        title: "Casio FX-991 calculator",
        description: "Used for two semesters, works perfectly.",
        category: "Electronics",
        price: 900,
        condition: "good",
        images: [
          `https://res.cloudinary.com/testcloud/image/upload/v1/campuscart/preowned/${buyerId}/a.jpg`,
        ],
        location: "Hall 2",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(400);
    });
  });

  describe("delivery before the seller sets it up", () => {
    it("an unconfigured store offers pickup only, and the API enforces it", async () => {
      const opts = (await post(buyer, "/api/orders/payment-options", { product_ids: [pen] })).body;
      expect(opts[0].delivery.zones).toEqual([]);
      expect(opts[0].delivery.pickup).toBe(true);

      const base = {
        university: "diu",
        items: [{ product_id: pen, quantity: 1 }],
        name: "Buyer",
        phone: "01700000000",
      };
      for (const body of [
        { ...base, address: "Hall 2, Room 7" },
        { ...base, fulfillment: "delivery", zone: "dattapara", address: "House 1" },
        { ...base, fulfillment: "delivery", zone: "hall", hall: "rasg_1" },
      ])
        expect((await post(buyer, "/api/orders", body)).status).toBe(400);
      const r = await post(buyer, "/api/orders", { ...base, fulfillment: "pickup" });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const o = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(o).toMatchObject({ shipping_fee: 0, total: 100, fulfillment: { method: "pickup" } });
    });

    it("once the seller saves zones, only those zones are offered", async () => {
      const r = await patch(seller, "/api/seller/store", {
        delivery: { zones: { dattapara: { charge: 30, free: false, active: true } }, pickup: true },
        payment_methods: { bkash: { account_type: "personal", number: "01883240000" } },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const opts = (await post(buyer, "/api/orders/payment-options", { product_ids: [pen] })).body;
      expect(opts[0].delivery.zones.map((z: { key: string }) => z.key)).toEqual(["dattapara"]);
    });
  });

  describe("payment records stay with Admins", () => {
    let order: string;
    it("an online order notifies the seller that a payment is waiting to be checked", async () => {
      const r = await post(buyer, "/api/orders", {
        university: "diu",
        items: [{ product_id: pen, quantity: 1 }],
        name: "Buyer",
        phone: "01700000000",
        fulfillment: "delivery",
        zone: "dattapara",
        address: "House 4, Road 2",
        payment_method: "bkash",
        payer_number: "01811223344",
        trx_ids: { [store]: "TRXLAUNCH01" },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      order = r.body.ids[0];
      const note = await db.col
        .notifications()
        .findOne({ user_id: sellerId, kind: "new_order", order_id: order });
      expect(note?.body).toMatch(/bKash payment to verify/);
    });

    it("Admins see the TrxID; Moderators can't read order or payment records", async () => {
      type Row = { order: { id: string; payment: Record<string, unknown> | null } };
      const asAdmin = ((await admin.get("/api/admin/orders")).body.orders as Row[]).find(
        (x) => x.order.id === order,
      )!;
      expect(asAdmin.order.payment).toMatchObject({ method: "bkash", trx_id: "TRXLAUNCH01" });

      for (const url of [
        "/api/admin/orders",
        `/api/admin/orders/${order}/refunds`,
        "/api/admin/order-payments?status=pending_verification",
      ]) {
        const res = await mod.get(url);
        expect(res.status, url).toBe(403);
        expect(JSON.stringify(res.body)).not.toMatch(/TRXLAUNCH01|01811223344|01883240000/);
      }
      // ...and buyers or visitors never reach them either.
      expect((await buyer.get("/api/admin/orders")).status).toBe(403);
      expect((await request(app).get("/api/admin/orders")).status).toBe(401);
    });
  });
  describe("8 MB image limit is enforced by the API", () => {
    const MB = 1024 * 1024;
    let cloud: typeof import("./lib/cloudinary");
    beforeAll(async () => {
      cloud = await import("./lib/cloudinary");
    });
    afterAll(() => cloud.setUploadSizeProbe(null));
    const img = (name: string) =>
      `https://res.cloudinary.com/testcloud/image/upload/v1/campuscart/product/${sellerId}/${name}.jpg`;

    it("rejects an oversized product image that skipped the browser check", async () => {
      cloud.setUploadSizeProbe(async (url) => (url.includes("big") ? 9 * MB : 2 * MB));
      let r = await patch(seller, `/api/seller/products/${pen}`, { images: [img("big")] });
      expect(r.status, JSON.stringify(r.body)).toBe(400);
      expect(r.body.error).toMatch(/8 MB/);
      expect((await db.col.products().findOne({ _id: pen }))?.images ?? []).not.toContain(
        img("big"),
      );
      r = await patch(seller, `/api/seller/products/${pen}`, { images: [img("ok")] });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect((await db.col.products().findOne({ _id: pen }))?.images).toEqual([img("ok")]);
    });

    it("rejects an oversized private photo (profile photo, payment screenshot)", async () => {
      cloud.setUploadSizeProbe(async () => 8 * MB + 1);
      let r = await patch(seller, "/api/seller/account", {
        avatar_id: `campuscart/avatar/${sellerId}/face`,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(400);
      const buyerId = await userIdOf(buyer);
      r = await post(buyer, "/api/orders", {
        university: "diu",
        items: [{ product_id: pen, quantity: 1 }],
        name: "Buyer",
        phone: "01700000000",
        fulfillment: "pickup",
        payment_method: "bkash",
        payer_number: "01811223344",
        trx_ids: { [store]: "TRXBIGPROOF1" },
        proof_ids: { [store]: `campuscart/payment-proof/${buyerId}/shot` },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(400);
      expect(await db.col.orders().countDocuments({ "payment.trx_id": "TRXBIGPROOF1" })).toBe(0);
    });

    it("an image exactly at the limit, or of unknown size, is accepted", async () => {
      cloud.setUploadSizeProbe(async () => 8 * MB);
      expect(
        (await patch(seller, `/api/seller/products/${pen}`, { images: [img("edge")] })).status,
      ).toBe(200);
      cloud.setUploadSizeProbe(async () => null);
      expect(
        (await patch(seller, `/api/seller/products/${pen}`, { images: [img("ok")] })).status,
      ).toBe(200);
    });
  });
});
