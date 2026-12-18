/**
 * Response shapes after the move from MongoDB: fields the MongoDB backend stored on every
 * new record (often as null) must still be in the JSON, as `null`, not left out; empty
 * lists stay `[]`; fields that were only ever set later stay absent until set; private
 * fields stay out of public responses. Run with TEST_DATABASE_URL (local PostgreSQL).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { openTestDatabase, TEST_DB, type TestDatabase } from "./testing/pgTestDb";
import { productSlug } from "../shared/catalog";

const ORIGIN = "http://localhost:5173";
const CLOUD = "https://res.cloudinary.com/testcloud/image/upload/v1";

/** Each key is present and exactly null. */
function expectNullKeys(obj: Record<string, unknown>, keys: readonly string[], what: string) {
  for (const k of keys) {
    expect(Object.prototype.hasOwnProperty.call(obj, k), `${what}.${k} is present`).toBe(true);
    expect(obj[k], `${what}.${k}`).toBeNull();
  }
}

describe.skipIf(!TEST_DB)("API response shapes (null vs missing vs empty)", () => {
  let t: TestDatabase;
  let app: import("express").Express;

  beforeAll(async () => {
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    process.env["ADMIN_EMAILS"] = "shapeadmin@diu.edu.bd";
    delete process.env["GMAIL_CLIENT_ID"];
    t = await openTestDatabase("responseShape");
    const { createApp } = await import("./app");
    app = createApp();
  });

  afterAll(async () => {
    await t.drop();
  });

  const agent = () => request.agent(app);
  type Agent = ReturnType<typeof agent>;
  const post = (a: Agent, url: string, body?: object) =>
    a
      .post(url)
      .set("origin", ORIGIN)
      .send(body ?? {});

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

  let seller: Agent, admin: Agent, buyer: Agent;
  let uid: string, storeId: string;

  it("a new store keeps its unset fields as null", async () => {
    admin = await signUp("shapeadmin@diu.edu.bd", "Admin");
    await t
      .collection("user")
      .updateOne({ email: "shapeadmin@diu.edu.bd" }, { $set: { emailVerified: true } });
    buyer = await signUp("shapebuyer@diu.edu.bd", "Buyer");
    seller = await signUp("shapeseller@diu.edu.bd", "Seller");
    uid = await userIdOf(seller);
    let r = await post(seller, "/api/seller/account", {
      university_slug: "diu",
      full_name: "Seller Owner",
      phone: "01711111111",
      department: "CSE",
      batch: "60",
      student_id: "221-15-0042",
      student_id_image: `campuscart/student-id/${uid}/card`,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    r = await post(seller, "/api/seller/store", {
      name: "Shape Shop",
      description: "Things students need on campus",
      category: "Electronics",
      contact_number: "01711111111",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    storeId = r.body.id as string;

    const { store } = (await seller.get("/api/seller/account")).body as {
      store: Record<string, unknown>;
    };
    expectNullKeys(
      store,
      [
        "category_other",
        "logo_path",
        "whatsapp",
        "contact_links",
        "delivery",
        "rejection_reason",
        "approved_at",
        "featured_university_slug",
        "platform_fee_acknowledged_at",
        // The seller dashboard shows the one-time setup prompt only when this is null.
        "setup_prompt_seen_at",
      ],
      "store",
    );
    expect(store["payment_methods"]).toEqual({});
    r = await post(admin, `/api/admin/stores/${storeId}/status`, { status: "approved" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
  });

  let plain: { id: string; slug: string }, tee: { id: string; slug: string };

  it("products: hierarchy and size chart null, variants an empty list", async () => {
    const r = await post(seller, "/api/seller/products", {
      name: "Desk Lamp",
      category: "Electronics",
      price: 650,
      condition: "new",
      images: [`${CLOUD}/campuscart/product/${uid}/lamp.jpg`],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    plain = { id: r.body.id, slug: productSlug("Desk Lamp", r.body.id) };
    for (const [what, p] of [
      ["created", r.body],
      [
        "seller list",
        ((await seller.get("/api/seller/products")).body as { id: string }[]).find(
          (x) => x.id === plain.id,
        ),
      ],
    ] as const) {
      const prod = p as Record<string, unknown>;
      expectNullKeys(prod, ["category_other", "subcategory", "item_type", "size_chart"], what);
      expect(prod["variants"], what).toEqual([]);
    }
    const pub = await request(app).get(`/api/products/by-slug/${plain.slug}?university=diu`);
    expect(pub.status).toBe(200);
    expect(pub.body.variants ?? []).toEqual([]);
  });

  it("variants always carry sku, volume and weight; the public view drops sku only", async () => {
    let r = await post(seller, "/api/seller/products", {
      name: "Campus Tee",
      category: "fashion",
      price: 450,
      condition: "new",
      product_type: "tshirt",
      variant_options: [{ name: "Size", kind: "size", values: ["M", "L"] }],
      variants: [
        { options: { Size: "M" }, price: null, stock: 3, sku: "TEE-M" },
        { options: { Size: "L" }, price: null, stock: 2 },
      ],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    tee = { id: r.body.id, slug: productSlug("Campus Tee", r.body.id) };
    const list = (await seller.get("/api/seller/products")).body as {
      id: string;
      variants: Record<string, unknown>[];
    }[];
    const mine = list.find((x) => x.id === tee.id)!;
    expect(mine.variants.map((v) => v["sku"])).toEqual(["TEE-M", null]);
    for (const v of mine.variants) {
      expectNullKeys(v, ["volume", "weight"], "variant");
      expect(typeof v["id"]).toBe("string");
    }
    r = await request(app).get(`/api/products/by-slug/${tee.slug}?university=diu`);
    expect(r.status).toBe(200);
    const pubVariants = r.body.variants as Record<string, unknown>[];
    expect(pubVariants).toHaveLength(2);
    for (const v of pubVariants) {
      expect(v).not.toHaveProperty("sku");
      expectNullKeys(v, ["volume", "weight"], "public variant");
    }
  });

  it("pre-owned listings keep category_other, subcategory and item_type as null", async () => {
    const r = await post(buyer, "/api/preowned", {
      university_slug: "diu",
      title: "Casio FX-991 calculator",
      description: "Used for two semesters, works perfectly.",
      category: "Electronics",
      price: 900,
      original_price: 1600,
      condition: "good",
      images: [`${CLOUD}/campuscart/preowned/${await userIdOf(buyer)}/a.jpg`],
      location: "Hall 2",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const id = r.body.id as string;
    for (const [what, p] of [
      ["created", r.body],
      ["public", (await request(app).get(`/api/preowned/${id}`)).body],
    ] as const) {
      expectNullKeys(
        p as Record<string, unknown>,
        ["category_other", "subcategory", "item_type"],
        what,
      );
      // Present for everyone, the amount only for the owner once sold.
      expectNullKeys(p as Record<string, unknown>, ["sold_price"], what);
    }
  });

  it("public store summaries never include private fields", async () => {
    const r = await request(app).get(`/api/stores/${storeId}?university=diu`);
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.body)).not.toMatch(/student_id|user_id|payment_methods/);
  });
});
