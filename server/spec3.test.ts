/**
 * Spec 3 (feature updates & fixes) end to end against a real MongoDB replica set:
 * Confirm Password on sign-up, 500-word store descriptions, explicit delivery charges
 * with a shared hall charge, Bangla/Banglish search, internal Admin/Moderator
 * eligibility, the account search, the role notice, seller-only accounts, Department
 * "Other", and Moderators locked out of Users and Popular Searches.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";
import { rankTexts } from "../shared/search";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

describe.skipIf(!MONGO)("Spec 3: feature updates", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  const dbName = `cc_spec3_${Date.now()}`;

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

  const sellerAccount = (uid: string, department = "CSE") => ({
    university_slug: "diu",
    full_name: "Store Owner",
    phone: "01711111111",
    department,
    batch: "60",
    student_id: "221-15-0009",
    student_id_image: `campuscart/student-id/${uid}/card`,
  });

  let admin: Agent, buyer: Agent, seller: Agent;
  let store: string;

  it("sets up an admin, a buyer and an approved store", async () => {
    admin = await signUp("admin@diu.edu.bd", "Admin");
    await users().updateOne({ email: "admin@diu.edu.bd" }, { $set: { emailVerified: true } });
    buyer = await signUp("buyer@diu.edu.bd", "Buyer One");
    seller = await signUp("seller@diu.edu.bd", "Seller", { signupAs: "seller" });
    const uid = await userIdOf(seller);
    expect((await post(seller, "/api/seller/account", sellerAccount(uid))).status).toBe(201);
    const r = await post(seller, "/api/seller/store", {
      name: "কোলবালিশ ঘর",
      description: "Pillows and bolsters for hall rooms",
      category: "Home & Living",
      contact_number: "01711111111",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    store = r.body.id;
    expect(
      (await post(admin, `/api/admin/stores/${store}/status`, { status: "approved" })).status,
    ).toBe(200);
  });

  // ---- §2 Confirm Password ----------------------------------------------------------

  describe("Confirm Password", () => {
    const base = { password: "password123", name: "New Person", phone: "01700000000" };
    it("is required and must match; it is never stored", async () => {
      let r = await post(agent(), "/api/auth/sign-up/email", { ...base, email: "c1@diu.edu.bd" });
      expect(r.status).toBe(400);
      expect(r.body.message).toMatch(/confirm your password/i);
      r = await post(agent(), "/api/auth/sign-up/email", {
        ...base,
        email: "c2@diu.edu.bd",
        confirmPassword: "password124",
      });
      expect(r.status).toBe(400);
      expect(r.body.message).toMatch(/do not match/i);
      expect(
        await users().countDocuments({ email: { $in: ["c1@diu.edu.bd", "c2@diu.edu.bd"] } }),
      ).toBe(0);
      r = await post(agent(), "/api/auth/sign-up/email", {
        ...base,
        email: "c3@diu.edu.bd",
        confirmPassword: "password123",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const doc = (await users().findOne({ email: "c3@diu.edu.bd" }))!;
      expect(doc).not.toHaveProperty("confirmPassword");
      expect(doc).not.toHaveProperty("signupAs");
      expect(JSON.stringify(doc)).not.toContain("password123");
    });

    it("sign-in has no confirm field", async () => {
      const r = await post(agent(), "/api/auth/sign-in/email", {
        email: "c3@diu.edu.bd",
        password: "password123",
      });
      expect(r.status).toBe(200);
    });
  });

  // ---- §11 Seller registration creates no Buyer profile -----------------------------

  describe("seller-only accounts", () => {
    it("Seller registration creates no Buyer profile; Buyer registration does", async () => {
      expect((await users().findOne({ email: "seller@diu.edu.bd" }))!["buyerProfile"]).toBe(false);
      expect((await users().findOne({ email: "buyer@diu.edu.bd" }))!["buyerProfile"]).toBe(true);
      const roles = (await seller.get("/api/account/roles")).body;
      expect(roles.roles).toEqual(["seller"]);
      expect(roles.active).toBe("seller");
      expect((await seller.get("/api/me")).body.buyer_profile).toBe(false);
      // only one account type: no switching to Buyer
      expect((await post(seller, "/api/account/switch", { role: "buyer" })).status).toBe(403);
      // signupAs can't be changed later or set to something else
      expect((await post(seller, "/api/auth/update-user", { signupAs: "buyer" })).status).toBe(400);
      expect(
        (
          await post(agent(), "/api/auth/sign-up/email", {
            email: "x@diu.edu.bd",
            password: "password123",
            confirmPassword: "password123",
            name: "X",
            signupAs: "admin",
          })
        ).status,
      ).toBe(400);
    });

    it("older accounts (no field) keep their Buyer profile", async () => {
      await users().updateOne({ email: "c3@diu.edu.bd" }, { $unset: { buyerProfile: "" } });
      const a = agent();
      await post(a, "/api/auth/sign-in/email", { email: "c3@diu.edu.bd", password: "password123" });
      expect((await a.get("/api/account/roles")).body.roles).toEqual(["buyer"]);
    });

    it("a seller-only account can't order until it creates its Buyer profile", async () => {
      const p = await post(seller, "/api/seller/products", {
        name: "Soft Cotton Kolbalish",
        category: "others",
        category_other: "Pillows",
        price: 450,
        condition: "new",
      });
      expect(p.status, JSON.stringify(p.body)).toBe(201);
      // ordering from someone else's store needs a Buyer profile
      const other = await signUp("seller2@diu.edu.bd", "Seller Two", { signupAs: "seller" });
      const order = () =>
        post(other, "/api/orders", {
          university: "diu",
          items: [{ product_id: p.body.id, quantity: 1 }],
          name: "Seller Two",
          phone: "01700000000",
          fulfillment: "pickup",
        });
      let r = await order();
      expect(r.status).toBe(403);
      expect(r.body.code).toBe("BUYER_PROFILE_REQUIRED");
      r = await post(other, "/api/account/buyer-profile");
      expect(r.status).toBe(200);
      expect(r.body.roles).toEqual(["buyer"]);
      r = await order();
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      // idempotent, and no other record is touched
      expect((await post(other, "/api/account/buyer-profile")).status).toBe(200);
      expect(await users().countDocuments({ email: "seller2@diu.edu.bd" })).toBe(1);
    });
  });

  // ---- §16 Department "Other" ------------------------------------------------------

  it('Department "Other" needs the typed department, which is saved', async () => {
    const a = await signUp("dept@diu.edu.bd", "Dept Person", { signupAs: "seller" });
    const uid = await userIdOf(a);
    expect((await post(a, "/api/seller/account", sellerAccount(uid, "Other"))).status).toBe(400);
    expect((await post(a, "/api/seller/account", sellerAccount(uid, "  "))).status).toBe(400);
    const r = await post(a, "/api/seller/account", sellerAccount(uid, "Agricultural Science"));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect((await a.get("/api/seller/account")).body.seller.department).toBe(
      "Agricultural Science",
    );
    expect((await patch(a, "/api/seller/account", { department: "other" })).status).toBe(400);
  });

  // ---- §3 Store description: 500 words ---------------------------------------------

  describe("store description", () => {
    const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
    it("accepts up to 500 words (more than the old 200 characters)", async () => {
      const r = await patch(seller, "/api/seller/store", { description: words(500) });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const doc = (await db.col.stores().findOne({ _id: store }))!;
      expect(doc.description.split(" ")).toHaveLength(500);
    });
    it("refuses 501 words, on create and on edit", async () => {
      const r = await patch(seller, "/api/seller/store", { description: words(501) });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.body)).toMatch(/500 words/);
      // nothing was truncated or overwritten
      expect((await db.col.stores().findOne({ _id: store }))!.description.split(" ")).toHaveLength(
        500,
      );
    });
    it("leaves an existing long description untouched when other fields change", async () => {
      await db.col.stores().updateOne({ _id: store }, { $set: { description: words(600) } });
      expect((await patch(seller, "/api/seller/store", { name: "কোলবালিশ ঘর" })).status).toBe(200);
      expect((await db.col.stores().findOne({ _id: store }))!.description.split(" ")).toHaveLength(
        600,
      );
      await patch(seller, "/api/seller/store", { description: "Pillows and bolsters" });
    });
  });

  // ---- §4 Delivery charges ---------------------------------------------------------

  describe("delivery charges", () => {
    const save = (delivery: object) => patch(seller, "/api/seller/store", { delivery });
    it("never saves an offered zone as a silent 0", async () => {
      let r = await save({ zones: { dattapara: { charge: 0, free: false, active: true } } });
      expect(r.status).toBe(400);
      expect(JSON.stringify(r.body)).toMatch(/Dattapara/);
      r = await save({ halls: { yksg_1: { charge: 0, free: false, active: true } } });
      expect(r.status).toBe(400);
      // explicit Free is fine, and so is a zone that's off
      r = await save({
        zones: {
          dattapara: { charge: 0, free: true, active: true },
          khagan: { charge: 0, free: false, active: false },
        },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
    });

    it("one shared charge for all halls; switching back keeps per-hall charges", async () => {
      let r = await save({
        zones: { hall: { charge: 0, free: true, active: true } },
        halls: { yksg_1: { charge: 0, free: false, active: true } },
        hall_shared: { charge: 25, free: false },
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      const doc = (await db.col.stores().findOne({ _id: store }))!;
      expect(doc.delivery?.hall_shared).toEqual({ charge: 25, free: false });
      expect(doc.delivery?.halls?.["rasg_2"]).toMatchObject({ charge: 25, free: false });
      expect((await save({ hall_shared: { charge: 0, free: false } })).status).toBe(400);
      r = await save({
        zones: { hall: { charge: 0, free: true, active: true } },
        halls: {
          yksg_1: { charge: 0, free: true, active: true },
          yksg_2: { charge: 40, free: false, active: true },
          yksg_3: { charge: 30, free: false, active: true },
          rasg_1: { charge: 30, free: false, active: false },
          rasg_2: { charge: 30, free: false, active: true },
        },
        hall_shared: null,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect((await db.col.stores().findOne({ _id: store }))!.delivery?.hall_shared).toBeNull();
    });

    it("charges the selected hall's own charge and saves zone + charge on the order", async () => {
      const p = await post(seller, "/api/seller/products", {
        name: "Bolster Cover",
        category: "others",
        category_other: "Pillows",
        price: 200,
        condition: "new",
      });
      const order = (hall: string) =>
        post(buyer, "/api/orders", {
          university: "diu",
          items: [{ product_id: p.body.id, quantity: 1 }],
          name: "Buyer",
          phone: "01700000000",
          fulfillment: "delivery",
          zone: "hall",
          hall,
        });
      let r = await order("yksg_2");
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      let doc = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(doc.shipping_fee).toBe(40);
      expect(doc.fulfillment).toMatchObject({ zone_key: "hall", hall: "YKSG - 2" });
      r = await order("yksg_1");
      doc = (await db.col.orders().findOne({ _id: r.body.ids[0] }))!;
      expect(doc.shipping_fee).toBe(0);
      // an inactive hall can't be chosen
      expect((await order("rasg_1")).status).toBe(400);
      // pickup still works
      const pick = await post(buyer, "/api/orders", {
        university: "diu",
        items: [{ product_id: p.body.id, quantity: 1 }],
        name: "Buyer",
        phone: "01700000000",
        fulfillment: "pickup",
      });
      expect(pick.status, JSON.stringify(pick.body)).toBe(201);
    });
  });

  // ---- §5 Bangla / Banglish search ---------------------------------------------------

  describe("Bangla and Banglish search", () => {
    let kolbalish: string, pillow: string;
    it("lists a Bangla title and an unrelated product", async () => {
      let r = await post(seller, "/api/seller/products", {
        name: "কোলবালিশ",
        category: "others",
        category_other: "Pillows",
        price: 600,
        condition: "new",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      kolbalish = r.body.id;
      r = await post(seller, "/api/seller/products", {
        name: "Steel Table Lamp",
        category: "others",
        category_other: "Lamps",
        price: 900,
        condition: "new",
      });
      pillow = r.body.id;
    });

    const ids = async (q: string) => {
      const r = await request(app).get(
        `/api/search?university=diu&scope=marketplace&q=${encodeURIComponent(q)}`,
      );
      expect(r.status).toBe(200);
      return (r.body.marketplace as Array<{ id: string }>).map((p) => p.id);
    };

    for (const q of ["কোলবালিশ", "কোল বালিশ", "kolbalish", "kol balish", "kulbalish"])
      it(`finds কোলবালিশ by "${q}"`, async () => {
        const found = await ids(q);
        expect(found).toContain(kolbalish);
        // The lamp is in the store "কোলবালিশ ঘর", so a store-name match may list it —
        // always below the product whose own title matches.
        const lamp = found.indexOf(pillow);
        if (lamp >= 0) expect(found.indexOf(kolbalish)).toBeLessThan(lamp);
      });

    it("ranks the exact Bangla title above Latin spellings of it", async () => {
      const found = await ids("কোলবালিশ");
      expect(found[0]).toBe(kolbalish);
    });

    it("no false positives for unrelated words", async () => {
      for (const q of ["laptop", "kol", "জুতা"]) expect(await ids(q)).not.toContain(kolbalish);
    });

    it("finds stores by Banglish too (the Stores tab ranks names with rankTexts)", async () => {
      const names = (await request(app).get("/api/stores?university=diu")).body.map(
        (st: { name: string }) => st.name,
      ) as string[];
      expect(names).toContain("কোলবালিশ ঘর");
      for (const q of ["kolbalish", "কোল বালিশ", "kulbalish"])
        expect(
          rankTexts(q, names, (n) => n),
          q,
        ).toContain("কোলবালিশ ঘর");
      expect(rankTexts("laptop", names, (n) => n)).toEqual([]);
    });
  });

  // ---- §9/§10/§15/§17 Roles ----------------------------------------------------------

  describe("administrative roles", () => {
    let target: Agent, targetId: string;
    it("an Admin searches existing accounts by name or e-mail (Moderators/buyers can't)", async () => {
      target = await signUp("manual.user@diu.edu.bd", "Rahim Manual");
      targetId = await userIdOf(target);
      // a manually registered account: e-mail never confirmed
      expect((await users().findOne({ email: "manual.user@diu.edu.bd" }))!["emailVerified"]).toBe(
        false,
      );
      let r = await admin.get("/api/admin/roles/candidates?q=rahim");
      expect(r.status).toBe(200);
      expect(r.body).toHaveLength(1);
      expect(r.body[0]).toMatchObject({
        id: targetId,
        name: "Rahim Manual",
        email: "manual.user@diu.edu.bd",
        sign_in: ["password"],
        staff_role: null,
        eligible: true,
      });
      // never exposes private fields
      expect(JSON.stringify(r.body)).not.toMatch(/studentId|student_id|phone|01700000000/i);
      r = await admin.get("/api/admin/roles/candidates?q=MANUAL.USER@");
      expect(r.body.map((c: { id: string }) => c.id)).toEqual([targetId]);
      // regex characters are literal
      expect((await admin.get("/api/admin/roles/candidates?q=.*")).body).toEqual([]);
      expect((await buyer.get("/api/admin/roles/candidates?q=rahim")).status).toBe(403);
      expect((await request(app).get("/api/admin/roles/candidates?q=rahim")).status).toBe(401);
    });

    it("assigns a manually registered account by id; no account is created", async () => {
      const before = await users().countDocuments();
      expect(
        (
          await post(admin, "/api/admin/roles", {
            user_id: "000000000000000000000000",
            role: "moderator",
          })
        ).status,
      ).toBe(404);
      const r = await post(admin, "/api/admin/roles", { user_id: targetId, role: "moderator" });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(await users().countDocuments()).toBe(before);
      expect(
        (await post(admin, "/api/admin/roles", { user_id: targetId, role: "moderator" })).status,
      ).toBe(409);
    });

    it("no self-assignment and no assignment by non-Admins", async () => {
      const adminId = await userIdOf(admin);
      const r = await post(admin, "/api/admin/roles", { user_id: adminId, role: "moderator" });
      expect(r.status).toBe(403); // never your own role
      expect(r.body.code).toBe("SELF_ASSIGN");
      expect(
        (await post(buyer, "/api/admin/roles", { user_id: await userIdOf(buyer), role: "admin" }))
          .status,
      ).toBe(403);
      expect(
        (
          await post(target, "/api/admin/roles", {
            user_id: await userIdOf(buyer),
            role: "moderator",
          })
        ).status,
      ).toBe(403);
    });

    it("refuses banned accounts", async () => {
      const b = await signUp("banned@diu.edu.bd", "Banned Person");
      const id = await userIdOf(b);
      await users().updateOne({ email: "banned@diu.edu.bd" }, { $set: { banned: true } });
      expect(
        (await post(admin, "/api/admin/roles", { user_id: id, role: "moderator" })).status,
      ).toBe(400);
    });

    it("shows one persistent role notice with a switch action until read", async () => {
      let r = await target.get("/api/account/role-notices");
      expect(r.status).toBe(200);
      expect(r.body).toHaveLength(1);
      expect(r.body[0]).toMatchObject({ role: "moderator" });
      // refresh: still there, still one
      expect((await target.get("/api/account/role-notices")).body).toHaveLength(1);
      expect(
        await db.col
          .notifications()
          .countDocuments({ user_id: targetId, kind: "staff_role_assigned" }),
      ).toBe(1);
      // other people never see it
      expect((await buyer.get("/api/account/role-notices")).body).toEqual([]);
      expect((await post(buyer, `/api/account/role-notices/${r.body[0].id}/read`)).status).toBe(
        200,
      );
      expect((await target.get("/api/account/role-notices")).body).toHaveLength(1);
      // the role is on the person's own profile
      expect((await target.get("/api/me")).body.role).toBe("moderator");
      r = await post(target, `/api/account/role-notices/${r.body[0].id}/read`);
      expect(r.status).toBe(200);
      expect((await target.get("/api/account/role-notices")).body).toEqual([]);
      expect((await target.get("/api/account/roles")).body.roles).toEqual(["buyer", "moderator"]);
    });

    it("Moderators can't reach Users or Popular Searches; Admins can", async () => {
      await db.col
        .staffRoles()
        .updateOne({ active_key: targetId }, { $set: { profile_completed_at: new Date() } });
      for (const url of [
        "/api/admin/users",
        `/api/admin/users/${targetId}`,
        "/api/admin/popular-searches",
      ]) {
        const r = await target.get(url);
        expect(r.status, url).toBe(403);
      }
      expect(
        (await post(target, `/api/admin/users/${await userIdOf(buyer)}/ban`, { reason: "x" }))
          .status,
      ).toBe(403);
      expect((await target.get("/api/admin/products")).status).toBe(200);
      expect((await admin.get("/api/admin/users")).status).toBe(200);
      expect((await admin.get("/api/admin/popular-searches")).status).toBe(200);
    });
  });
});
