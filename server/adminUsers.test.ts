/**
 * Admin user management: search, ban / unban (sessions end, sign-in refused) and role
 * changes, each with its guard rails and an audit entry.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";
const PASSWORD = "password123";

describe.skipIf(!MONGO)("admin user management", () => {
  let client: MongoClient;
  let app: import("express").Express;
  const dbName = `cc_test_adminusers_${Date.now()}`;
  let admin: { agent: ReturnType<typeof request.agent>; id: string };

  beforeAll(async () => {
    delete process.env["GMAIL_CLIENT_ID"];
    delete process.env["ADMIN_EMAILS"];
    process.env["MONGODB_URI"] ??= MONGO;
    client = new MongoClient(MONGO!);
    await client.connect();
    const db = await import("./lib/db");
    db.setDbForTests(client, dbName);
    const { createApp } = await import("./app");
    app = createApp();
    admin = await signUp("boss@diu.edu.bd", "Boss Admin");
    await users().updateOne(
      { email: "boss@diu.edu.bd" },
      { $set: { role: "admin", emailVerified: true } },
    );
  });

  afterAll(async () => {
    delete process.env["ADMIN_EMAILS"];
    await client.db(dbName).dropDatabase();
    await client.close();
  });

  const users = () => client.db(dbName).collection("user");
  const audit = () => client.db(dbName).collection("admin_audit_log");

  async function signUp(email: string, name = email.split("@")[0]!) {
    const agent = request.agent(app);
    const r = await agent
      .post("/api/auth/sign-up/email")
      .set("origin", ORIGIN)
      .send({ email, password: PASSWORD, confirmPassword: PASSWORD, name });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return { agent, id: String(r.body.user.id) };
  }

  async function signIn(email: string) {
    const agent = request.agent(app);
    const r = await agent
      .post("/api/auth/sign-in/email")
      .set("origin", ORIGIN)
      .send({ email, password: PASSWORD });
    return { agent, res: r };
  }

  const post = (path: string, body: unknown) =>
    admin.agent
      .post(path)
      .set("origin", ORIGIN)
      .send(body as object);

  it("lists and searches accounts without private fields", async () => {
    const alice = await signUp("alice@diu.edu.bd", "Alice Rahman");
    await signUp("bob@diu.edu.bd", "Bob Karim");
    await users().updateOne({ email: "alice@diu.edu.bd" }, { $set: { studentId: "221-15-9999" } });

    const all = await admin.agent.get("/api/admin/users");
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(3);
    expect(all.body.page_size).toBe(25);
    expect(all.body.users.map((u: { email: string }) => u.email)).toEqual([
      "bob@diu.edu.bd",
      "alice@diu.edu.bd",
      "boss@diu.edu.bd",
    ]);
    const text = JSON.stringify(all.body);
    expect(text).not.toContain("221-15-9999");
    expect(text).not.toContain("studentId");
    expect(text).not.toContain("password");

    const byName = await admin.agent.get("/api/admin/users").query({ q: "RAHMAN" });
    expect(byName.body.users.map((u: { id: string }) => u.id)).toEqual([alice.id]);
    const byId = await admin.agent.get("/api/admin/users").query({ q: alice.id });
    expect(byId.body.total).toBe(1);
    // The search is literal text, not a pattern.
    expect((await admin.agent.get("/api/admin/users").query({ q: ".*" })).body.total).toBe(0);
    const admins = await admin.agent.get("/api/admin/users").query({ role: "admin" });
    expect(admins.body.users.map((u: { email: string }) => u.email)).toEqual(["boss@diu.edu.bd"]);
    expect((await admin.agent.get("/api/admin/users").query({ role: "owner" })).status).toBe(400);

    const detail = await admin.agent.get(`/api/admin/users/${alice.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({
      email: "alice@diu.edu.bd",
      role: "user",
      banned: false,
      store: null,
      orders: { confirmed: 0, delivered: 0, cancelled: 0 },
      active_sessions: 1,
    });
    expect(JSON.stringify(detail.body)).not.toContain("221-15-9999");
  });

  it("bans an account: its sessions end and it can't sign in until unbanned", async () => {
    const carol = await signUp("carol@diu.edu.bd", "Carol");
    expect((await carol.agent.get("/api/me")).status).toBe(200);

    const r = await post(`/api/admin/users/${carol.id}/ban`, {
      reason: "Selling counterfeit items",
      duration_days: 7,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.banned).toBe(true);
    expect(r.body.ban_reason).toBe("Selling counterfeit items");
    const until = new Date(r.body.ban_expires).getTime();
    expect(Math.abs(until - (Date.now() + 7 * 86400_000))).toBeLessThan(60_000);

    // The existing session is gone and a new sign-in is refused.
    expect((await carol.agent.get("/api/me")).status).toBe(401);
    const again = await signIn("carol@diu.edu.bd");
    expect(again.res.status).toBe(403);
    expect(again.res.body.message).toContain("suspended");

    const banned = await admin.agent.get("/api/admin/users").query({ status: "banned" });
    expect(banned.body.users.map((u: { id: string }) => u.id)).toEqual([carol.id]);
    const detail = await admin.agent.get(`/api/admin/users/${carol.id}`);
    expect(detail.body.active_sessions).toBe(0);
    expect(detail.body.audit[0]).toMatchObject({
      action: "user_ban",
      actor_id: admin.id,
      actor_name: "Boss Admin",
    });
    expect(detail.body.audit[0].note).toContain("Selling counterfeit items");

    const lifted = await post(`/api/admin/users/${carol.id}/unban`, {});
    expect(lifted.status).toBe(200);
    expect(lifted.body.banned).toBe(false);
    expect((await signIn("carol@diu.edu.bd")).res.status).toBe(200);
    expect(await audit().countDocuments({ action: "user_unban", target_id: carol.id })).toBe(1);
  });

  it("refuses to ban yourself or another admin, and checks the input", async () => {
    const dave = await signUp("dave@diu.edu.bd");
    await users().updateOne({ email: "dave@diu.edu.bd" }, { $set: { role: "admin" } });
    const reason = { reason: "Testing the rules" };

    expect((await post(`/api/admin/users/${admin.id}/ban`, reason)).status).toBe(400);
    expect((await post(`/api/admin/users/${dave.id}/ban`, reason)).status).toBe(409);
    const erin = await signUp("erin@diu.edu.bd");
    expect((await post(`/api/admin/users/${erin.id}/ban`, { reason: "no" })).status).toBe(400);
    expect(
      (await post(`/api/admin/users/${erin.id}/ban`, { ...reason, duration_days: 2 })).status,
    ).toBe(400);
    expect((await post(`/api/admin/users/000000000000000000000000/ban`, reason)).status).toBe(404);
    expect(await users().countDocuments({ banned: true })).toBe(0);
  });

  it("lets an expired temporary ban lapse", async () => {
    const fay = await signUp("fay@diu.edu.bd");
    await users().updateOne(
      { email: "fay@diu.edu.bd" },
      {
        $set: { banned: true, banReason: "Old ban", banExpires: new Date(Date.now() - 60_000) },
      },
    );
    const banned = await admin.agent.get("/api/admin/users").query({ status: "banned" });
    expect(banned.body.users.map((u: { id: string }) => u.id)).not.toContain(fay.id);
    const row = await admin.agent.get(`/api/admin/users/${fay.id}`);
    expect(row.body.banned).toBe(false);
    expect((await signIn("fay@diu.edu.bd")).res.status).toBe(200);
  });

  it("changes roles with guard rails, and audits every change", async () => {
    const gina = await signUp("gina@diu.edu.bd", "Gina");
    const role = (id: string, r: string) => post(`/api/admin/users/${id}/role`, { role: r });

    // Eligibility is internal: a manually registered (unconfirmed) account can be promoted.
    expect((await users().findOne({ email: "gina@diu.edu.bd" }))?.["emailVerified"]).toBe(false);
    const promoted = await role(gina.id, "admin");
    expect(promoted.status, JSON.stringify(promoted.body)).toBe(200);
    expect(promoted.body.role).toBe("admin");
    expect((await gina.agent.get("/api/admin/access")).status).toBe(200);

    // Never your own role.
    expect((await role(admin.id, "user")).status).toBe(400);

    // Admins can't remove other Admins: an Admin stops being one only by resigning.
    const notRemovable = await role(gina.id, "user");
    expect(notRemovable.status).toBe(403);
    expect(notRemovable.body.code).toBe("ADMIN_NOT_REMOVABLE");
    expect((await users().findOne({ email: "gina@diu.edu.bd" }))?.["role"]).toBe("admin");
    // …and an Admin can't be turned into a Moderator either.
    expect((await role(gina.id, "moderator")).status).toBe(409);

    // Moderators can be added and removed here too.
    const hank = await signUp("hank@diu.edu.bd", "Hank");
    await users().updateOne({ email: "hank@diu.edu.bd" }, { $set: { emailVerified: true } });
    const made = await role(hank.id, "moderator");
    expect(made.status, JSON.stringify(made.body)).toBe(200);
    expect(made.body.role).toBe("moderator");
    expect((await hank.agent.get("/api/admin/access")).body).toMatchObject({ role: "moderator" });
    const removed = await role(hank.id, "user");
    expect(removed.status).toBe(200);
    expect(removed.body.role).toBe("user");
    expect((await hank.agent.get("/api/admin/access")).status).toBe(403);

    const actions = async (id: string) =>
      (
        await audit().find({ target_type: "user", target_id: id }).sort({ created_at: 1 }).toArray()
      ).map((a) => [a["action"], a["actor_id"]]);
    expect(await actions(gina.id)).toEqual([["staff_add_admin", admin.id]]);
    expect(await actions(hank.id)).toEqual([
      ["staff_add_moderator", admin.id],
      ["staff_remove_moderator", admin.id],
    ]);
  });

  it("audits automatic ADMIN_EMAILS promotions", async () => {
    const hal = await signUp("hal@diu.edu.bd");
    await users().updateOne({ email: "hal@diu.edu.bd" }, { $set: { emailVerified: true } });
    process.env["ADMIN_EMAILS"] = "hal@diu.edu.bd";
    try {
      expect((await hal.agent.get("/api/admin/access")).status).toBe(200);
    } finally {
      delete process.env["ADMIN_EMAILS"];
    }
    const entry = await audit().findOne({ target_id: hal.id });
    expect(entry).toMatchObject({ actor_id: "system:ADMIN_EMAILS", action: "user_role_admin" });
    const detail = await admin.agent.get(`/api/admin/users/${hal.id}`);
    expect(detail.body.audit[0].actor_name).toBe("CampusCart (automatic)");
  });

  it("is for admins only", async () => {
    const ivy = await signUp("ivy@diu.edu.bd");
    expect((await ivy.agent.get("/api/admin/users")).status).toBe(403);
    expect(
      (
        await ivy.agent
          .post(`/api/admin/users/${ivy.id}/role`)
          .set("origin", ORIGIN)
          .send({ role: "admin" })
      ).status,
    ).toBe(403);
    expect((await request(app).get("/api/admin/users")).status).toBe(401);
  });
});
