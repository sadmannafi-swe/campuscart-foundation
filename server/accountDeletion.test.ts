/**
 * Self-service account deletion: what is deleted, anonymised and kept, and when it
 * is refused. Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 —
 * skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient, ObjectId } from "mongodb";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

describe.skipIf(!MONGO)("account deletion", () => {
  let client: MongoClient;
  let app: import("express").Express;
  const dbName = `cc_test_delete_${Date.now()}`;
  const c = (name: string) => client.db(dbName).collection(name);
  // Minimal fixtures: skip the module schema validators.
  const put = (name: string, doc: Record<string, unknown>) =>
    c(name).insertOne(doc as never, { bypassDocumentValidation: true });

  beforeAll(async () => {
    delete process.env["GMAIL_CLIENT_ID"];
    process.env["MONGODB_URI"] ??= MONGO;
    client = new MongoClient(MONGO!);
    await client.connect();
    const db = await import("./lib/db");
    db.setDbForTests(client, dbName);
    const { createApp } = await import("./app");
    app = createApp();
  });

  afterAll(async () => {
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  async function signUp(email: string, name = "Student") {
    const a = request.agent(app);
    const r = await a
      .post("/api/auth/sign-up/email")
      .set("origin", ORIGIN)
      .send({ email, password: "password123", confirmPassword: "password123", name });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return { agent: a, id: String(r.body.user.id) };
  }
  const del = (a: request.Agent, body: object) =>
    a.post("/api/me/delete").set("origin", ORIGIN).send(body);

  it("deletes the account, its posts and follows; anonymises reviews, chats and reports", async () => {
    const { agent, id } = await signUp("leaver@diu.edu.bd", "Leaving Student");
    const now = new Date();
    await put("notifications", { _id: "n1", user_id: id, title: "x", created_at: now });
    await put("store_follows", { _id: "f1", user_id: id, store_id: "s1", created_at: now });
    await put("preowned_listings", { _id: "p1", owner_id: id, title: "Old book" });
    await put("donor_profiles", { _id: "d1", owner_id: id, blood_group: "O+" });
    await put("blood_requests", { _id: "b1", owner_id: id });
    await put("bashalagbe_listings", { _id: "h1", owner_id: id });
    await put("orders", {
      _id: "o1",
      buyer_id: id,
      seller_user_id: "seller-1",
      store_id: "s1",
      status: "delivered",
      subtotal: 500,
      customer_name: "Leaving Student",
    });
    await put("reviews", {
      _id: "r1",
      order_id: "o1",
      product_id: "prod-1",
      buyer_id: id,
      author_name: "Leaving Student",
      rating: 5,
      comment: "Great",
      created_at: now,
    });
    await put("conversations", { _id: "c1", buyer_id: id, buyer_name: "Leaving Student" });
    await put("reports", {
      _id: "rep1",
      reporter_id: id,
      target_type: "preowned",
      target_id: "other",
    });
    // Someone else's data must not be touched.
    await put("notifications", { _id: "n2", user_id: "someone-else", title: "y" });

    // Confirmation word and password are required; a wrong password changes nothing.
    expect((await del(agent, { password: "password123" })).status).toBe(400);
    const noPw = await del(agent, { confirm: "DELETE" });
    expect(noPw.status).toBe(400);
    expect(noPw.body.code).toBe("PASSWORD_REQUIRED");
    const wrong = await del(agent, { confirm: "DELETE", password: "wrong-password" });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe("Incorrect password.");
    expect(await c("user").countDocuments({ email: "leaver@diu.edu.bd" })).toBe(1);
    expect(await c("preowned_listings").countDocuments({ owner_id: id })).toBe(1);

    const ok = await del(agent, { confirm: "DELETE", password: "password123" });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(String(ok.headers["set-cookie"] ?? "")).toMatch(/session_token=;|Max-Age=0/i);
    expect((await agent.get("/api/me")).status).toBe(401);

    const uid = new ObjectId(id);
    expect(await c("user").countDocuments({ _id: uid })).toBe(0);
    expect(await c("session").countDocuments({ userId: uid })).toBe(0);
    expect(await c("account").countDocuments({ userId: uid })).toBe(0);
    for (const name of [
      "notifications",
      "store_follows",
      "preowned_listings",
      "donor_profiles",
      "blood_requests",
      "bashalagbe_listings",
    ])
      expect(await c(name).countDocuments({ $or: [{ user_id: id }, { owner_id: id }] }), name).toBe(
        0,
      );
    expect((await c("reviews").findOne({ _id: "r1" as never }))?.["author_name"]).toBe("");
    const pub = await request(app).get("/api/products/prod-1/reviews?university=diu");
    if (pub.status === 200) expect(JSON.stringify(pub.body)).not.toContain("Leaving Student");
    expect((await c("conversations").findOne({ _id: "c1" as never }))?.["buyer_name"]).toBe(
      "Deleted user",
    );
    expect(String((await c("reports").findOne({ _id: "rep1" as never }))?.["reporter_id"])).toMatch(
      /^deleted-/,
    );
    // Completed orders stay (the seller's sales and fee records).
    expect(await c("orders").countDocuments({ _id: "o1" as never })).toBe(1);
    expect(await c("notifications").countDocuments({ _id: "n2" as never })).toBe(1);

    // The address can be used again for a brand-new account.
    await signUp("leaver@diu.edu.bd");
  });

  it("refuses while an order is in progress, for sellers and for admins", async () => {
    const buyer = await signUp("busy@diu.edu.bd");
    await put("orders", { _id: "o2", buyer_id: buyer.id, status: "confirmed" });
    const r1 = await del(buyer.agent, { confirm: "DELETE", password: "password123" });
    expect(r1.status).toBe(409);
    expect(r1.body.code).toBe("ACCOUNT_DELETION_BLOCKED");
    expect(r1.body.error).toMatch(/orders in progress/);

    const seller = await signUp("shop@diu.edu.bd");
    await put("sellers", { _id: "sel1", user_id: seller.id });
    const r2 = await del(seller.agent, { confirm: "DELETE", password: "password123" });
    expect(r2.status).toBe(409);
    expect(r2.body.error).toMatch(/seller store/);

    const admin = await signUp("chief@diu.edu.bd");
    await c("user").updateOne({ email: "chief@diu.edu.bd" }, { $set: { role: "admin" } });
    const r3 = await del(admin.agent, { confirm: "DELETE", password: "password123" });
    expect(r3.status).toBe(409);
    expect(r3.body.error).toMatch(/Admin accounts/);

    for (const email of ["busy@diu.edu.bd", "shop@diu.edu.bd", "chief@diu.edu.bd"])
      expect(await c("user").countDocuments({ email }), email).toBe(1);
  });

  it("accounts without a password need a sign-in from the last 15 minutes", async () => {
    const g = await signUp("googleonly@diu.edu.bd");
    const uid = new ObjectId(g.id);
    // Make it a Google-only account: no password sign-in method.
    await c("account").deleteMany({ userId: uid, providerId: "credential" });

    await c("session").updateMany(
      { userId: uid },
      { $set: { createdAt: new Date(Date.now() - 20 * 60_000) } },
    );
    const stale = await del(g.agent, { confirm: "DELETE" });
    expect(stale.status).toBe(401);
    expect(stale.body.code).toBe("REAUTH_REQUIRED");
    expect(await c("user").countDocuments({ _id: uid })).toBe(1);

    await c("session").updateMany({ userId: uid }, { $set: { createdAt: new Date() } });
    const ok = await del(g.agent, { confirm: "DELETE" });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(await c("user").countDocuments({ _id: uid })).toBe(0);
  });

  it("keeps Better Auth's own delete endpoint closed over HTTP", async () => {
    const { agent } = await signUp("direct@diu.edu.bd");
    for (const path of ["/api/auth/delete-user", "/api/auth/delete-user/callback"]) {
      const r = await agent.post(path).set("origin", ORIGIN).send({ password: "password123" });
      expect(r.status, path).toBe(404);
    }
    expect(await c("user").countDocuments({ email: "direct@diu.edu.bd" })).toBe(1);
  });
});
