/**
 * Seller Payment Verification and zone-wise delivery settings, end to end against a
 * real MongoDB replica set (isolated, throwaway database).
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

describe.skipIf(!MONGO)("seller payment verification and delivery settings", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  const dbName = `cc_sellertools_${Date.now()}`;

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
  const users = () => client.db(dbName).collection("user");

  async function signUp(email: string, name: string, extra: object = {}) {
    const a = agent();
    const r = await post(a, "/api/auth/sign-up/email", {
      email,
      password: "password123",
      confirmPassword: "password123",
      name,
      phone: "01700000000",
      ...extra,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return a;
  }
  const userIdOf = async (a: Agent) => (await a.get("/api/me")).body.id as string;

  async function openStore(a: Agent, name: string, wallets: object) {
    const uid = await userIdOf(a);
    const acc = await post(a, "/api/seller/account", {
      university_slug: "diu",
      full_name: name,
      phone: "01711111111",
      department: "CSE",
      batch: "60",
      student_id: "221-15-0009",
      student_id_image: `campuscart/student-id/${uid}/card`,
    });
    expect(acc.status, JSON.stringify(acc.body)).toBe(201);
    const r = await post(a, "/api/seller/store", {
      name,
      description: "Things students need in the hall",
      category: "Home & Living",
      contact_number: "01711111111",
      payment_methods: wallets,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(
      (await post(admin, `/api/admin/stores/${r.body.id}/status`, { status: "approved" })).status,
    ).toBe(200);
    const p = await post(a, "/api/seller/products", {
      name: `${name} Pillow`,
      category: "others",
      category_other: "Pillows",
      price: 500,
      condition: "new",
      online_payment: true,
    });
    expect(p.status, JSON.stringify(p.body)).toBe(201);
    return { store: r.body.id as string, product: p.body.id as string, uid };
  }

  let admin: Agent, buyer: Agent, sellerA: Agent, sellerB: Agent, mod: Agent;
  let A: { store: string; product: string; uid: string };
  let B: { store: string; product: string; uid: string };
  let buyerId: string;

  it("sets up an admin, a moderator, a buyer and two approved stores", async () => {
    admin = await signUp("admin@diu.edu.bd", "Admin");
    await users().updateOne({ email: "admin@diu.edu.bd" }, { $set: { emailVerified: true } });
    buyer = await signUp("buyer@diu.edu.bd", "Nadia Buyer");
    buyerId = await userIdOf(buyer);
    sellerA = await signUp("a@diu.edu.bd", "Seller A", { signupAs: "seller" });
    sellerB = await signUp("b@diu.edu.bd", "Seller B", { signupAs: "seller" });
    A = await openStore(sellerA, "Store A", {
      bkash: { account_type: "merchant", number: "01883240000" },
      nagad: { account_type: "merchant", number: "01883240001" },
    });
    B = await openStore(sellerB, "Store B", {
      bkash: { account_type: "merchant", number: "01883240002" },
    });
    mod = await signUp("mod@diu.edu.bd", "Mod");
    const r = await post(admin, "/api/admin/roles", {
      user_id: await userIdOf(mod),
      role: "moderator",
    });
    expect(r.status, JSON.stringify(r.body)).toBeLessThan(300);
  });

  // ---- Delivery settings -------------------------------------------------------------

  const save = (a: Agent, delivery: object) => patch(a, "/api/seller/store", { delivery });
  const on = (charge: number) => ({ charge, free: false, active: true });
  const FREE = { charge: 0, free: true, active: true };
  const OFF = { charge: 0, free: false, active: false };
  const zonesOff = {
    dattapara: OFF,
    changaon: OFF,
    model_town: OFF,
    khagan: OFF,
    akrain: OFF,
    paragram: OFF,
    torque_fashion: OFF,
    others: OFF,
  };

  describe("delivery settings", () => {
    it("one shared charge for the selected halls, with one hall keeping its own", async () => {
      const r = await save(sellerA, {
        zones: { ...zonesOff, hall: FREE, dattapara: on(30) },
        halls: {
          yksg_1: on(0),
          yksg_2: on(0),
          yksg_3: { ...on(50), own_charge: true },
          rasg_1: OFF,
          rasg_2: OFF,
        },
        hall_shared: { charge: 20, free: false },
        custom: [],
        pickup: true,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const { storeZones } = await import("../shared/delivery");
      const doc = (await db.col.stores().findOne({ _id: A.store }))!;
      const hall = storeZones(doc.delivery).find((z) => z.key === "hall")!;
      expect(hall.halls).toEqual([
        { key: "yksg_1", name: "YKSG - 1", charge: 20, free: false },
        { key: "yksg_2", name: "YKSG - 2", charge: 20, free: false },
        { key: "yksg_3", name: "YKSG - 3", charge: 50, free: false },
      ]);
      // disabled areas are not offered
      expect(storeZones(doc.delivery).map((z) => z.key)).toEqual(["hall", "dattapara"]);
    });

    it("a hall keeping its own charge still needs a charge or Free", async () => {
      const r = await save(sellerA, {
        zones: { ...zonesOff, hall: FREE },
        halls: { yksg_1: { ...on(0), own_charge: true } },
        hall_shared: { charge: 20, free: false },
      });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.body)).toMatch(/YKSG - 1/);
    });

    it("Others needs a description of the places it covers", async () => {
      let r = await save(sellerB, { zones: { ...zonesOff, others: on(60) } });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.body)).toMatch(/Others/);
      r = await save(sellerB, {
        zones: { ...zonesOff, hall: OFF, others: on(60), khagan: FREE },
        others_note: "Ashulia bazar area",
        custom: [{ name: "Baipail", ...on(80) }],
        pickup: true,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const { storeZones } = await import("../shared/delivery");
      const doc = (await db.col.stores().findOne({ _id: B.store }))!;
      const zones = storeZones(doc.delivery);
      expect(zones.find((z) => z.key === "others")).toMatchObject({
        charge: 60,
        note: "Ashulia bazar area",
      });
      expect(zones.find((z) => z.key === "khagan")).toMatchObject({ charge: 0, free: true });
      expect(zones.find((z) => z.key === "c:baipail")).toMatchObject({ charge: 80 });
      expect(zones.some((z) => z.key === "hall")).toBe(false);
    });

    it("never accepts a silent 0 charge", async () => {
      const r = await save(sellerB, { zones: { ...zonesOff, khagan: on(0) } });
      expect(r.status).toBe(400);
    });
  });

  // ---- Checkout: delivery charge from the server, snapshot kept ------------------------

  const order = (body: object) =>
    post(buyer, "/api/orders", {
      university: "diu",
      name: "Nadia Buyer",
      phone: "01712345678",
      ...body,
    });

  describe("checkout delivery charges", () => {
    it("charges the hall's charge server-side and keeps a snapshot", async () => {
      const r = await order({
        items: [{ product_id: A.product, quantity: 1 }],
        fulfillment: "delivery",
        zone: "hall",
        hall: "yksg_2",
        // anything the client says about charges is ignored
        shipping_fee: 0,
        total: 1,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const doc = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(doc.shipping_fee).toBe(20);
      expect(doc.total).toBe(520);
      expect(doc.fulfillment).toMatchObject({
        zone_key: "hall",
        hall: "YKSG - 2",
        charge: 20,
        free: false,
        rule: "hall_shared",
      });
      const own = await order({
        items: [{ product_id: A.product, quantity: 1 }],
        fulfillment: "delivery",
        zone: "hall",
        hall: "yksg_3",
      });
      const ownDoc = (await db.col.orders().findOne({ _id: own.body.ids[0] }))!;
      expect(ownDoc.fulfillment).toMatchObject({ charge: 50, rule: "hall" });
    });

    it("refuses a zone or hall the seller doesn't deliver to", async () => {
      let r = await order({
        items: [{ product_id: A.product, quantity: 1 }],
        fulfillment: "delivery",
        zone: "hall",
        hall: "rasg_1",
      });
      expect(r.status).toBe(400);
      r = await order({
        items: [{ product_id: A.product, quantity: 1 }],
        fulfillment: "delivery",
        zone: "khagan",
        address: "Road 3, House 5",
      });
      expect(r.status).toBe(400);
    });

    it("pickup is free", async () => {
      const r = await order({
        items: [{ product_id: A.product, quantity: 1 }],
        fulfillment: "pickup",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const doc = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(doc.shipping_fee).toBe(0);
      expect(doc.fulfillment).toMatchObject({ method: "pickup", charge: 0, free: true });
    });

    it("explicit Free delivery is free; Others uses its own charge", async () => {
      let r = await order({
        items: [{ product_id: B.product, quantity: 1 }],
        fulfillment: "delivery",
        zone: "khagan",
        address: "Road 3, House 5",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      let doc = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(doc.fulfillment).toMatchObject({ charge: 0, free: true, rule: "area" });
      r = await order({
        items: [{ product_id: B.product, quantity: 1 }],
        fulfillment: "delivery",
        zone: "others",
        address: "Near Ashulia bazar",
      });
      doc = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(doc.shipping_fee).toBe(60);
      expect(doc.fulfillment).toMatchObject({ rule: "others" });
    });

    it("multi-seller carts get each store's own charge", async () => {
      // both stores deliver to Dattapara only after B turns it on
      expect(
        (
          await save(sellerB, {
            zones: { ...zonesOff, dattapara: on(45), khagan: FREE },
            pickup: true,
          })
        ).status,
      ).toBe(200);
      const r = await order({
        items: [
          { product_id: A.product, quantity: 2 },
          { product_id: B.product, quantity: 1 },
        ],
        fulfillment: "delivery",
        zone: "dattapara",
        address: "Dattapara, House 12",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const docs = await db.col
        .orders()
        .find({ _id: { $in: r.body.ids } })
        .toArray();
      const byStore = new Map(docs.map((d) => [d.store_id, d]));
      expect(byStore.get(A.store)).toMatchObject({ shipping_fee: 30, subtotal: 1000, total: 1030 });
      expect(byStore.get(B.store)).toMatchObject({ shipping_fee: 45, subtotal: 500, total: 545 });
    });

    it("old orders keep their charge after the seller changes the settings", async () => {
      const before = await db.col
        .orders()
        .find({ store_id: A.store, "fulfillment.zone_key": "dattapara" })
        .toArray();
      expect(before.length).toBeGreaterThan(0);
      expect(
        (await save(sellerA, { zones: { ...zonesOff, dattapara: on(99) }, pickup: true })).status,
      ).toBe(200);
      const after = await db.col
        .orders()
        .find({ _id: { $in: before.map((o) => o._id) } })
        .toArray();
      for (const o of after) {
        expect(o.shipping_fee).toBe(30);
        expect(o.fulfillment?.charge).toBe(30);
      }
      // and new ones use the new charge
      const r = await order({
        items: [{ product_id: A.product, quantity: 1 }],
        fulfillment: "delivery",
        zone: "dattapara",
        address: "Dattapara, House 12",
      });
      expect((await db.col.orders().findOne({ _id: r.body.ids[0] }))!.shipping_fee).toBe(99);
    });
  });

  // ---- Payment verification ----------------------------------------------------------

  describe("payment verification", () => {
    let bkashOrder: string, nagadOrder: string, bOrder: string;

    it("saves bKash and Nagad payments as pending, with an optional screenshot", async () => {
      let r = await order({
        items: [{ product_id: A.product, quantity: 1 }],
        fulfillment: "pickup",
        payment_method: "bkash",
        payer_number: "01712345678",
        trx_ids: { [A.store]: "ABC123XYZ9" },
        proof_ids: { [A.store]: `campuscart/payment-proof/${buyerId}/shot1` },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      bkashOrder = r.body.ids[0];
      const doc = (await db.col.orders().findOne({ _id: bkashOrder }))!;
      expect(doc.payment).toMatchObject({
        method: "bkash",
        status: "pending_verification",
        trx_id: "ABC123XYZ9",
        payer_number: "01712345678",
        amount: 500,
        proof_id: `campuscart/payment-proof/${buyerId}/shot1`,
      });
      expect(doc.payment?.history?.[0]).toMatchObject({ action: "submitted", actor: "buyer" });

      r = await order({
        items: [{ product_id: A.product, quantity: 1 }],
        fulfillment: "pickup",
        payment_method: "nagad",
        payer_number: "01812345678",
        trx_ids: { [A.store]: "NGD7788990" },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      nagadOrder = r.body.ids[0];

      r = await order({
        items: [{ product_id: B.product, quantity: 1 }],
        fulfillment: "pickup",
        payment_method: "bkash",
        payer_number: "01712345678",
        trx_ids: { [B.store]: "BSTORE1234" },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      bOrder = r.body.ids[0];
    });

    it("refuses a screenshot from someone else's folder", async () => {
      const r = await order({
        items: [{ product_id: A.product, quantity: 1 }],
        fulfillment: "pickup",
        payment_method: "bkash",
        payer_number: "01712345678",
        trx_ids: { [A.store]: "OTHER12345" },
        proof_ids: { [A.store]: `campuscart/payment-proof/${A.uid}/x` },
      });
      expect(r.status).toBe(400);
    });

    it("the buyer's order shows the payment without private details", async () => {
      const list = (await buyer.get("/api/orders")).body as Array<{
        id: string;
        payment: Record<string, unknown>;
      }>;
      const o = list.find((x) => x.id === bkashOrder)!;
      expect(o.payment).toMatchObject({ status: "pending_verification", has_proof: true });
      expect(o.payment).not.toHaveProperty("proof_id");
      expect(o.payment).not.toHaveProperty("history");
    });

    it("the seller sees only their own payments, under Pending Verification", async () => {
      const r = await sellerA.get("/api/seller/payment-verifications");
      expect(r.status).toBe(200);
      expect(r.body.counts).toEqual({ pending_verification: 2, verified: 0, rejected: 0 });
      const ids = r.body.items.map((i: { order_id: string }) => i.order_id);
      expect(ids.sort()).toEqual([bkashOrder, nagadOrder].sort());
      expect(ids).not.toContain(bOrder);
      const item = r.body.items.find((i: { order_id: string }) => i.order_id === bkashOrder);
      expect(item).toMatchObject({
        buyer_name: "Nadia Buyer",
        buyer_phone: "01712345678",
        method: "bkash",
        amount: 500,
        trx_id: "ABC123XYZ9",
        payer_number: "01712345678",
        has_proof: true,
        status: "pending_verification",
      });
      // COD orders never show up
      expect(r.body.items.every((i: { method: string }) => i.method !== "cod")).toBe(true);
    });

    it("the detail has a signed link to the screenshot and the history", async () => {
      const r = await sellerA.get(`/api/seller/payment-verifications/${bkashOrder}`);
      expect(r.status).toBe(200);
      expect(r.body.proof_url).toMatch(/^https:\/\/res\.cloudinary\.com\/testcloud\//);
      expect(r.body.proof_url).toContain("authenticated");
      expect(r.body.history).toHaveLength(1);
      const none = await sellerA.get(`/api/seller/payment-verifications/${nagadOrder}`);
      expect(none.body.proof_url).toBeNull();
      expect(none.body.has_proof).toBe(false);
    });

    it("a seller can't read or decide another seller's payment", async () => {
      expect((await sellerB.get(`/api/seller/payment-verifications/${bkashOrder}`)).status).toBe(
        404,
      );
      const r = await post(sellerB, `/api/seller/orders/${bkashOrder}/payment`, {
        action: "verify",
      });
      expect(r.status).toBe(404);
      expect((await db.col.orders().findOne({ _id: bkashOrder }))!.payment?.status).toBe(
        "pending_verification",
      );
      // nor can the buyer
      expect(
        (await post(buyer, `/api/seller/orders/${bkashOrder}/payment`, { action: "verify" }))
          .status,
      ).toBeGreaterThanOrEqual(403);
    });

    it("verifies once; a second attempt is refused and nothing else changes", async () => {
      const before = (await db.col.orders().findOne({ _id: bkashOrder }))!;
      const [r1, r2] = await Promise.all([
        post(sellerA, `/api/seller/orders/${bkashOrder}/payment`, { action: "verify" }),
        post(sellerA, `/api/seller/orders/${bkashOrder}/payment`, { action: "verify" }),
      ]);
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
      const after = (await db.col.orders().findOne({ _id: bkashOrder }))!;
      expect(after.payment).toMatchObject({ status: "verified", verified_by: A.uid });
      expect(after.payment?.verified_at).toBeInstanceOf(Date);
      expect(after.payment?.history?.map((h) => h.action)).toEqual(["submitted", "verified"]);
      // unrelated fields untouched
      expect(after.total).toBe(before.total);
      expect(after.status).toBe(before.status);
      expect(after.items).toEqual(before.items);
      expect(after.payment?.amount).toBe(before.payment?.amount);
      // can't reject after verifying
      const r = await post(sellerA, `/api/seller/orders/${bkashOrder}/payment`, {
        action: "reject",
        reason: "Changed my mind",
      });
      expect(r.status).toBe(409);
    });

    it("rejecting needs a reason, which is saved and sent to the buyer", async () => {
      let r = await post(sellerA, `/api/seller/orders/${nagadOrder}/payment`, {
        action: "reject",
      });
      expect(r.status).toBe(400);
      r = await post(sellerA, `/api/seller/orders/${nagadOrder}/payment`, {
        action: "reject",
        reason: "No payment with this TrxID reached my account",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.payment).toMatchObject({
        status: "rejected",
        rejection_reason: "No payment with this TrxID reached my account",
      });
      const doc = (await db.col.orders().findOne({ _id: nagadOrder }))!;
      expect(doc.payment).toMatchObject({ rejected_by: A.uid, verified_at: null });
      expect(doc.payment?.rejected_at).toBeInstanceOf(Date);
    });

    it("the buyer is notified of both decisions", async () => {
      const n = await db.col.notifications().find({ user_id: buyerId }).toArray();
      const verified = n.find((x) => x.kind === "payment_verified" && x.order_id === bkashOrder);
      const rejected = n.find((x) => x.kind === "payment_rejected" && x.order_id === nagadOrder);
      expect(verified?.body).toMatch(/confirmed receiving your bKash payment of ৳500/);
      expect(rejected?.body).toMatch(/No payment with this TrxID reached my account/);
    });

    it("the tabs count each state", async () => {
      const r = await sellerA.get("/api/seller/payment-verifications?status=verified");
      expect(r.body.counts).toEqual({ pending_verification: 0, verified: 1, rejected: 1 });
      expect(r.body.items.map((i: { order_id: string }) => i.order_id)).toEqual([bkashOrder]);
      const rej = await sellerA.get("/api/seller/payment-verifications?status=rejected");
      expect(rej.body.items[0]).toMatchObject({
        order_id: nagadOrder,
        rejection_reason: "No payment with this TrxID reached my account",
      });
    });

    it("the buyer can still cancel a rejected payment's order (existing process)", async () => {
      const r = await post(buyer, `/api/orders/${nagadOrder}/cancel`);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    });

    it("admins see every store's payments, the details and history, and can add a note", async () => {
      let r = await admin.get("/api/admin/order-payments?status=pending_verification");
      expect(r.status).toBe(200);
      expect(r.body.counts).toEqual({ pending_verification: 1, verified: 1, rejected: 1 });
      expect(r.body.items.map((i: { order_id: string }) => i.order_id)).toEqual([bOrder]);
      expect(r.body.items[0]).toMatchObject({ store_name: "Store B", seller_name: "Seller B" });
      r = await admin.get("/api/admin/order-payments?status=verified");
      expect(r.body.items[0]).toMatchObject({ order_id: bkashOrder, decided_by_name: "Seller A" });
      r = await admin.get(`/api/admin/order-payments?status=verified&q=ABC123`);
      expect(r.body.items).toHaveLength(1);
      r = await admin.get(`/api/admin/order-payments/${bkashOrder}`);
      expect(r.status).toBe(200);
      expect(r.body.proof_url).toContain("authenticated");
      expect(r.body.history.map((h: { action: string }) => h.action)).toEqual([
        "submitted",
        "verified",
      ]);
      expect(r.body.history[1].actor_name).toBe("Seller A");
      r = await post(admin, `/api/admin/order-payments/${bkashOrder}/review`, {
        note: "Checked against the screenshot",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.status).toBe("verified");
      expect(r.body.history.at(-1)).toMatchObject({
        action: "admin_review",
        note: "Checked against the screenshot",
        actor_name: "Admin",
      });
    });

    it("moderators, sellers and buyers can't use the admin payment records", async () => {
      for (const a of [mod, sellerA, buyer]) {
        expect((await a.get("/api/admin/order-payments")).status).toBe(403);
        expect((await a.get(`/api/admin/order-payments/${bkashOrder}`)).status).toBe(403);
      }
    });

    it("cash on delivery keeps working and never appears for verification", async () => {
      const r = await order({
        items: [{ product_id: A.product, quantity: 1 }],
        fulfillment: "pickup",
      });
      expect(r.status).toBe(201);
      const doc = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(doc.payment).toEqual({ method: "cod", status: "cod" });
      expect((await sellerA.get(`/api/seller/payment-verifications/${r.body.ids[0]}`)).status).toBe(
        404,
      );
      expect(
        (await post(sellerA, `/api/seller/orders/${r.body.ids[0]}/payment`, { action: "verify" }))
          .status,
      ).toBe(409);
      // and can be delivered as before
      expect(
        (await post(sellerA, `/api/seller/orders/${r.body.ids[0]}/status`, { status: "delivered" }))
          .status,
      ).toBe(200);
    });
  });
});
