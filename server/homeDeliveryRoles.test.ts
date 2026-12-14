/**
 * Home & Living, cotton-weight pricing, delivery days and same-day delivery, Pre-Owned
 * fixed / negotiable prices, account switching and the administrative roles (Admin,
 * Moderator) end to end against a real MongoDB replica set.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient, ObjectId } from "mongodb";
import { HOME_LIVING, SUBCATEGORIES } from "../shared/categoryTree";
import { addDays, dhakaDate } from "../shared/deliveryTime";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";
const CLOUD = "https://res.cloudinary.com/testcloud/image/upload/v1";

const bedding = SUBCATEGORIES[HOME_LIVING]!.find((s) => s.name === "Bedding & Mattress")!;
const kitchen = SUBCATEGORIES[HOME_LIVING]!.find((s) => s.name === "Kitchen & Dining")!;
const itemSlug = (s: typeof bedding, name: string) => s.items.find((i) => i.name === name)!.slug;
const COTTON_MATTRESS = itemSlug(bedding, "Cotton Mattress");
const BEDSHEET = itemSlug(bedding, "Bedsheet");

describe.skipIf(!MONGO)("Home & Living, delivery and roles", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  const dbName = `cc_hdr_${Date.now()}`;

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
  const users = () => client.db(dbName).collection("user");
  const verify = (email: string) => users().updateOne({ email }, { $set: { emailVerified: true } });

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
      category: "Home & Living",
      contact_number: "01711111111",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body.id as string;
  }

  let admin: Agent, buyer: Agent, seller: Agent, other: Agent;
  let buyerId: string, sellerId: string;
  let store: string, otherStore: string;
  let mattress: string, sheet: string, foreignProduct: string;

  it("sets up an admin, a buyer and two approved stores", async () => {
    admin = await signUp("admin@diu.edu.bd", "Admin");
    await verify("admin@diu.edu.bd");
    buyer = await signUp("buyer@diu.edu.bd", "Buyer One");
    seller = await signUp("seller@diu.edu.bd", "Seller");
    other = await signUp("other@diu.edu.bd", "Other Seller");
    buyerId = await userIdOf(buyer);
    sellerId = await userIdOf(seller);
    store = await openStore(seller, "Cozy Home");
    otherStore = await openStore(other, "Kitchen Corner");
    for (const id of [store, otherStore])
      expect(
        (await post(admin, `/api/admin/stores/${id}/status`, { status: "approved" })).status,
      ).toBe(200);
    expect(sellerId).toBeTruthy();
  });

  // ---- Home & Living hierarchy ------------------------------------------------------

  describe("Home & Living", () => {
    const base = { category: HOME_LIVING, price: 900, condition: "new" };

    it("needs a valid subcategory and item type", async () => {
      for (const extra of [
        {},
        { subcategory: bedding.slug },
        { subcategory: "not-a-subcategory", item_type: BEDSHEET },
        { subcategory: bedding.slug, item_type: "frying-pan" },
        { subcategory: kitchen.slug, item_type: BEDSHEET },
      ])
        expect(
          (await post(seller, "/api/seller/products", { ...base, name: "Sheet", ...extra })).status,
        ).toBe(400);
      const r = await post(seller, "/api/seller/products", {
        ...base,
        name: "Cotton Bedsheet Set",
        subcategory: bedding.slug,
        item_type: BEDSHEET,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      sheet = r.body.id;
      expect(await db.col.products().findOne({ _id: sheet })).toMatchObject({
        category: HOME_LIVING,
        subcategory: bedding.slug,
        item_type: BEDSHEET,
      });
    });

    it("drops a hierarchy sent for a category without subcategories", async () => {
      const r = await post(other, "/api/seller/products", {
        name: "Steel Water Bottle",
        category: "others",
        category_other: "Bottles",
        price: 300,
        condition: "new",
        subcategory: bedding.slug,
        item_type: BEDSHEET,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      foreignProduct = r.body.id;
      const doc = await db.col.products().findOne({ _id: foreignProduct });
      expect(doc?.subcategory ?? null).toBeNull();
      expect(doc?.item_type ?? null).toBeNull();
    });

    it("filters the catalogue by subcategory and item, and finds items by their type", async () => {
      const page = async (qs: string) =>
        (await request(app).get(`/api/catalog?university=diu&${qs}`)).body as {
          items: Array<{ id: string }>;
        };
      const ids = (p: { items: Array<{ id: string }> }) => p.items.map((i) => i.id);
      expect(ids(await page(`cats=${HOME_LIVING}`))).toContain(sheet);
      expect(ids(await page(`cats=${HOME_LIVING}&sub=${bedding.slug}`))).toContain(sheet);
      expect(ids(await page(`cats=${HOME_LIVING}&sub=${kitchen.slug}`))).not.toContain(sheet);
      expect(ids(await page(`cats=${HOME_LIVING}&sub=${bedding.slug}&item=${BEDSHEET}`))).toContain(
        sheet,
      );
      expect(
        ids(await page(`cats=${HOME_LIVING}&sub=${bedding.slug}&item=${COTTON_MATTRESS}`)),
      ).not.toContain(sheet);
      // "Bedsheet" is the item type, not in the product name ("Cotton Bedsheet Set" has it,
      // so search for the subcategory word instead).
      expect(ids(await page("q=mattress"))).not.toContain(foreignProduct);
      expect(ids(await page(`q=${encodeURIComponent("bedding")}`))).toContain(sheet);
    });

    it("Pre-Owned uses the same hierarchy and filters", async () => {
      const uid = await userIdOf(buyer);
      const listing = (extra: object) => ({
        university_slug: "diu",
        title: "Single foam mattress",
        description: "Used for one semester, clean and firm.",
        price: 2500,
        condition: "good",
        images: [`${CLOUD}/campuscart/preowned/${uid}/a.jpg`],
        location: "Hall 3",
        category: "Home & Living",
        ...extra,
      });
      expect((await post(buyer, "/api/preowned", listing({}))).status).toBe(400);
      expect(
        (await post(buyer, "/api/preowned", listing({ subcategory: bedding.slug }))).status,
      ).toBe(400);
      const r = await post(
        buyer,
        "/api/preowned",
        listing({ subcategory: bedding.slug, item_type: itemSlug(bedding, "Foam Mattress") }),
      );
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const list = async (qs: string) =>
        (
          (await request(app).get(`/api/preowned?university=diu&${qs}`)).body as Array<{
            id: string;
          }>
        ).map((l) => l.id);
      const cat = `category=${encodeURIComponent("Home & Living")}`;
      expect(await list(cat)).toContain(r.body.id);
      expect(await list(`${cat}&sub=${bedding.slug}`)).toContain(r.body.id);
      expect(await list(`${cat}&sub=${kitchen.slug}`)).not.toContain(r.body.id);
      expect(
        await list(`${cat}&sub=${bedding.slug}&item=${itemSlug(bedding, "Foam Mattress")}`),
      ).toContain(r.body.id);
      expect(await list(`${cat}&sub=${bedding.slug}&item=${BEDSHEET}`)).not.toContain(r.body.id);
    });
  });

  // ---- Cotton weight pricing --------------------------------------------------------

  describe("cotton weight pricing", () => {
    const cotton = (extra: object = {}) => ({
      name: "Cotton Mattress",
      category: HOME_LIVING,
      subcategory: bedding.slug,
      item_type: COTTON_MATTRESS,
      price: 1500,
      condition: "new",
      product_type: "cotton",
      variant_options: [{ name: "Cotton weight", kind: "weight", values: ["2 kg", "3 kg"] }],
      variants: [
        { options: { "Cotton weight": "2 kg" }, price: 1500, stock: 4 },
        { options: { "Cotton weight": "3 kg" }, price: 2100, stock: 2 },
      ],
      ...extra,
    });

    it("is refused for items that aren't cotton-filled", async () => {
      const r = await post(seller, "/api/seller/products", cotton({ item_type: BEDSHEET }));
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/cotton-filled/);
      // a weight option without the cotton type is refused too
      expect(
        (await post(seller, "/api/seller/products", cotton({ product_type: "general" }))).status,
      ).toBe(400);
    });

    it("needs a price for every weight and valid kilograms", async () => {
      expect(
        (
          await post(
            seller,
            "/api/seller/products",
            cotton({
              variants: [
                { options: { "Cotton weight": "2 kg" }, price: null, stock: 4 },
                { options: { "Cotton weight": "3 kg" }, price: 2100, stock: 2 },
              ],
            }),
          )
        ).status,
      ).toBe(400);
      expect(
        (
          await post(
            seller,
            "/api/seller/products",
            cotton({
              variant_options: [{ name: "Cotton weight", kind: "weight", values: ["heavy"] }],
              variants: [{ options: { "Cotton weight": "heavy" }, price: 100, stock: 1 }],
            }),
          )
        ).status,
      ).toBe(400);
    });

    it("stores a price per weight and charges the chosen weight's price", async () => {
      const r = await post(seller, "/api/seller/products", cotton());
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      mattress = r.body.id;
      const doc = (await db.col.products().findOne({ _id: mattress }))!;
      const three = doc.variants!.find((v) => v.weight?.kg === 3)!;
      expect(three.price).toBe(2100);
      expect(three.weight).toEqual({ kg: 3 });
      const o = await post(buyer, "/api/orders", {
        university: "diu",
        items: [{ product_id: mattress, variant_id: three.id, quantity: 1, price: 1 }],
        name: "Buyer",
        phone: "01700000000",
        fulfillment: "pickup",
        address: "Hall 2, Room 7",
      });
      expect(o.status, JSON.stringify(o.body)).toBe(201);
      const order = (await db.col.orders().findOne({ _id: o.body.ids[0] }))!;
      expect(JSON.stringify(order.items)).toContain("3 kg");
      expect(order.items[0]).toMatchObject({ unit_price: 2100, variant_id: three.id });
    });
  });

  // ---- Delivery days and same-day delivery ------------------------------------------

  describe("delivery time", () => {
    const today = dhakaDate(new Date());

    it("rejects invalid delivery time settings", async () => {
      // the store delivers to Dattapara only
      expect(
        (
          await patch(seller, "/api/seller/store", {
            delivery: {
              zones: { dattapara: { charge: 30, free: false, active: true } },
              pickup: true,
            },
          })
        ).status,
      ).toBe(200);
      for (const delivery_time of [
        { max_days: 0 },
        { max_days: 31 },
        { max_days: 2.5 },
        { delay: { message: "Eid", until: today } }, // message too short
        { delay: { message: "Closed for Eid holidays", until: addDays(today, -1) } },
        { delay: { message: "Closed for Eid holidays", until: addDays(today, 61) } },
        { same_day: { enabled: true, cutoff: "25:00", zones: [], products: "all" } },
        { same_day: { enabled: true, cutoff: "15:00", zones: ["nowhere"], products: "all" } },
        { same_day: { enabled: true, cutoff: "15:00", zones: [], products: [foreignProduct] } },
        { same_day: { enabled: true, cutoff: "15:00", zones: [], products: [] } },
      ])
        expect(
          (await patch(seller, "/api/seller/store", { delivery_time })).status,
          JSON.stringify(delivery_time),
        ).toBe(400);
    });

    it("saves the guarantee and same-day settings and shows them publicly", async () => {
      const r = await patch(seller, "/api/seller/store", {
        delivery_time: {
          max_days: 3,
          delay: null,
          same_day: { enabled: true, cutoff: "23:59", zones: ["dattapara"], products: "all" },
        },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const stores = (await request(app).get("/api/stores?university=diu")).body as Array<{
        id: string;
        delivery_time?: { max_days: number };
      }>;
      expect(stores.find((s) => s.id === store)?.delivery_time).toMatchObject({ max_days: 3 });
      const opts = (await post(buyer, "/api/orders/payment-options", { product_ids: [sheet] }))
        .body;
      expect(opts[0].delivery_time).toMatchObject({ max_days: 3 });
    });

    const place = (body: object = {}) =>
      post(buyer, "/api/orders", {
        university: "diu",
        items: [{ product_id: sheet, quantity: 1 }],
        name: "Buyer",
        phone: "01700000000",
        fulfillment: "delivery",
        zone: "dattapara",
        address: "House 4, Road 2",
        ...body,
      });
    const orderOf = async (r: { body: { ids: string[] } }) =>
      (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;

    let lateOrder: string, pickupOrder: string;

    it("copies the promise onto the order; before the cutoff it qualifies for same-day", async () => {
      const r = await place();
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const o = await orderOf(r);
      expect(o.delivery_promise).toMatchObject({
        max_days: 3,
        deliver_by: addDays(dhakaDate(o.created_at as Date), 3),
        delay: null,
        same_day: true,
        same_day_cutoff: "23:59",
      });
      // an order that qualifies needs no arrangement
      expect(
        (await post(buyer, `/api/orders/${o._id}/same-day`, { action: "request" })).status,
      ).toBe(409);
    });

    it("after the cutoff it doesn't qualify, but buyer and seller can agree on it", async () => {
      await patch(seller, "/api/seller/store", {
        delivery_time: {
          same_day: { enabled: true, cutoff: "00:00", zones: ["dattapara"], products: "all" },
        },
      });
      const r = await place();
      expect(r.status).toBe(201);
      const o = await orderOf(r);
      lateOrder = o._id;
      expect(o.delivery_promise).toMatchObject({ same_day: false, same_day_cutoff: "00:00" });

      // nobody else can touch it; the asker can't answer their own request
      expect(
        (await post(other, `/api/orders/${lateOrder}/same-day`, { action: "request" })).status,
      ).toBe(404);
      expect(
        (await post(buyer, `/api/orders/${lateOrder}/same-day`, { action: "confirm" })).status,
      ).toBe(409);
      let s = await post(buyer, `/api/orders/${lateOrder}/same-day`, {
        action: "request",
        note: "Need it tonight please",
      });
      expect(s.status, JSON.stringify(s.body)).toBe(200);
      expect(
        (await post(buyer, `/api/orders/${lateOrder}/same-day`, { action: "request" })).status,
      ).toBe(409);
      expect(
        (await post(buyer, `/api/orders/${lateOrder}/same-day`, { action: "confirm" })).status,
      ).toBe(403);
      s = await post(seller, `/api/orders/${lateOrder}/same-day`, { action: "confirm" });
      expect(s.status, JSON.stringify(s.body)).toBe(200);
      const saved = (await db.col.orders().findOne({ _id: lateOrder }))!;
      expect(saved.same_day).toMatchObject({
        status: "confirmed",
        requested_by: "buyer",
        note: "Need it tonight please",
      });
      expect(saved.same_day?.answered_at).toBeTruthy();
      expect(
        (await post(seller, `/api/orders/${lateOrder}/same-day`, { action: "decline" })).status,
      ).toBe(409);
    });

    it("a seller's request can be declined by the buyer", async () => {
      const r = await place();
      const id = (await orderOf(r))._id;
      expect((await post(seller, `/api/orders/${id}/same-day`, { action: "request" })).status).toBe(
        200,
      );
      expect((await post(buyer, `/api/orders/${id}/same-day`, { action: "decline" })).status).toBe(
        200,
      );
      expect((await db.col.orders().findOne({ _id: id }))!.same_day?.status).toBe("declined");
    });

    it("pickup orders and finished orders can't be arranged", async () => {
      const r = await place({ fulfillment: "pickup", zone: undefined, address: undefined });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      pickupOrder = r.body.ids[0];
      expect(
        (await db.col.orders().findOne({ _id: pickupOrder }))!.delivery_promise?.same_day,
      ).toBe(false);
      expect(
        (await post(buyer, `/api/orders/${pickupOrder}/same-day`, { action: "request" })).status,
      ).toBe(409);
      expect(
        (await post(seller, `/api/seller/orders/${lateOrder}/status`, { status: "delivered" }))
          .status,
      ).toBe(200);
      expect(
        (await post(buyer, `/api/orders/${lateOrder}/same-day`, { action: "request" })).status,
      ).toBe(409);
    });

    it("a running delay notice replaces the guarantee and stops same-day delivery", async () => {
      const r1 = await patch(seller, "/api/seller/store", {
        delivery_time: {
          delay: { message: "Closed for the Eid holidays", until: addDays(today, 5) },
          same_day: { enabled: true, cutoff: "23:59", zones: [], products: "all" },
        },
      });
      expect(r1.status, JSON.stringify(r1.body)).toBe(200);
      const o = await orderOf(await place());
      expect(o.delivery_promise).toMatchObject({
        max_days: 3,
        deliver_by: null,
        same_day: false,
        delay: { message: "Closed for the Eid holidays" },
      });
      // the delay is lifted again
      await patch(seller, "/api/seller/store", { delivery_time: { delay: null } });
      expect((await orderOf(await place())).delivery_promise?.same_day).toBe(true);
    });

    it("same-day for selected products only covers those products", async () => {
      await patch(seller, "/api/seller/store", {
        delivery_time: {
          same_day: { enabled: true, cutoff: "23:59", zones: [], products: [mattress] },
        },
      });
      expect((await orderOf(await place())).delivery_promise?.same_day).toBe(false);
    });
  });

  // ---- Pre-Owned fixed / negotiable ------------------------------------------------

  describe("Pre-Owned price type", () => {
    let fixed: string, negotiable: string;
    const make = async (price_type?: string) => {
      const uid = await userIdOf(buyer);
      const r = await post(buyer, "/api/preowned", {
        university_slug: "diu",
        title: "Rice cooker 1.8L",
        description: "Works perfectly, moving out of the hall.",
        price: 1200,
        condition: "good",
        images: [`${CLOUD}/campuscart/preowned/${uid}/b.jpg`],
        location: "Hall 1",
        category: "Electronics",
        ...(price_type ? { price_type } : {}),
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.id as string;
    };

    it("defaults to fixed, shows the type and filters by it", async () => {
      fixed = await make();
      negotiable = await make("negotiable");
      expect((await request(app).get(`/api/preowned/${fixed}`)).body.price_type).toBe("fixed");
      expect((await request(app).get(`/api/preowned/${negotiable}`)).body.price_type).toBe(
        "negotiable",
      );
      const ids = async (t: string) =>
        (
          (await request(app).get(`/api/preowned?university=diu&price_type=${t}`)).body as Array<{
            id: string;
          }>
        ).map((l) => l.id);
      expect(await ids("negotiable")).toEqual(expect.arrayContaining([negotiable]));
      expect(await ids("negotiable")).not.toContain(fixed);
      expect(await ids("fixed")).toContain(fixed);
      expect(await ids("fixed")).not.toContain(negotiable);
    });

    it("a fixed price sells at the listed price only", async () => {
      expect(
        (await patch(buyer, `/api/preowned/${fixed}/status`, { status: "sold", sold_price: 900 }))
          .status,
      ).toBe(400);
      expect((await patch(buyer, `/api/preowned/${fixed}/status`, { status: "sold" })).status).toBe(
        200,
      );
      expect((await db.col.preowned().findOne({ _id: fixed }))!.sold_price).toBe(1200);
    });

    it("a negotiable item records the agreed price and keeps the listed one", async () => {
      expect(
        (
          await patch(buyer, `/api/preowned/${negotiable}/status`, {
            status: "sold",
            sold_price: 1500,
          })
        ).status,
      ).toBe(400);
      expect(
        (
          await patch(buyer, `/api/preowned/${negotiable}/status`, {
            status: "sold",
            sold_price: 950,
          })
        ).status,
      ).toBe(200);
      const doc = (await db.col.preowned().findOne({ _id: negotiable }))!;
      expect(doc).toMatchObject({ price: 1200, sold_price: 950, status: "sold" });
      // only the owner sees the agreed price
      expect((await request(app).get(`/api/preowned/${negotiable}`)).body.sold_price).toBeNull();
      expect((await buyer.get(`/api/preowned/${negotiable}`)).body.sold_price).toBe(950);
      // listing it again clears the agreed price
      expect(
        (await patch(buyer, `/api/preowned/${negotiable}/status`, { status: "available" })).status,
      ).toBe(200);
      expect((await db.col.preowned().findOne({ _id: negotiable }))!.sold_price).toBeNull();
    });
  });

  // ---- Account switching ------------------------------------------------------------

  describe("switch account", () => {
    it("lists only the account types an account has", async () => {
      expect((await buyer.get("/api/account/roles")).body).toMatchObject({
        roles: ["buyer"],
        active: "buyer",
        staff: null,
      });
      expect((await seller.get("/api/account/roles")).body).toMatchObject({
        roles: ["buyer", "seller"],
        active: "buyer",
      });
      expect((await request(app).get("/api/account/roles")).status).toBe(401);
    });

    it("switches without signing in again, and refuses a type the account doesn't have", async () => {
      let r = await post(seller, "/api/account/switch", { role: "seller" });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.active).toBe("seller");
      expect((await seller.get("/api/account/roles")).body.active).toBe("seller");
      // still signed in to the same account
      expect(await userIdOf(seller)).toBe(sellerId);

      r = await post(seller, "/api/account/switch", { role: "admin" });
      expect(r.status).toBe(403);
      expect(r.body.code).toBe("ROLE_NOT_ASSIGNED");
      r = await post(buyer, "/api/account/switch", { role: "seller" });
      expect(r.body.code).toBe("ROLE_NOT_ASSIGNED");
      expect((await post(buyer, "/api/account/switch", { role: "owner" })).status).toBe(400);
      // switching to Admin doesn't give a non-admin any admin API
      expect((await seller.get("/api/admin/users")).status).toBe(403);
    });
  });

  // ---- Administrative roles --------------------------------------------------------

  describe("administrative roles", () => {
    let mod: Agent, admin2: Agent;
    let modId: string, admin2Id: string;
    const profile = {
      full_name: "Mod Person",
      phone: "01812345678",
      university_slug: "diu",
      department: "CSE",
      affiliation: "student",
      id_number: "221-15-9999",
      confirm: true,
    };

    it("only Admins open the roles page; the legacy admin needs no profile", async () => {
      expect((await admin.get("/api/admin/access")).body).toEqual({
        isAdmin: true,
        role: "admin",
        profile_required: false,
      });
      expect((await admin.get("/api/admin/roles")).status).toBe(200);
      expect((await buyer.get("/api/admin/roles")).status).toBe(403);
      expect((await request(app).get("/api/admin/roles")).status).toBe(401);
    });

    it("adds staff only by the e-mail of an existing, confirmed Buyer account", async () => {
      let r = await post(admin, "/api/admin/roles", {
        email: "nobody@gmail.com",
        role: "moderator",
      });
      expect(r.status).toBe(404);
      expect(r.body.code).toBe("NO_BUYER_ACCOUNT");
      // no account was created
      expect(await users().countDocuments({ email: "nobody@gmail.com" })).toBe(0);

      mod = await signUp("mod@gmail.com", "Mod Person");
      modId = await userIdOf(mod);
      // No e-mail confirmation needed: eligibility is decided inside CampusCart.
      expect(
        (await post(admin, "/api/admin/roles", { email: "not-an-email", role: "moderator" }))
          .status,
      ).toBe(400);
      expect(
        (await post(admin, "/api/admin/roles", { email: "mod@gmail.com", role: "owner" })).status,
      ).toBe(400);
      r = await post(admin, "/api/admin/roles", { email: " MOD@gmail.com ", role: "moderator" });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body.user_id).toBe(modId);
      r = await post(admin, "/api/admin/roles", { email: "mod@gmail.com", role: "moderator" });
      expect(r.status).toBe(409);
      // a Moderator can't add anyone
      expect(
        (await post(mod, "/api/admin/roles", { email: "buyer@diu.edu.bd", role: "moderator" }))
          .status,
      ).toBe(403);
    });

    it("keeps one active assignment per account (unique index)", async () => {
      const active = await db.col.staffRoles().find({ active_key: modId }).toArray();
      expect(active).toHaveLength(1);
      await expect(
        db.col.staffRoles().insertOne({
          ...active[0]!,
          _id: new ObjectId().toHexString(),
        }),
      ).rejects.toMatchObject({ code: 11000 });
    });

    it("a new Moderator completes the administrative profile before anything else", async () => {
      expect((await mod.get("/api/admin/access")).body).toEqual({
        isAdmin: true,
        role: "moderator",
        profile_required: true,
      });
      let r = await mod.get("/api/admin/products");
      expect(r.status).toBe(403);
      expect(r.body.code).toBe("STAFF_PROFILE_REQUIRED");
      // prefilled from the Buyer profile
      r = await mod.get("/api/account/staff/profile");
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({
        role: "moderator",
        completed: false,
        profile: { full_name: "Mod Person", phone: "01700000000", university_slug: "diu" },
      });
      for (const bad of [
        { ...profile, confirm: false },
        { ...profile, full_name: "M" },
        { ...profile, phone: "12345" },
        { ...profile, university_slug: "nowhere" },
        { ...profile, affiliation: "alien" },
        { ...profile, id_number: "<script>" },
        { ...profile, department: "" },
      ])
        expect((await put(mod, "/api/account/staff/profile", bad)).status).toBe(400);
      // a Buyer has no administrative profile
      expect((await put(buyer, "/api/account/staff/profile", profile)).status).toBe(403);
      r = await put(mod, "/api/account/staff/profile", profile);
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.completed).toBe(true);
      expect((await mod.get("/api/admin/access")).body.profile_required).toBe(false);
      expect((await mod.get("/api/admin/products")).status).toBe(200);
    });

    it("a Moderator moderates but never reaches Admin-only areas", async () => {
      for (const url of ["/api/admin/products", "/api/admin/complaints", "/api/admin/applications"])
        expect((await mod.get(url)).status, url).toBe(200);
      for (const url of [
        // Users is Admin-only (spec 3 §17).
        "/api/admin/users",
        `/api/admin/users/${modId}`,
        "/api/admin/popular-searches",
        "/api/admin/roles/candidates?q=mod",
        "/api/admin/roles",
        "/api/admin/roles/sellers",
        "/api/admin/payments/summary",
        "/api/admin/audit",
        "/api/admin/health",
        `/api/admin/applications/${store}/student-id-photo`,
      ]) {
        const r = await mod.get(url);
        expect(r.status, url).toBe(403);
      }
      const r = await mod.get("/api/admin/roles");
      expect(r.body.code).toBe("ADMIN_ONLY");
      // Student IDs stay with Admins
      const apps = (await mod.get("/api/admin/applications")).body as Array<{
        studentId: string | null;
      }>;
      expect(apps.length).toBeGreaterThan(0);
      expect(apps.every((a) => a.studentId === null)).toBe(true);
      expect(JSON.stringify(apps)).not.toContain("221-15-0001");
      const adminApps = (await admin.get("/api/admin/applications")).body as Array<{
        studentId: string | null;
      }>;
      expect(adminApps.some((a) => a.studentId === "221-15-0001")).toBe(true);
      // can't ban staff, can't change roles
      expect((await post(mod, `/api/admin/users/${modId}/role`, { role: "user" })).status).toBe(
        403,
      );
      // the Moderator can switch to their Moderator account type
      expect((await mod.get("/api/account/roles")).body.roles).toEqual(["buyer", "moderator"]);
      expect((await post(mod, "/api/account/switch", { role: "moderator" })).status).toBe(200);
    });

    it("lists Admins, Moderators, Sellers and the history on the roles page", async () => {
      const r = await admin.get("/api/admin/roles");
      expect(r.status).toBe(200);
      expect(r.body.admins.some((a: { email: string }) => a.email === "admin@diu.edu.bd")).toBe(
        true,
      );
      expect(r.body.moderators).toEqual([
        expect.objectContaining({ user_id: modId, email: "mod@gmail.com", role: "moderator" }),
      ]);
      // history lists ended assignments only; nothing has ended yet
      expect(r.body.history).toEqual([]);
      expect(r.body.moderators[0].assigned_at).toBeTruthy();
      const sellers = (await admin.get("/api/admin/roles/sellers")).body;
      expect(sellers.total).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(sellers)).not.toContain("221-15-0001");
      const search = (await admin.get("/api/admin/roles/sellers?q=Cozy")).body;
      expect(search.sellers.map((s: { store_id: string }) => s.store_id)).toEqual([store]);
    });

    it("Admins remove Moderators, never other Admins or themselves", async () => {
      admin2 = await signUp("admin2@gmail.com", "Second Admin");
      admin2Id = await userIdOf(admin2);
      await verify("admin2@gmail.com");
      expect(
        (await post(admin, "/api/admin/roles", { email: "admin2@gmail.com", role: "admin" }))
          .status,
      ).toBe(201);
      await put(admin2, "/api/account/staff/profile", { ...profile, full_name: "Second Admin" });
      let r = await post(admin2, `/api/admin/roles/${await userIdOf(admin)}/remove`, {
        confirm: true,
      });
      expect(r.status).toBe(403);
      expect(r.body.code).toBe("ADMIN_NOT_REMOVABLE");
      expect(
        (await post(admin2, `/api/admin/roles/${admin2Id}/remove`, { confirm: true })).status,
      ).toBe(400);
      expect((await post(admin2, `/api/admin/roles/${modId}/remove`, {})).status).toBe(400);
      r = await post(admin2, `/api/admin/roles/${modId}/remove`, {
        confirm: true,
        note: "Term ended",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect((await mod.get("/api/admin/users")).status).toBe(403);
      // the removed Moderator's session falls back to Buyer
      expect((await mod.get("/api/account/roles")).body).toMatchObject({
        roles: ["buyer"],
        active: "buyer",
      });
      const rec = await db.col.staffRoles().findOne({ user_id: modId, status: "removed" });
      expect(rec).toMatchObject({ ended_by: admin2Id, end_note: "Term ended" });
      expect(rec?.ended_at).toBeInstanceOf(Date);
      // the account itself is untouched
      expect(await users().countDocuments({ email: "mod@gmail.com" })).toBe(1);
    });

    it("Moderators and Admins resign; the only Admin can't", async () => {
      // re-add the Moderator, who resigns
      expect(
        (await post(admin, "/api/admin/roles", { email: "mod@gmail.com", role: "moderator" }))
          .status,
      ).toBe(201);
      expect((await post(mod, "/api/account/staff/resign", { confirm: "yes" })).status).toBe(400);
      let r = await post(mod, "/api/account/staff/resign", { confirm: "RESIGN" });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect(r.body.resigned).toBe("moderator");
      expect((await mod.get("/api/admin/access")).status).toBe(403);
      // an address in ADMIN_EMAILS can't resign (it would come straight back)
      expect((await post(admin, "/api/account/staff/resign", { confirm: "RESIGN" })).status).toBe(
        409,
      );
      // make admin2 the only Admin: then it can't resign
      await users().updateOne({ email: "admin@diu.edu.bd" }, { $set: { role: "user" } });
      process.env["ADMIN_EMAILS"] = "";
      try {
        r = await post(admin2, "/api/account/staff/resign", { confirm: "RESIGN" });
        expect(r.status).toBe(409);
        expect(r.body.code).toBe("LAST_ADMIN");
        await users().updateOne({ email: "admin@diu.edu.bd" }, { $set: { role: "admin" } });
        r = await post(admin2, "/api/account/staff/resign", { confirm: "RESIGN" });
        expect(r.status, JSON.stringify(r.body)).toBe(200);
        expect(r.body.resigned).toBe("admin");
      } finally {
        process.env["ADMIN_EMAILS"] = "admin@diu.edu.bd";
      }
      const history = (await admin.get("/api/admin/roles")).body.history as Array<{
        user_id: string;
        status: string;
      }>;
      const statuses = history.map(
        (h) =>
          `${h.user_id === modId ? "mod" : h.user_id === admin2Id ? "admin2" : "?"}:${h.status}`,
      );
      expect(statuses).toEqual(
        expect.arrayContaining(["mod:removed", "mod:resigned", "admin2:resigned"]),
      );
      const actions = (await db.col.adminAudit().find({}).toArray()).map((a) => a.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          "staff_add_moderator",
          "staff_add_admin",
          "staff_remove_moderator",
          "staff_resign_moderator",
          "staff_resign_admin",
        ]),
      );
      expect(buyerId).toBeTruthy();
    });
  });
});
