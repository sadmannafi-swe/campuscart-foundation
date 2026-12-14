/**
 * Store follows and product variants end to end against a real MongoDB replica set:
 * follow/unfollow persistence, duplicates and concurrency, own-store rules, the seller's
 * follower count; variant validation, server-side variant pricing, atomic stock
 * reservation (no overselling), restock on cancel, and order item snapshots.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

describe.skipIf(!MONGO)("Store follows and product variants", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  const dbName = `cc_fv_${Date.now()}`;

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
  const del = (a: Agent, url: string) => a.delete(url).set("origin", ORIGIN);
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

  const order = (a: Agent, items: object[]) =>
    post(a, "/api/orders", {
      university: "diu",
      items,
      name: "Buyer",
      phone: "01700000000",
      fulfillment: "pickup",
      address: "Hall 2, Room 7",
    });

  let admin: Agent, buyer: Agent, buyer2: Agent, seller: Agent, other: Agent;
  let store: string, otherStore: string, pendingStore: string;

  it("sets up an admin, two buyers and approved stores", async () => {
    admin = await signUp("admin@diu.edu.bd", "Admin");
    await client
      .db(dbName)
      .collection("user")
      .updateOne({ email: "admin@diu.edu.bd" }, { $set: { emailVerified: true } });
    buyer = await signUp("buyer@diu.edu.bd", "Buyer One");
    buyer2 = await signUp("buyer2@diu.edu.bd", "Buyer Two");
    seller = await signUp("seller@diu.edu.bd", "Seller");
    other = await signUp("other@diu.edu.bd", "Other Seller");
    const pendingSeller = await signUp("pending@diu.edu.bd", "Pending Seller");
    store = await openStore(seller, "Style Hub");
    otherStore = await openStore(other, "Other Shop");
    pendingStore = await openStore(pendingSeller, "Not Yet Approved");
    for (const id of [store, otherStore])
      expect(
        (await post(admin, `/api/admin/stores/${id}/status`, { status: "approved" })).status,
      ).toBe(200);
  });

  // ---- Follows --------------------------------------------------------------

  describe("follow", () => {
    it("anyone sees the count; following requires login", async () => {
      const r = await request(app).get(`/api/follows/stores/${store}`);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ store_id: store, follower_count: 0, following: null });
      expect((await post(agent(), `/api/follows/stores/${store}`)).status).toBe(401);
      expect((await request(app).get("/api/follows")).status).toBe(401);
    });

    it("follows, ignores duplicates and survives concurrent clicks", async () => {
      let r = await post(buyer, `/api/follows/stores/${store}`);
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ following: true, follower_count: 1 });
      r = await post(buyer, `/api/follows/stores/${store}`); // duplicate
      expect(r.body.follower_count).toBe(1);
      const burst = await Promise.all(
        Array.from({ length: 6 }, () => post(buyer2, `/api/follows/stores/${store}`)),
      );
      expect(burst.every((x) => x.status === 200)).toBe(true);
      expect(await db.col.storeFollows().countDocuments({ store_id: store })).toBe(2);
      r = await buyer2.get(`/api/follows/stores/${store}`);
      expect(r.body).toMatchObject({ following: true, follower_count: 2 });
    });

    it("rejects following your own store and unapproved or unknown stores", async () => {
      let r = await post(seller, `/api/follows/stores/${store}`);
      expect(r.status).toBe(400);
      expect(r.body.error).toBe("You can't follow your own store.");
      expect((await seller.get(`/api/follows/stores/${store}`)).body.can_follow).toBe(false);
      r = await post(buyer, `/api/follows/stores/${pendingStore}`);
      expect(r.status).toBe(404);
      r = await post(buyer, `/api/follows/stores/00000000-0000-4000-8000-000000000000`);
      expect(r.status).toBe(404);
    });

    it("persists across logout/login and lists the buyer's followed stores", async () => {
      await post(buyer, `/api/follows/stores/${otherStore}`);
      const again = agent();
      const r = await post(again, "/api/auth/sign-in/email", {
        email: "buyer@diu.edu.bd",
        password: "password123",
      });
      expect(r.status).toBe(200);
      expect((await again.get(`/api/follows/stores/${store}`)).body.following).toBe(true);
      const list = (await again.get("/api/follows")).body as {
        id: string;
        follower_count: number;
      }[];
      expect(list.map((s) => s.id)).toEqual([otherStore, store]); // newest first
      expect(list.find((s) => s.id === store)!.follower_count).toBe(2);
      // never leaks the store owner's account id or anyone's student data
      expect(JSON.stringify(list)).not.toMatch(/user_id|student_id/);
    });

    it("the seller dashboard count comes from the follow records", async () => {
      expect((await seller.get("/api/seller/followers")).body).toEqual({ follower_count: 2 });
    });

    it("unfollows (idempotently) and only removes the caller's own follow", async () => {
      let r = await del(buyer2, `/api/follows/stores/${store}`);
      expect(r.body).toMatchObject({ following: false, follower_count: 1 });
      r = await del(buyer2, `/api/follows/stores/${store}`);
      expect(r.body.follower_count).toBe(1);
      expect((await buyer.get(`/api/follows/stores/${store}`)).body.following).toBe(true);
      expect((await seller.get("/api/seller/followers")).body.follower_count).toBe(1);
    });
  });

  // ---- Variants ---------------------------------------------------------------

  const tshirt = {
    name: "Campus Tee",
    category: "fashion",
    price: 450,
    condition: "new",
    product_type: "tshirt",
    variant_options: [
      { name: "Size", kind: "size", values: ["M", "L", "XXL"] },
      { name: "Color", kind: "color", values: ["Black"] },
    ],
    variants: [
      { options: { Size: "M", Color: "Black" }, price: null, stock: 3, sku: "TEE-M-BLK" },
      { options: { Size: "L", Color: "Black" }, price: null, stock: 2 },
      { options: { Size: "XXL", Color: "Black" }, price: 520, stock: 0 },
    ],
    size_chart: {
      columns: [
        { label: "Chest", unit: "in" },
        { label: "Length", unit: "in" },
      ],
      rows: [
        { size: "M", values: ["38", "27"] },
        { size: "L", values: ["40", "28"] },
      ],
    },
  };
  let tee: string, attar: string, simple: string;
  let shirt: string, codOnly: string, otherItem: string;
  type V = {
    id: string;
    options: Record<string, string>;
    price: number | null;
    stock: number;
    sku?: string;
  };
  const productDoc = (id: string) => db.col.products().findOne({ _id: id });
  const variantBy = async (id: string, size: string) =>
    (await productDoc(id))!.variants!.find((v) => Object.values(v.options).includes(size))!;

  describe("variants", () => {
    it("1. creates a clothing product with sizes, per-size price/stock, SKU and a size chart", async () => {
      const r = await post(seller, "/api/seller/products", tshirt);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      tee = r.body.id;
      expect(r.body.variants).toHaveLength(3);
      expect(r.body.size_chart.rows).toHaveLength(2);
      expect(r.body.in_stock).toBe(true);
      const ids = (r.body.variants as V[]).map((v) => v.id);
      expect(new Set(ids).size).toBe(3);
    });

    it("2. creates a volume product with amount and unit stored separately", async () => {
      const r = await post(seller, "/api/seller/products", {
        name: "Oud Attar",
        category: "fashion",
        price: 300,
        condition: "new",
        product_type: "attar",
        variant_options: [{ name: "Volume", kind: "volume", values: ["3 ml", "6ml", "12 ML"] }],
        variants: [
          { options: { Volume: "3 ml" }, price: 300, stock: 5 },
          { options: { Volume: "6ml" }, price: 550, stock: 5 },
          { options: { Volume: "12 ML" }, price: 1000, stock: 1 },
        ],
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      attar = r.body.id;
      expect((r.body.variants as (V & { volume: object })[]).map((v) => v.volume)).toEqual([
        { amount: 3, unit: "ml" },
        { amount: 6, unit: "ml" },
        { amount: 12, unit: "ml" },
      ]);
    });

    it("3. products without variants keep working unchanged", async () => {
      const r = await post(seller, "/api/seller/products", {
        name: "Notebook",
        category: "stationery",
        price: 80,
        condition: "new",
      });
      expect(r.status).toBe(201);
      simple = r.body.id;
      expect(r.body.variants).toEqual([]);
      expect(r.body.product_type).toBe("general");
      const o = await order(buyer, [{ product_id: simple, quantity: 2 }]);
      expect(o.status, JSON.stringify(o.body)).toBe(201);
    });

    it("4. rejects invalid variant data", async () => {
      const bad = async (patchBody: object, msg: RegExp) => {
        const r = await post(seller, "/api/seller/products", { ...tshirt, ...patchBody });
        expect(r.status, JSON.stringify(r.body)).toBe(400);
        expect(r.body.error).toMatch(msg);
      };
      await bad(
        { variants: [{ options: { Size: "S", Color: "Black" }, stock: 1 }] },
        /not one of the Size/,
      );
      await bad(
        { variants: [{ options: { Size: "M", Color: "Black" }, stock: -1 }] },
        /negative|Stock/i,
      );
      await bad(
        {
          variants: [
            { options: { Size: "M", Color: "Black" }, stock: 1 },
            { options: { Size: "m", Color: "black" }, stock: 1 },
          ],
        },
        /listed twice/,
      );
      await bad({ variants: [{ options: { Size: "M" }, stock: 1 }] }, /one value for each option/);
      await bad({ variants: [] }, /at least one variant/);
      await bad(
        { variant_options: [{ name: "Size", kind: "size", values: ["M", "M"] }], variants: [] },
        /listed twice/,
      );
      await bad(
        {
          variant_options: [{ name: "Volume", kind: "volume", values: ["big"] }],
          variants: [{ options: { Volume: "big" }, stock: 1 }],
        },
        /isn't a volume/,
      );
      await bad(
        {
          size_chart: {
            columns: [{ label: "Chest", unit: "in" }],
            rows: [{ size: "M", values: [] }],
          },
        },
        /each column/,
      );
    });

    it("5. public listing shows variants without SKUs", async () => {
      const list = (await request(app).get("/api/products?university=diu")).body as {
        id: string;
        variants: V[];
      }[];
      const p = list.find((x) => x.id === tee)!;
      expect(p.variants).toHaveLength(3);
      expect(JSON.stringify(p.variants)).not.toContain("TEE-M-BLK");
    });

    it("6. a variant product can't be ordered without choosing a variant", async () => {
      const r = await order(buyer, [{ product_id: tee, quantity: 1 }]);
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/Choose an option/);
      const r2 = await order(buyer, [
        { product_id: simple, variant_id: (await variantBy(tee, "M")).id, quantity: 1 },
      ]);
      expect(r2.status).toBe(400);
    });

    it("7. the variant's price is charged and client prices are ignored", async () => {
      const v6 = (await productDoc(attar))!.variants!.find((v) => v.options["Volume"] === "6ml")!;
      const r = await order(buyer, [
        { product_id: attar, variant_id: v6.id, quantity: 2, price: 1, unit_price: 1 },
      ]);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const o = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(o.items[0]).toMatchObject({
        product_id: attar,
        variant_id: v6.id,
        variant_label: "6ml",
        variant_options: { Volume: "6ml" },
        unit_price: 550,
        quantity: 2,
        line_total: 1100,
      });
      expect(o.subtotal).toBe(1100);
    });

    it("8. inherits the product price when a variant has none, and decrements stock", async () => {
      const m = await variantBy(tee, "M");
      const r = await order(buyer, [{ product_id: tee, variant_id: m.id, quantity: 2 }]);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const o = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(o.items[0]!.unit_price).toBe(450);
      expect(o.items[0]!.variant_label).toBe("M / Black");
      expect((await variantBy(tee, "M")).stock).toBe(1);
    });

    it("9. different variants of one product are separate order lines", async () => {
      const [m, l] = [await variantBy(tee, "M"), await variantBy(tee, "L")];
      const r = await order(buyer, [
        { product_id: tee, variant_id: m.id, quantity: 1 },
        { product_id: tee, variant_id: l.id, quantity: 1 },
      ]);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const o = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(o.items.map((i) => i.variant_label).sort()).toEqual(["L / Black", "M / Black"]);
    });

    it("10. can't buy more than the variant's stock (repeated lines are added up)", async () => {
      const l = await variantBy(tee, "L"); // 1 left
      let r = await order(buyer, [{ product_id: tee, variant_id: l.id, quantity: 2 }]);
      expect(r.status).toBe(400);
      expect(r.body.error).toBe("Only 1 left of Campus Tee (L / Black)");
      r = await order(buyer, [
        { product_id: tee, variant_id: l.id, quantity: 1 },
        { product_id: tee, variant_id: l.id, quantity: 1 },
      ]);
      expect(r.status).toBe(400);
      expect((await variantBy(tee, "L")).stock).toBe(1); // nothing reserved by failed orders
    });

    it("11. out-of-stock variants can't be ordered", async () => {
      const xxl = await variantBy(tee, "XXL");
      const r = await order(buyer, [{ product_id: tee, variant_id: xxl.id, quantity: 1 }]);
      expect(r.status).toBe(400);
      expect(r.body.error).toBe("Campus Tee (XXL / Black) is out of stock");
    });

    it("12. concurrent checkouts never oversell the last unit", async () => {
      const v12 = (await productDoc(attar))!.variants!.find(
        (v) => v.options["Volume"] === "12 ML",
      )!;
      const results = await Promise.all(
        [buyer, buyer2, buyer, buyer2].map((a) =>
          order(a, [{ product_id: attar, variant_id: v12.id, quantity: 1 }]),
        ),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      const after = (await productDoc(attar))!.variants!.find((v) => v.id === v12.id)!;
      expect(after.stock).toBe(0);
      const sold = await db.col
        .orders()
        .countDocuments({ "items.variant_id": v12.id, status: { $ne: "cancelled" } });
      expect(sold).toBe(1);
    });

    it("13. selling the last unit of every variant marks the product out of stock; cancelling restocks", async () => {
      expect((await variantBy(tee, "M")).stock).toBe(0); // 3 − 2 (test 8) − 1 (test 9)
      const l = await variantBy(tee, "L"); // the last unit left
      expect(l.stock).toBe(1);
      const r = await order(buyer2, [{ product_id: tee, variant_id: l.id, quantity: 1 }]);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect((await productDoc(tee))!.in_stock).toBe(false);
      const c = await post(buyer2, `/api/orders/${r.body.ids[0]}/cancel`);
      expect(c.status).toBe(200);
      expect((await variantBy(tee, "L")).stock).toBe(1);
      expect((await productDoc(tee))!.in_stock).toBe(true);
      // cancelling again can't restock twice
      expect((await post(buyer2, `/api/orders/${r.body.ids[0]}/cancel`)).status).toBe(409);
      expect((await variantBy(tee, "L")).stock).toBe(1);
    });

    it("14. a seller cancelling an order restocks it exactly once", async () => {
      const l = await variantBy(tee, "L");
      const r = await order(buyer, [{ product_id: tee, variant_id: l.id, quantity: 1 }]);
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect((await variantBy(tee, "L")).stock).toBe(0);
      const s = await post(seller, `/api/seller/orders/${r.body.ids[0]}/status`, {
        status: "cancelled",
      });
      expect(s.status, JSON.stringify(s.body)).toBe(200);
      expect((await variantBy(tee, "L")).stock).toBe(1);
      expect(
        (await post(seller, `/api/seller/orders/${r.body.ids[0]}/status`, { status: "cancelled" }))
          .status,
      ).toBe(200); // no-op
      expect((await variantBy(tee, "L")).stock).toBe(1);
    });

    it("15. sellers edit variants (ids kept), other sellers can't, stock can't go negative", async () => {
      const before = (await productDoc(tee))!.variants!;
      const m = before.find((v) => v.options["Size"] === "M")!;
      const r = await patch(seller, `/api/seller/products/${tee}`, {
        variant_options: [
          { name: "Size", kind: "size", values: ["M", "L", "XXL", "38"] },
          { name: "Color", kind: "color", values: ["Black"] },
        ],
        variants: [
          ...before.map((v) => ({
            id: v.id,
            options: v.options,
            price: v.price,
            stock: v.stock + 5,
          })),
          { options: { Size: "38", Color: "Black" }, price: 600, stock: 4 },
        ],
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const after = (await productDoc(tee))!.variants!;
      expect(after).toHaveLength(4);
      expect(after.find((v) => v.options["Size"] === "M")!.id).toBe(m.id);
      expect(after.find((v) => v.options["Size"] === "M")!.stock).toBe(m.stock + 5);

      const forged = await patch(other, `/api/seller/products/${tee}`, { variants: [] });
      expect(forged.status).toBe(404);
      const neg = await patch(seller, `/api/seller/products/${tee}`, {
        variants: after.map((v) => ({ ...v, stock: -3 })),
      });
      expect(neg.status).toBe(400);
      // the old size chart is still there and can be removed
      expect((await productDoc(tee))!.size_chart).not.toBeNull();
      await patch(seller, `/api/seller/products/${tee}`, { size_chart: null });
      expect((await productDoc(tee))!.size_chart).toBeNull();
    });
  });

  // ---- Pricing modes, WhatsApp, seller payment setup, checkout payment ------------

  describe("pricing modes, WhatsApp and seller payments", () => {
    const shirtBody = (mode: "same" | "per_variant") => ({
      name: `Polo ${mode}`,
      category: "fashion",
      price: 500,
      condition: "new",
      product_type: "shirt",
      variant_pricing: mode,
      online_payment: true,
      variant_options: [
        { name: "Size", kind: "size", values: ["M", "L"] },
        { name: "Color", kind: "color", values: ["Navy"] },
      ],
      variants: [
        { options: { Size: "M", Color: "Navy" }, price: 480, stock: 5, sku: "P-M" },
        { options: { Size: "L", Color: "Navy" }, price: 560, stock: 5, sku: "P-L" },
      ],
    });

    it("same-price mode ignores per-variant prices; per-variant mode keeps them", async () => {
      let r = await post(seller, "/api/seller/products", shirtBody("same"));
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body.variant_pricing).toBe("same");
      expect((r.body.variants as V[]).map((v) => v.price)).toEqual([null, null]);
      expect((r.body.variants as V[]).map((v) => v.stock)).toEqual([5, 5]);
      r = await post(seller, "/api/seller/products", shirtBody("per_variant"));
      expect(r.status).toBe(201);
      shirt = r.body.id;
      expect((r.body.variants as V[]).map((v) => v.price)).toEqual([480, 560]);
      // switching an existing product to one price clears the per-variant prices
      const vs = (await productDoc(shirt))!.variants!;
      r = await patch(seller, `/api/seller/products/${shirt}`, {
        variant_pricing: "same",
        variants: vs.map((v) => ({ id: v.id, options: v.options, price: v.price, stock: v.stock })),
      });
      expect(r.status).toBe(200);
      expect((await productDoc(shirt))!.variants!.map((v) => v.price)).toEqual([null, null]);
      await patch(seller, `/api/seller/products/${shirt}`, {
        variant_pricing: "per_variant",
        variants: vs.map((v) => ({ id: v.id, options: v.options, price: v.price, stock: v.stock })),
      });
      expect((await productDoc(shirt))!.variants!.map((v) => v.price)).toEqual([480, 560]);
    });

    it("WhatsApp is optional, exactly 10 digits after +880, and shows on listings", async () => {
      for (const bad of ["188324000", "18832400001", "01883240000", "18832abc00"]) {
        const r = await patch(seller, "/api/seller/store", { whatsapp: bad });
        expect(r.status, bad).toBe(400);
      }
      expect((await patch(seller, "/api/seller/store", { whatsapp: "1883 240000" })).status).toBe(
        200,
      );
      expect((await db.col.stores().findOne({ _id: store }))!.whatsapp).toBe("1883240000");
      const list = (await request(app).get("/api/products?university=diu")).body as {
        id: string;
        store_whatsapp: string | null;
      }[];
      expect(list.find((p) => p.id === shirt)!.store_whatsapp).toBe("1883240000");
      expect((await patch(seller, "/api/seller/store", { whatsapp: "" })).status).toBe(200);
      expect((await db.col.stores().findOne({ _id: store }))!.whatsapp).toBeNull();
      await patch(seller, "/api/seller/store", { whatsapp: "1883240000" });
    });

    it("sellers set bKash/Nagad accounts for their own store only, validated", async () => {
      let r = await patch(seller, "/api/seller/store", {
        payment_methods: { bkash: { account_type: "personal", number: "0188324" } },
      });
      expect(r.status).toBe(400);
      r = await patch(seller, "/api/seller/store", {
        payment_methods: { bkash: { account_type: "boss", number: "01883240000" } },
      });
      expect(r.status).toBe(400);
      r = await patch(seller, "/api/seller/store", {
        payment_methods: {
          bkash: { account_type: "personal", number: "01883240000" },
          nagad: { account_type: "merchant", number: "01712345678" },
        },
      });
      expect(r.status).toBe(200);
      // the other seller's call only ever touches the other seller's own store
      await patch(other, "/api/seller/store", {
        payment_methods: { bkash: { account_type: "agent", number: "01999999999" } },
      });
      expect((await db.col.stores().findOne({ _id: store }))!.payment_methods!.bkash!.number).toBe(
        "01883240000",
      );
      const mine = (await other.get("/api/seller/account")).body.store;
      expect(JSON.stringify(mine)).not.toContain("01883240000");
      // never part of public store data
      const pub = JSON.stringify((await request(app).get(`/api/stores/${store}`)).body);
      expect(pub).not.toContain("01883240000");
    });

    it("checkout offers wallets only when every product of the store allows online payment", async () => {
      let r = await post(seller, "/api/seller/products", {
        name: "Cash Only Mug",
        category: "hostel",
        price: 200,
        condition: "new",
      });
      codOnly = r.body.id;
      r = await post(other, "/api/seller/products", {
        name: "Other Shop Pen",
        category: "stationery",
        price: 30,
        condition: "new",
        online_payment: true,
      });
      otherItem = r.body.id;
      const opts = async (ids: string[]) =>
        (await post(buyer, "/api/orders/payment-options", { product_ids: ids })).body as {
          store_id: string;
          methods: Record<string, { account_type: string; number: string }>;
        }[];
      let o = await opts([shirt]);
      expect(Object.keys(o[0]!.methods).sort()).toEqual(["bkash", "nagad"]);
      expect(o[0]!.methods["nagad"]).toEqual({ account_type: "merchant", number: "01712345678" });
      o = await opts([shirt, codOnly]);
      expect(o[0]!.methods).toEqual({});
      o = await opts([otherItem]);
      expect(o[0]!.methods["bkash"]!.account_type).toBe("agent");
      expect(
        (await post(agent(), "/api/orders/payment-options", { product_ids: [shirt] })).status,
      ).toBe(401);
    });

    const vid = async (size: string) =>
      (await productDoc(shirt))!.variants!.find((v) => v.options["Size"] === size)!.id;

    it("online payment needs a supported wallet and a TrxID; COD always works", async () => {
      const m = await vid("M");
      let r = await post(buyer, "/api/orders", {
        university: "diu",
        items: [
          { product_id: shirt, variant_id: m, quantity: 1 },
          { product_id: codOnly, quantity: 1 },
        ],
        name: "Buyer",
        phone: "01700000000",
        fulfillment: "pickup",
        address: "Hall 2",
        payment_method: "bkash",
        payer_number: "01811 223344",
        trx_ids: { [store]: "ABC12345XY" },
      });
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/doesn't accept bKash/);
      r = await post(buyer, "/api/orders", {
        university: "diu",
        items: [{ product_id: shirt, variant_id: m, quantity: 1 }],
        name: "Buyer",
        phone: "01700000000",
        fulfillment: "pickup",
        address: "Hall 2",
        payment_method: "bkash",
        payer_number: "01811223344",
      });
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/TrxID/);
      r = await post(buyer, "/api/orders", {
        university: "diu",
        items: [
          { product_id: shirt, variant_id: m, quantity: 1 },
          { product_id: codOnly, quantity: 1 },
        ],
        name: "Buyer",
        phone: "01700000000",
        fulfillment: "pickup",
        address: "Hall 2",
      });
      expect(r.status).toBe(201);
      const cod = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(cod.payment).toEqual({ method: "cod", status: "cod" });
    });

    let paidOrder: string;
    it("saves wallet, account type, amount and TrxID per store — as unverified", async () => {
      const l = await vid("L");
      const r = await post(buyer, "/api/orders", {
        university: "diu",
        items: [
          { product_id: shirt, variant_id: l, quantity: 2, price: 1 },
          { product_id: otherItem, quantity: 1 },
        ],
        name: "Buyer",
        phone: "01700000000",
        fulfillment: "pickup",
        address: "Hall 2",
        payment_method: "bkash",
        payer_number: "01811 223344",
        trx_ids: { [store]: "trx 1111 aaaa", [otherStore]: "TRX2222BBBB" },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const orders = await db.col
        .orders()
        .find({ _id: { $in: r.body.ids } })
        .toArray();
      const mine = orders.find((o) => o.store_id === store)!;
      paidOrder = mine._id;
      expect(mine.payment).toMatchObject({
        method: "bkash",
        account_type: "personal",
        account_number: "01883240000",
        // personal account (Send Money): ৳1120 + 1.85% cash-out = 1140.72, rounded up
        amount: 1141,
        base_amount: 1120,
        cashout_charge: 21,
        trx_id: "TRX1111AAAA",
        payer_number: "01811223344",
        status: "pending_verification",
      });
      expect(orders.find((o) => o.store_id === otherStore)!.payment).toMatchObject({
        account_type: "agent",
        amount: 30, // agent (Cash Out): no charge added
        cashout_charge: 0,
        trx_id: "TRX2222BBBB",
      });
      // the buyer's API view never claims it's paid
      const view = (
        (await buyer.get("/api/orders")).body as { id: string; payment: { status: string } }[]
      ).find((o) => o.id === paidOrder)!;
      expect(view.payment.status).toBe("pending_verification");
      expect(JSON.stringify(view)).not.toContain("payment_trx_key");
    });

    it("online payment needs the buyer's own wallet number", async () => {
      for (const payer of [undefined, "", "0181122", "01211223344"]) {
        const r = await post(buyer, "/api/orders", {
          university: "diu",
          items: [{ product_id: shirt, variant_id: await vid("M"), quantity: 1 }],
          name: "Buyer",
          phone: "01700000000",
          fulfillment: "pickup",
          address: "Hall 2",
          payment_method: "nagad",
          ...(payer === undefined ? {} : { payer_number: payer }),
          trx_ids: { [store]: "NGD5555XYZ" },
        });
        expect(r.status, String(payer)).toBe(400);
        expect(r.body.error).toMatch(/Nagad number you paid from/);
      }
    });

    it("a TrxID can't be reused for another order", async () => {
      const r = await post(buyer2, "/api/orders", {
        university: "diu",
        items: [{ product_id: shirt, variant_id: await vid("M"), quantity: 1 }],
        name: "Buyer Two",
        phone: "01700000000",
        fulfillment: "pickup",
        address: "Hall 4",
        payment_method: "bkash",
        payer_number: "01811 223344",
        trx_ids: { [store]: "TRX1111AAAA" },
      });
      expect(r.status).toBe(409);
      expect(r.body.error).toMatch(/already been used/);
      // and the failed order didn't take stock
      expect(
        (await productDoc(shirt))!.variants!.find((v) => v.options["Size"] === "M")!.stock,
      ).toBe(4);
    });

    it("only the order's own seller can verify the payment, once", async () => {
      expect(
        (await post(other, `/api/seller/orders/${paidOrder}/payment`, { action: "verify" })).status,
      ).toBe(404);
      expect(
        (await post(buyer, `/api/seller/orders/${paidOrder}/payment`, { action: "verify" })).status,
      ).not.toBe(200);
      // Goods can't be marked delivered while the payment is unchecked.
      let r = await post(seller, `/api/seller/orders/${paidOrder}/status`, { status: "delivered" });
      expect(r.status).toBe(409);
      expect(r.body.error).toMatch(/Verify or reject/);
      r = await post(seller, `/api/seller/orders/${paidOrder}/payment`, { action: "verify" });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.payment.status).toBe("verified");
      r = await post(seller, `/api/seller/orders/${paidOrder}/payment`, {
        action: "reject",
        reason: "Payment not received",
      });
      expect(r.status).toBe(409);
      // Once the money is confirmed the buyer can't cancel on their own.
      r = await post(buyer, `/api/orders/${paidOrder}/cancel`);
      expect(r.status).toBe(409);
      expect(r.body.error).toMatch(/Message the seller/);
      expect((await db.col.orders().findOne({ _id: paidOrder }))?.status).toBe("confirmed");
      r = await post(seller, `/api/seller/orders/${paidOrder}/status`, { status: "delivered" });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    });
  });

  // ---- Seller auto-reply ------------------------------------------------------------

  describe("seller auto-reply", () => {
    const openChat = async (a: Agent, productId: string) => {
      const r = await post(a, "/api/chat/open", { product_id: productId, university: "diu" });
      expect([200, 201], JSON.stringify(r.body)).toContain(r.status);
      return r.body.id as string;
    };
    const send = (a: Agent, conv: string, body: string) =>
      post(a, `/api/chat/conversations/${conv}/messages`, { body });
    const messages = async (a: Agent, conv: string) =>
      (await a.get(`/api/chat/conversations/${conv}/messages`)).body as {
        body: string;
        sender_role: string;
        auto_reply?: boolean;
      }[];

    it("is off by default with the default English message", async () => {
      const r = await seller.get("/api/seller/auto-reply");
      expect(r.status).toBe(200);
      expect(r.body.enabled).toBe(false);
      expect(r.body.message).toMatch(/^Hello \{buyer_name\},\nThank you for contacting us!/);
      expect(r.body.message).toContain("We appreciate your patience. Thank you!");
      expect((await buyer.get("/api/seller/auto-reply")).status).toBe(404); // not a seller
      expect((await request(app).get("/api/seller/auto-reply")).status).toBe(401);
    });

    it("validates and saves only the seller's own store", async () => {
      expect(
        (await put(seller, "/api/seller/auto-reply", { enabled: true, message: "  " })).status,
      ).toBe(400);
      expect(
        (await put(seller, "/api/seller/auto-reply", { enabled: true, message: "x".repeat(1001) }))
          .status,
      ).toBe(400);
      const def = (await seller.get("/api/seller/auto-reply")).body.default_message as string;
      const r = await put(seller, "/api/seller/auto-reply", { enabled: true, message: def });
      expect(r.status).toBe(200);
      expect((await db.col.stores().findOne({ _id: store }))!.auto_reply).toEqual({
        enabled: true,
        message: def,
      });
      expect((await db.col.stores().findOne({ _id: otherStore }))!.auto_reply ?? null).toBeNull();
    });

    let conv1: string;
    it("replies once, right after the buyer's first message, with the buyer's name", async () => {
      conv1 = await openChat(buyer, codOnly);
      // opening a chat alone sends nothing
      expect(await messages(buyer, conv1)).toHaveLength(0);
      expect((await send(buyer, conv1, "Is this mug still available?")).status).toBe(201);
      let list = await messages(buyer, conv1);
      expect(list).toHaveLength(2);
      expect(list[0]).toMatchObject({ sender_role: "buyer", body: "Is this mug still available?" });
      expect(list[1]!.auto_reply).toBe(true);
      expect(list[1]!.sender_role).toBe("seller");
      expect(list[1]!.body.startsWith("Hello Buyer One,\nThank you for contacting us!")).toBe(true);
      expect(list[1]!.body).not.toContain("{buyer_name}");
      // later messages don't trigger another
      await send(buyer, conv1, "Can I pick it up today?");
      await send(seller, conv1, "Yes, after 3 pm.");
      await send(buyer, conv1, "Great, thanks!");
      list = await messages(seller, conv1);
      expect(list).toHaveLength(5);
      expect(list.filter((m) => m.auto_reply)).toHaveLength(1);
      // the seller's own auto-reply never counts as unread for the seller
      const unread = (await seller.get("/api/chat/unread?inbox=seller")).body as Record<
        string,
        number
      >;
      expect(unread[conv1]).toBe(3);
    });

    it("concurrent first messages still produce exactly one auto-reply", async () => {
      const conv = await openChat(buyer2, simple);
      const rs = await Promise.all(
        Array.from({ length: 6 }, (_, i) => send(buyer2, conv, `hello ${i}`)),
      );
      expect(rs.every((r) => r.status === 201)).toBe(true);
      const list = await messages(buyer2, conv);
      expect(list.filter((m) => m.auto_reply)).toHaveLength(1);
      expect(list.find((m) => m.auto_reply)!.body).toContain("Hello Buyer Two,");
      expect(
        await db.col.messages().countDocuments({ conversation_id: conv, auto_reply: true }),
      ).toBe(1);
    });

    it("switched off: new conversations get no auto-reply; other stores never do", async () => {
      const def = (await seller.get("/api/seller/auto-reply")).body.message as string;
      await put(seller, "/api/seller/auto-reply", { enabled: false, message: def });
      const conv = await openChat(buyer2, codOnly);
      await send(buyer2, conv, "Hi!");
      expect((await messages(buyer2, conv)).filter((m) => m.auto_reply)).toHaveLength(0);
      const convOther = await openChat(buyer, otherItem);
      await send(buyer, convOther, "Hi other shop");
      expect((await messages(buyer, convOther)).filter((m) => m.auto_reply)).toHaveLength(0);
      // turning it on later doesn't reply to a conversation that already started
      await put(seller, "/api/seller/auto-reply", {
        enabled: true,
        message: "Thanks {buyer_name}!",
      });
      await send(buyer2, conv, "Anyone there?");
      expect((await messages(buyer2, conv)).filter((m) => m.auto_reply)).toHaveLength(0);
    });

    it("uses the seller's edited message", async () => {
      const conv = await openChat(buyer2, shirt);
      await send(buyer2, conv, "Do you have size L?");
      const auto = (await messages(buyer2, conv)).find((m) => m.auto_reply)!;
      expect(auto.body).toBe("Thanks Buyer Two!");
    });
  });

  // ---- Analytics ----------------------------------------------------------------------

  describe("analytics", () => {
    it("seller analytics match the store's own records", async () => {
      expect((await request(app).get("/api/seller/analytics")).status).toBe(401);
      expect((await buyer.get("/api/seller/analytics")).status).toBe(404); // not a seller
      expect((await seller.get("/api/seller/analytics?range=5y")).status).toBe(400);
      // deliver one confirmed order: only delivered orders count as sold
      const toDeliver = (await db.col.orders().findOne({ store_id: store, status: "confirmed" }))!;
      expect(
        (await post(seller, `/api/seller/orders/${toDeliver._id}/status`, { status: "delivered" }))
          .status,
      ).toBe(200);
      for (const range of ["7d", "30d", "90d", "12m"]) {
        const r = await seller.get(`/api/seller/analytics?range=${range}`);
        expect(r.status, range).toBe(200);
        const a = r.body;
        expect(a.sales_series).toHaveLength(
          range === "7d" ? 7 : range === "30d" ? 30 : range === "90d" ? 90 : 12,
        );
        const orders = await db.col.orders().find({ store_id: store }).toArray();
        // only delivered orders count as sold; confirmed ones are pending money
        const delivered = orders.filter((o) => o.status === "delivered");
        const sales = Math.round(delivered.reduce((n, o) => n + o.subtotal, 0) * 100) / 100;
        const confirmed = orders.filter((o) => o.status === "confirmed");
        expect(a.kpis.pending_orders).toBe(confirmed.length);
        expect(a.kpis.pending_money).toBe(
          Math.round(confirmed.reduce((n, o) => n + o.subtotal, 0) * 100) / 100,
        );
        expect(a.kpis.units.value).toBe(
          delivered.reduce((n, o) => n + o.items.reduce((m, i) => m + i.quantity, 0), 0),
        );
        expect(a.kpis.orders.value).toBe(orders.length);
        expect(a.kpis.sales.value).toBe(sales);
        // the series adds up to the KPI, and the heatmap counts every order
        const seriesTotal = a.sales_series.reduce(
          (n: number, p: { value: number }) => n + p.value,
          0,
        );
        expect(Math.round(seriesTotal * 100) / 100).toBe(sales);
        expect(a.heatmap.flat().reduce((n: number, x: number) => n + x, 0)).toBe(orders.length);
        expect(a.status.reduce((n: number, b: { value: number }) => n + b.value, 0)).toBe(
          orders.length,
        );
      }
      const a = (await seller.get("/api/seller/analytics?range=30d")).body;
      const pay = Object.fromEntries(
        a.payments.map((b: { key: string; value: number }) => [b.key, b.value]),
      );
      expect(pay["bkash"]).toBeGreaterThan(0);
      expect(a.top_products.length).toBeGreaterThan(0);
      // top products = delivered items only
      const deliveredIds = new Set(
        (await db.col.orders().find({ store_id: store, status: "delivered" }).toArray()).flatMap(
          (o) => o.items.map((i) => i.product_id),
        ),
      );
      for (const p of a.top_products as { key: string }[])
        expect(deliveredIds.has(p.key)).toBe(true);
      expect(a.status.map((b: { key: string }) => b.key)).toEqual([
        "confirmed",
        "delivered",
        "cancelled",
      ]);
      expect(a.kpis.followers_total).toBe(
        await db.col.storeFollows().countDocuments({ store_id: store }),
      );
      expect(a.kpis.conversations.value).toBeGreaterThan(0);
      expect(a.kpis.avg_response_minutes).not.toBeNull(); // the seller replied in a chat
      expect(a.kpis.active_products).toBe(
        await db.col.products().countDocuments({ store_id: store, is_active: true }),
      );
      // only this store's orders
      const other2 = (await other.get("/api/seller/analytics?range=30d")).body;
      expect(other2.kpis.orders.value).toBe(
        await db.col.orders().countDocuments({ store_id: otherStore }),
      );
    });

    it("old Pending/Processing/Shipped orders become Confirmed", async () => {
      const { payment_trx_key: _k, ...tpl } = (await db.col.orders().findOne({ store_id: store }))!;
      const ids = ["pending", "processing", "shipped"].map(() => crypto.randomUUID());
      await db.col.orders().insertMany(
        ["pending", "processing", "shipped"].map((st, i) => ({
          ...tpl,
          _id: ids[i]!,
          status: st as never,
          payment: { method: "cod" as const, status: "cod" as const },
        })),
      );
      // the API already shows them as Confirmed…
      const list = (await seller.get("/api/seller/orders")).body as {
        id: string;
        status: string;
      }[];
      for (const id of ids) expect(list.find((o) => o.id === id)!.status).toBe("confirmed");
      // …and the one-time migration rewrites them (idempotent)
      expect(await db.migrateOrderStatuses()).toBe(3);
      expect(await db.migrateOrderStatuses()).toBe(0);
      expect(await db.col.orders().countDocuments({ _id: { $in: ids }, status: "confirmed" })).toBe(
        3,
      );
      // a seller can deliver a formerly "shipped" order
      const r = await post(seller, `/api/seller/orders/${ids[2]}/status`, { status: "delivered" });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      await db.col.orders().deleteMany({ _id: { $in: ids } });
    });

    it("admin analytics: admins only, platform-wide totals", async () => {
      expect((await seller.get("/api/admin/analytics")).status).toBe(403);
      const r = await admin.get("/api/admin/analytics?range=30d");
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const a = r.body;
      const orders = await db.col.orders().find({}).toArray();
      const gmv =
        Math.round(
          orders.filter((o) => o.status === "delivered").reduce((n, o) => n + o.subtotal, 0) * 100,
        ) / 100;
      expect(a.kpis.orders.value).toBe(orders.length);
      expect(a.kpis.gmv.value).toBe(gmv);
      expect(a.kpis.active_stores.value).toBe(new Set(orders.map((o) => o.store_id)).size);
      expect(a.kpis.new_users.value).toBe(await db.col.users().countDocuments({}));
      expect(a.users_series.reduce((n: number, p: { value: number }) => n + p.value, 0)).toBe(
        a.kpis.new_users.value,
      );
      expect(a.kpis.new_stores.value).toBe(3);
      expect(a.kpis.approved_stores).toBe(2);
      expect(a.kpis.pending_stores).toBe(1);
      expect(a.top_stores.map((s: { label: string }) => s.label)).toContain("Style Hub");
      expect(a.categories.length).toBeGreaterThan(0);
    });
  });
});
