/**
 * Account switching keeps one source of truth: the server's per-session choice
 * (session_roles). It survives across requests (refresh, closing and reopening the
 * browser), is separate for each sign-in, is refused for types the account doesn't
 * have, and lives exactly as long as the session it belongs to.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";
const PASSWORD = "password123";

describe.skipIf(!MONGO)("account switching", () => {
  let client: MongoClient;
  let app: import("express").Express;
  const dbName = `cc_test_switch_${Date.now()}`;
  const db = () => client.db(dbName);

  beforeAll(async () => {
    delete process.env["GMAIL_CLIENT_ID"];
    process.env["MONGODB_URI"] ??= MONGO;
    client = new MongoClient(MONGO!);
    await client.connect();
    const lib = await import("./lib/db");
    lib.setDbForTests(client, dbName);
    const { createApp } = await import("./app");
    app = createApp();
  });

  afterAll(async () => {
    await db().dropDatabase();
    await client.close();
  });

  async function signUp(email: string) {
    const agent = request.agent(app);
    const r = await agent
      .post("/api/auth/sign-up/email")
      .set("origin", ORIGIN)
      .send({ email, password: PASSWORD, confirmPassword: PASSWORD, name: "Test" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return { agent, id: String(r.body.user.id) };
  }
  async function signIn(email: string) {
    const agent = request.agent(app);
    const r = await agent
      .post("/api/auth/sign-in/email")
      .set("origin", ORIGIN)
      .send({ email, password: PASSWORD });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return agent;
  }
  const roles = async (agent: ReturnType<typeof request.agent>) => {
    const r = await agent.get("/api/account/roles");
    expect(r.status).toBe(200);
    expect(r.headers["cache-control"]).toBe("no-store");
    return r.body as { roles: string[]; active: string };
  };
  const switchTo = (agent: ReturnType<typeof request.agent>, role: string) =>
    agent.post("/api/account/switch").set("origin", ORIGIN).send({ role });

  async function makeSeller(email: string) {
    const u = await signUp(email);
    await db()
      .collection("stores")
      .insertOne({
        _id: randomUUID(),
        user_id: u.id,
        seller_id: randomUUID(),
        name: "Switch Test Store",
        status: "approved",
        university_slug: "diu",
        created_at: new Date(),
      } as never);
    return u;
  }

  it("keeps the chosen type for the session across requests", async () => {
    const { agent } = await makeSeller("seller.switch@diu.edu.bd");
    expect(await roles(agent)).toMatchObject({ roles: ["buyer", "seller"], active: "buyer" });
    const r = await switchTo(agent, "seller");
    expect(r.status).toBe(200);
    expect(r.body.active).toBe("seller");
    // A refresh, another page, the browser reopened with the same session cookie.
    for (let i = 0; i < 3; i++) expect((await roles(agent)).active).toBe("seller");
  });

  it("gives every sign-in its own choice, and never leaks it to another session", async () => {
    const other = await signIn("seller.switch@diu.edu.bd");
    // A new sign-in starts as Buyer; the first session is still Seller.
    expect((await roles(other)).active).toBe("buyer");
    expect((await switchTo(other, "buyer")).status).toBe(200);
  });

  it("refuses account types the account doesn't have, and anonymous callers", async () => {
    const { agent } = await signUp("buyer.switch@diu.edu.bd");
    for (const role of ["seller", "admin", "moderator"]) {
      const r = await switchTo(agent, role);
      expect(r.status, role).toBe(403);
    }
    expect((await switchTo(agent, "superuser")).status).toBe(400);
    expect((await roles(agent)).active).toBe("buyer");
    expect((await request(app).get("/api/account/roles")).status).toBe(401);
    expect((await switchTo(request.agent(app), "buyer")).status).toBe(401);
  });

  it("extends the saved choice with the session, so it is never deleted early", async () => {
    const { agent, id } = await makeSeller("long.session@diu.edu.bd");
    expect((await switchTo(agent, "seller")).status).toBe(200);
    // Better Auth has since extended the session (it does so while it is used).
    const later = new Date(Date.now() + 40 * 86_400_000);
    const { ObjectId } = await import("mongodb");
    const userKey = ObjectId.isValid(id) ? new ObjectId(id) : id;
    await db()
      .collection("session")
      .updateMany({ userId: userKey }, { $set: { expiresAt: later } });
    expect((await roles(agent)).active).toBe("seller");
    const saved = await db().collection("session_roles").findOne({ user_id: id });
    expect(saved?.["expires_at"].getTime()).toBe(later.getTime());
  });

  it("drops back to an allowed type when the account loses the one in use", async () => {
    const { agent, id } = await makeSeller("lost.store@diu.edu.bd");
    expect((await switchTo(agent, "seller")).status).toBe(200);
    await db().collection("stores").deleteMany({ user_id: id });
    expect(await roles(agent)).toMatchObject({ roles: ["buyer"], active: "buyer" });
  });
});
