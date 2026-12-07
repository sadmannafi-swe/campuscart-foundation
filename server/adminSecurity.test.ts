/**
 * Admin-surface hardening: Better Auth's own admin endpoints are closed (in every
 * spelling), admin actions need a sign-in from the last 12 hours, and unknown
 * /api paths answer 404 instead of 401.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";
import { isBlockedAuthPath } from "./app";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

describe("isBlockedAuthPath", () => {
  it("blocks every spelling of /api/auth/admin", () => {
    for (const p of [
      "/api/auth/admin/impersonate-user",
      "/api/auth/admin/list-users",
      "/api/auth/admin",
      "/api/auth/admin/",
      "/API/AUTH/ADMIN/ban-user",
      "/api/auth//admin/set-role",
      "/api/auth/./admin/remove-user",
      "/api/auth/%61dmin/list-users",
      "/api/auth/%2561dmin/list-users",
      "/api/auth/%E0%A4%A", // malformed encoding: refused
    ])
      expect(isBlockedAuthPath(p), p).toBe(true);
  });

  it("leaves the normal auth endpoints alone", () => {
    for (const p of [
      "/api/auth/get-session",
      "/api/auth/sign-in/email",
      "/api/auth/sign-out",
      "/api/auth/administrator-help", // not the admin namespace
      "/api/auth/callback/google",
    ])
      expect(isBlockedAuthPath(p), p).toBe(false);
  });
});

describe.skipIf(!MONGO)("admin surface", () => {
  let client: MongoClient;
  let app: import("express").Express;
  const dbName = `cc_test_adminsec_${Date.now()}`;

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

  const users = () => client.db(dbName).collection("user");
  const sessions = () => client.db(dbName).collection("session");

  async function signUp(email: string) {
    const a = request.agent(app);
    const r = await a
      .post("/api/auth/sign-up/email")
      .set("origin", ORIGIN)
      .send({ email, password: "password123", name: email.split("@")[0] });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    return { agent: a, id: String(r.body.user.id) };
  }

  it("answers 404 for unknown /api paths, 401 for real ones without a session", async () => {
    const anon = request(app);
    for (const path of ["/api/does-not-exist", "/api/ordersx", "/api/chatty", "/api/me2"]) {
      const r = await anon.get(path);
      expect(r.status, path).toBe(404);
      expect(r.body).toEqual({ error: "Not found" });
    }
    expect((await anon.post("/api/does-not-exist").set("origin", ORIGIN).send({})).status).toBe(
      404,
    );
    for (const path of ["/api/orders", "/api/chat/unread", "/api/me", "/api/notifications"])
      expect((await anon.get(path)).status, path).toBe(401);
    expect((await anon.post("/api/uploads/sign").set("origin", ORIGIN).send({})).status).toBe(401);
    expect((await anon.post("/api/reviews").set("origin", ORIGIN).send({})).status).toBe(401);
  });

  it("closes Better Auth's admin endpoints, even for an admin", async () => {
    const admin = await signUp("root@diu.edu.bd");
    const victim = await signUp("victim@diu.edu.bd");
    await users().updateOne({ email: "root@diu.edu.bd" }, { $set: { role: "admin" } });

    const attempts = [
      ["get", "/api/auth/admin/list-users"],
      ["post", "/api/auth/admin/impersonate-user"],
      ["post", "/api/auth/admin/set-role"],
      ["post", "/api/auth/admin/ban-user"],
      ["post", "/api/auth/admin/remove-user"],
      ["post", "/API/AUTH/ADMIN/impersonate-user"],
      ["post", "/api/auth//admin/impersonate-user"],
      ["post", "/api/auth/%61dmin/impersonate-user"],
    ] as const;
    for (const [method, path] of attempts) {
      const r = await admin.agent[method](path)
        .set("origin", ORIGIN)
        .send({ userId: victim.id, role: "admin" });
      expect(r.status, `${method} ${path}`).toBe(404);
    }

    // Nothing happened: still signed in as themselves, the victim is unchanged.
    const me = await admin.agent.get("/api/auth/get-session");
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe("root@diu.edu.bd");
    expect(me.body.session.impersonatedBy ?? null).toBeNull();
    const v = await users().findOne({ email: "victim@diu.edu.bd" });
    expect(v?.["role"]).toBe("user");
    expect(v?.["banned"] ?? false).toBe(false);
  });

  it("asks admins to sign in again after 12 hours; other features keep working", async () => {
    const admin = await signUp("lead@diu.edu.bd");
    await users().updateOne({ email: "lead@diu.edu.bd" }, { $set: { role: "admin" } });
    expect((await admin.agent.get("/api/admin/access")).status).toBe(200);

    // The same session, signed in 13 hours ago.
    const user = await users().findOne({ email: "lead@diu.edu.bd" });
    await sessions().updateMany(
      { userId: user!._id },
      { $set: { createdAt: new Date(Date.now() - 13 * 3600_000) } },
    );
    const stale = await admin.agent.get("/api/admin/access");
    expect(stale.status).toBe(401);
    expect(stale.body.code).toBe("ADMIN_REAUTH_REQUIRED");
    expect((await admin.agent.get("/api/admin/orders")).status).toBe(401);
    expect((await admin.agent.get("/api/admin/payments/overview")).status).toBe(401);
    // Not an admin action: still fine with the 13-hour-old session.
    expect((await admin.agent.get("/api/me")).status).toBe(200);

    // A fresh sign-in restores admin access.
    const again = request.agent(app);
    const r = await again
      .post("/api/auth/sign-in/email")
      .set("origin", ORIGIN)
      .send({ email: "lead@diu.edu.bd", password: "password123" });
    expect(r.status).toBe(200);
    expect((await again.get("/api/admin/access")).status).toBe(200);
  });

  it("keeps non-admins out with 403, not a re-auth prompt", async () => {
    const someone = await signUp("student@diu.edu.bd");
    const r = await someone.agent.get("/api/admin/access");
    expect(r.status).toBe(403);
    expect(r.body.code).toBeUndefined();
  });
});
