/**
 * The feature batch end to end against a real MongoDB replica set: chat presence and
 * read receipts, store chats, store contact links (and the private contact number),
 * delivery zones / pickup / cash-out charges recalculated by the server at checkout,
 * seller onboarding while pending, the 3-day "new" window, followed stores with
 * purchase counts, popular searches, the mixed "All" search, and the extended reports.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

describe.skipIf(!MONGO)("Feature batch", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  let presence: typeof import("./lib/presence");
  const dbName = `cc_fb_${Date.now()}`;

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
    presence = await import("./lib/presence");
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

  async function openStore(a: Agent, name: string): Promise<string> {
    const uid = await userIdOf(a);
    let r = await post(a, "/api/seller/account", {
      university_slug: "diu",
      full_name: `${name} Owner`,
      phone: "01711111111",
      department: "CSE",
      batch: "60",
      student_id: "221-15-0001",
      student_id_image: `campuscart/student-id/${uid}/card`,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    r = await post(a, "/api/seller/store", {
      name,
      description: "Things students need on campus",
      category: "Electronics",
      contact_number: "01711111111",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  }

  let admin: Agent, buyer: Agent, seller: Agent, seller2: Agent, newbie: Agent;
  let buyerId: string, sellerId: string;
  let store: string, store2: string, pendingStore: string;
  let pen: string, lamp: string, draft: string;

  it("sets up an admin, a buyer, two approved stores and a pending one", async () => {
    admin = await signUp("admin@diu.edu.bd", "Admin");
    await client
      .db(dbName)
      .collection("user")
      .updateOne({ email: "admin@diu.edu.bd" }, { $set: { emailVerified: true } });
    buyer = await signUp("buyer@diu.edu.bd", "Buyer One");
    seller = await signUp("seller@diu.edu.bd", "Seller");
    seller2 = await signUp("seller2@diu.edu.bd", "Seller Two");
    newbie = await signUp("newbie@diu.edu.bd", "New Seller");
    buyerId = await userIdOf(buyer);
    sellerId = await userIdOf(seller);
    store = await openStore(seller, "Pen House");
    store2 = await openStore(seller2, "Lamp Corner");
    pendingStore = await openStore(newbie, "Brand New Shop");
    for (const id of [store, store2])
      expect(
        (await post(admin, `/api/admin/stores/${id}/status`, { status: "approved" })).status,
      ).toBe(200);
    let r = await post(seller, "/api/seller/products", {
      name: "Gel Pen Pack",
      category: "stationery",
      price: 1000,
      condition: "new",
      online_payment: true,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    pen = r.body.id;
    r = await post(seller2, "/api/seller/products", {
      name: "Desk Lamp",
      category: "electronics",
      price: 500,
      condition: "new",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    lamp = r.body.id;
  });

  // ---- Seller onboarding ---------------------------------------------------

  describe("seller onboarding", () => {
    it("a pending seller sets up the store and adds products; nothing is public", async () => {
      const acc = (await newbie.get("/api/seller/account")).body;
      expect(acc.store.status).toBe("pending");
      expect(acc.store.setup_prompt_seen_at ?? null).toBeNull();
      // the one-time prompt is remembered
      expect((await post(newbie, "/api/seller/store/setup-prompt")).status).toBe(200);
      const after = (await newbie.get("/api/seller/account")).body.store;
      expect(after.setup_prompt_seen_at).toBeTruthy();
      // setup sections save while pending, including the category
      let r = await patch(newbie, "/api/seller/store", {
        category: "Stationery",
        description: "Second-hand course books",
        contact_links: { facebook: "facebook.com/brandnewshop" },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      r = await post(newbie, "/api/seller/products", {
        name: "Physics Notes",
        category: "stationery",
        price: 120,
        condition: "new",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      draft = r.body.id;
      // not public until approved
      expect((await request(app).get(`/api/stores/${pendingStore}?university=diu`)).status).toBe(
        404,
      );
      const listed = (await request(app).get("/api/products?university=diu")).body as Array<{
        id: string;
      }>;
      expect(listed.some((p) => p.id === draft)).toBe(false);
    });

    it("once approved the category is admin-managed (changes are ignored)", async () => {
      await patch(seller, "/api/seller/store", { category: "Stationery" });
      expect((await db.col.stores().findOne({ _id: store }))!.category).toBe("Electronics");
    });
  });

  // ---- Store contact -------------------------------------------------------

  describe("store contact links", () => {
    it("validates links and shows only what the seller provided — never the private number", async () => {
      let r = await patch(seller, "/api/seller/store", {
        contact_links: { facebook: "https://evil.example/facebook.com/x" },
      });
      expect(r.status).toBe(400);
      r = await patch(seller, "/api/seller/store", { contact_links: { phone: "call me" } });
      expect(r.status).toBe(400);
      r = await patch(seller, "/api/seller/store", {
        whatsapp: "1712345678",
        contact_links: {
          phone: "+880 1712-000111",
          instagram: "instagram.com/penhouse",
          others: [{ label: "Linktree", url: "https://linktr.ee/penhouse" }],
        },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const pub = (await request(app).get(`/api/stores/${store}?university=diu`)).body;
      expect(pub.contact_links).toMatchObject({
        phone: "+8801712000111",
        instagram: "https://instagram.com/penhouse",
        others: [{ label: "Linktree", url: "https://linktr.ee/penhouse" }],
      });
      expect(pub.contact_links.facebook ?? null).toBeNull();
      expect(pub.whatsapp).toBe("1712345678");
      // the private contact number from registration is never public
      expect(JSON.stringify(pub)).not.toContain("01711111111");
      expect(pub).not.toHaveProperty("contact_number");
    });
  });

  // ---- Delivery, pickup, cash-out at checkout -----------------------------

  describe("checkout: delivery zones, pickup and cash-out", () => {
    it("rejects invalid delivery settings", async () => {
      for (const delivery of [
        { zones: { dattapara: { charge: -5, free: false, active: true } } },
        { zones: { dattapara: { charge: 10.5, free: false, active: true } } },
        { zones: { nowhere: { charge: 10, free: false, active: true } } },
        { custom: [{ name: "Others", charge: 10, free: false, active: true }] },
        {
          custom: [
            { name: "Bazar", charge: 10, free: false, active: true },
            { name: "bazar", charge: 20, free: false, active: true },
          ],
        },
      ])
        expect((await patch(seller, "/api/seller/store", { delivery })).status).toBe(400);
    });

    it("saves zones, halls, custom zones and pickup, and publishes them to checkout", async () => {
      const r = await patch(seller, "/api/seller/store", {
        delivery: {
          zones: {
            hall: { charge: 0, free: true, active: true },
            dattapara: { charge: 30, free: false, active: true },
            khagan: { charge: 50, free: false, active: false },
          },
          halls: {
            yksg_1: { charge: 20, free: false, active: true },
            rasg_1: { charge: 25, free: true, active: true },
          },
          custom: [{ name: "Ashulia Bazar", charge: 60, free: false, active: true }],
          pickup: true,
        },
        payment_methods: { bkash: { account_type: "personal", number: "01883240000" } },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const opts = (await post(buyer, "/api/orders/payment-options", { product_ids: [pen] })).body;
      const zones = opts[0].delivery.zones as Array<{ key: string; charge: number }>;
      expect(zones.find((z) => z.key === "dattapara")!.charge).toBe(30);
      expect(zones.some((z) => z.key === "khagan")).toBe(false);
      expect(opts[0].delivery.pickup).toBe(true);
    });

    const place = (body: object) =>
      post(buyer, "/api/orders", {
        university: "diu",
        items: [{ product_id: pen, quantity: 1 }],
        name: "Buyer",
        phone: "01700000000",
        ...body,
      });

    it("charges the store's own zone fee (never the client's) and stores the fulfillment", async () => {
      const r = await place({
        fulfillment: "delivery",
        zone: "dattapara",
        address: "House 4, Road 2",
        shipping_fee: 0, // ignored
        total: 1, // ignored
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const o = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(o).toMatchObject({
        subtotal: 1000,
        shipping_fee: 30,
        total: 1030,
        delivery_address: "Dattapara — House 4, Road 2",
        fulfillment: { method: "delivery", zone_key: "dattapara", zone_name: "Dattapara" },
      });
    });

    it("halls need no address; a free hall charges nothing", async () => {
      const r = await place({ fulfillment: "delivery", zone: "hall", hall: "rasg_1" });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const o = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(o).toMatchObject({ shipping_fee: 0, delivery_address: "Hall — RASG - 1" });
      expect(o.fulfillment).toMatchObject({ zone_key: "hall", hall: "RASG - 1" });
    });

    it("refuses inactive zones, missing addresses and unknown halls", async () => {
      expect(
        (await place({ fulfillment: "delivery", zone: "khagan", address: "abc" })).status,
      ).toBe(400);
      expect((await place({ fulfillment: "delivery", zone: "dattapara" })).status).toBe(400);
      expect((await place({ fulfillment: "delivery", zone: "hall", hall: "nope" })).status).toBe(
        400,
      );
      // a configured store can't be ordered from without choosing a zone
      expect((await place({ address: "Somewhere 1" })).status).toBe(400);
    });

    it("pickup is free, needs no address and is recorded", async () => {
      const r = await place({ fulfillment: "pickup" });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const o = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(o).toMatchObject({
        shipping_fee: 0,
        delivery_address: "Pickup: Knowledge Tower, AB4 Building",
        fulfillment: { method: "pickup", zone_key: null },
      });
    });

    it("a personal bKash Send Money adds 1.85% on items + delivery, rounded up", async () => {
      const r = await place({
        fulfillment: "delivery",
        zone: "dattapara",
        address: "House 4, Road 2",
        payment_method: "bkash",
        payer_number: "01811223344",
        trx_ids: { [store]: "TRX9999ZZZZ" },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const o = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      // (1000 + 30) × 1.0185 = 1049.055 → 1050
      expect(o.payment).toMatchObject({ amount: 1050, base_amount: 1030, cashout_charge: 20 });
      expect(o.total).toBe(1030); // the seller's order total is unchanged
    });

    it("a store without delivery settings is pickup only (no free-delivery fallback)", async () => {
      const base = {
        university: "diu",
        items: [{ product_id: lamp, quantity: 1 }],
        name: "Buyer",
        phone: "01700000000",
      };
      // The old request shape (address only) used to get free delivery: now refused.
      let r = await post(buyer, "/api/orders", { ...base, address: "Hall 2, Room 7" });
      expect(r.status, JSON.stringify(r.body)).toBe(400);
      r = await post(buyer, "/api/orders", {
        ...base,
        fulfillment: "delivery",
        zone: "dattapara",
        address: "Hall 2, Room 7",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(400);
      r = await post(buyer, "/api/orders", { ...base, fulfillment: "pickup" });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const o = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(o).toMatchObject({ shipping_fee: 0, total: 500, fulfillment: { method: "pickup" } });
    });
  });

  // ---- Followed stores -----------------------------------------------------

  describe("followed stores", () => {
    it("lists status, active products and what the buyer bought (cancelled excluded)", async () => {
      expect((await post(buyer, `/api/follows/stores/${store}`)).status).toBe(200);
      expect((await post(buyer, `/api/follows/stores/${store2}`)).status).toBe(200);
      // cancel one pending order from store2: it must not count
      const o = await db.col.orders().findOne({ store_id: store2, buyer_id: buyerId });
      expect((await post(buyer, `/api/orders/${o!._id}/cancel`)).status).toBe(200);
      const list = (await buyer.get("/api/follows")).body as Array<{
        id: string;
        status: string;
        active_product_count: number;
        purchased_count: number;
      }>;
      const a = list.find((s) => s.id === store)!;
      const b = list.find((s) => s.id === store2)!;
      expect(a).toMatchObject({ status: "approved", active_product_count: 1 });
      // one pen per order placed above (delivery, hall, pickup, bKash), all still pending
      const placed = await db.col.orders().countDocuments({ store_id: store, buyer_id: buyerId });
      expect(placed).toBe(4);
      expect(a.purchased_count).toBe(4);
      expect(b.purchased_count).toBe(0);
      // nobody else's purchases leak in
      expect(JSON.stringify(list)).not.toContain(buyerId);
    });
  });

  // ---- Chat: presence, receipts, store chat -------------------------------

  describe("chat", () => {
    let conv: string;
    it("opens one store chat per buyer; not with your own or an unapproved store", async () => {
      expect((await post(seller, "/api/chat/open-store", { store_id: store })).status).toBe(400);
      expect((await post(buyer, "/api/chat/open-store", { store_id: pendingStore })).status).toBe(
        400,
      );
      const r = await post(buyer, "/api/chat/open-store", { store_id: store });
      expect(r.status).toBe(201);
      conv = r.body.id;
      expect((await post(buyer, "/api/chat/open-store", { store_id: store })).body.id).toBe(conv);
      expect(
        (await post(buyer, `/api/chat/conversations/${conv}/messages`, { body: "Hi there!" }))
          .status,
      ).toBe(201);
      const inbox = (await seller.get("/api/chat/conversations?role=seller")).body as Array<{
        id: string;
        kind: string;
      }>;
      expect(inbox.find((c) => c.id === conv)?.kind).toBe("store");
    });

    it("shows Sent until the other side reads, then Seen", async () => {
      const mine = async () =>
        (
          (await buyer.get(`/api/chat/conversations/${conv}/messages`)).body as Array<{
            sender_id: string;
            read_at: string | null;
          }>
        ).filter((m) => m.sender_id === buyerId);
      expect((await mine()).every((m) => m.read_at === null)).toBe(true);
      expect((await post(seller, `/api/chat/conversations/${conv}/read`)).status).toBe(200);
      expect((await mine()).every((m) => m.read_at !== null)).toBe(true);
    });

    it("online only while active; away immediately; never for non-participants", async () => {
      presence.resetPresenceThrottle();
      await seller.get("/api/chat/unread"); // the seller's normal poll is the heartbeat
      const otherOf = async () =>
        (
          (await buyer.get("/api/chat/conversations")).body as Array<{
            id: string;
            other_presence: { online: boolean; last_seen_at: string | null };
          }>
        ).find((c) => c.id === conv)!.other_presence;
      expect((await otherOf()).online).toBe(true);
      expect((await post(seller, "/api/chat/presence/away")).status).toBe(200);
      const away = await otherOf();
      expect(away.online).toBe(false);
      expect(away.last_seen_at).toBeTruthy();
      // stale heartbeat → offline, never falsely online
      await db.col
        .presence()
        .updateOne({ _id: sellerId }, { $set: { online_until: new Date(Date.now() - 1000) } });
      expect((await otherOf()).online).toBe(false);
      // someone who isn't in the conversation can't read it
      expect([403, 404]).toContain((await seller2.get(`/api/chat/conversations/${conv}`)).status);
    });
  });

  // ---- New badge window ----------------------------------------------------

  describe("new listings", () => {
    it("the New filter returns only listings created in the last 3 days", async () => {
      await db.col
        .products()
        .updateOne(
          { _id: lamp },
          { $set: { created_at: new Date(Date.now() - 4 * 86_400_000), updated_at: new Date() } },
        );
      const r = await request(app).get("/api/catalog?university=diu&new=true");
      expect(r.status).toBe(200);
      const ids = (r.body.items as Array<{ id: string }>).map((p) => p.id);
      expect(ids).toContain(pen);
      expect(ids).not.toContain(lamp); // edited recently but created 4 days ago
    });
  });

  // ---- Popular searches & mixed search ------------------------------------

  describe("search", () => {
    it("admins edit popular searches; others can't; empty/duplicates refused", async () => {
      expect((await request(app).get("/api/popular-searches")).body.terms).toContain("Notes");
      expect((await put(buyer, "/api/admin/popular-searches", { terms: ["X"] })).status).toBe(403);
      expect(
        (await put(admin, "/api/admin/popular-searches", { terms: ["Pens", "pens"] })).status,
      ).toBe(400);
      expect(
        (await put(admin, "/api/admin/popular-searches", { terms: ["Pens", " "] })).status,
      ).toBe(400);
      const r = await put(admin, "/api/admin/popular-searches", { terms: [" Pens ", "Lamps"] });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect((await request(app).get("/api/popular-searches")).body.terms).toEqual([
        "Pens",
        "Lamps",
      ]);
    });

    it("All mixes Marketplace and Pre-Owned (no stores) with pagination", async () => {
      const r = await request(app).get("/api/search?university=diu&scope=all&q=pen");
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ page: 1, has_more: false });
      const kinds = (r.body.items as Array<{ kind: string }>).map((i) => i.kind);
      expect(kinds).toContain("product");
      expect(kinds.every((k) => k === "product" || k === "preowned")).toBe(true);
    });
  });

  // ---- Reports -------------------------------------------------------------

  describe("reports", () => {
    let orderId: string;
    it("a seller reports the buyer of their own order, once; nobody else can", async () => {
      orderId = (await db.col.orders().findOne({ store_id: store, buyer_id: buyerId }))!._id;
      const body = {
        target_type: "buyer",
        target_id: orderId,
        category: "no_show",
        description: "Ordered twice and never came to pick up.",
      };
      expect((await post(seller2, "/api/complaints", body)).status).toBe(404);
      expect((await post(buyer, "/api/complaints", body)).status).toBe(404);
      const r = await post(seller, "/api/complaints", body);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect((await post(seller, "/api/complaints", body)).status).toBe(409); // dedupe
      const doc = (await db.col.complaints().findOne({ _id: r.body.id }))!;
      expect(doc).toMatchObject({ reporter_role: "seller", subject_user_id: buyerId });
      // the reporter's own view never shows the buyer's id
      expect(JSON.stringify(r.body)).not.toContain(buyerId);
    });

    it("both sides can report an order problem; feedback needs no target", async () => {
      const ord = {
        target_type: "order",
        target_id: orderId,
        category: "payment",
        description: "The payment amount doesn't match.",
      };
      expect((await post(buyer, "/api/complaints", ord)).status).toBe(201);
      expect((await post(seller, "/api/complaints", ord)).status).toBe(201);
      const fb = {
        target_type: "feedback",
        category: "feature_request",
        description: "Please add a dark mode to the app.",
      };
      expect((await post(buyer, "/api/complaints", fb)).status).toBe(201);
      expect((await post(buyer, "/api/complaints", fb)).status).toBe(201); // each is its own
      expect((await post(buyer, "/api/complaints", { ...fb, category: "no_show" })).status).toBe(
        400,
      );
    });

    it("admins see four categories with counts, the reporter's role and the reported buyer", async () => {
      const list = (await admin.get("/api/admin/complaints")).body;
      expect(list.group_counts).toEqual({
        buyer_report: 0,
        seller_report: 1,
        order_report: 2,
        feedback: 2,
      });
      const sellers = (await admin.get("/api/admin/complaints?group=seller_report")).body;
      expect(sellers.complaints).toHaveLength(1);
      expect(sellers.complaints[0]).toMatchObject({
        target_type: "buyer",
        reporter_role: "seller",
      });
      const d = (await admin.get(`/api/admin/complaints/${sellers.complaints[0].id}`)).body;
      expect(d).toMatchObject({ subject_user_id: buyerId, subject_name: "Buyer One" });
      // status change with an audit trail
      const s = await post(admin, `/api/admin/complaints/${d.id}/status`, { status: "in_review" });
      expect(s.status).toBe(200);
      expect(s.body.history.map((h: { action: string }) => h.action)).toEqual([
        "created",
        "in_review",
      ]);
      expect((await buyer.get("/api/admin/complaints")).status).toBe(403);
    });
  });
});
