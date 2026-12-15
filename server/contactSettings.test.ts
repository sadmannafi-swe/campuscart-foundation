/**
 * Marketplace Contact & Social Settings: Admins and Moderators edit them, everyone else
 * is refused (by the API, not only the console), values are validated, the public read
 * shows only active accounts, and every change is audited.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

describe.skipIf(!MONGO)("contact & social settings API", () => {
  let client: MongoClient;
  let app: import("express").Express;
  const dbName = `cc_test_contact_${Date.now()}`;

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

  async function signUp(email: string, role?: "admin" | "moderator") {
    const agent = request.agent(app);
    const r = await agent
      .post("/api/auth/sign-up/email")
      .set("origin", ORIGIN)
      .send({
        email,
        password: "password123",
        confirmPassword: "password123",
        name: email.split("@")[0],
      });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    if (role) await users().updateOne({ email }, { $set: { role } });
    return agent;
  }
  const put = (agent: ReturnType<typeof request.agent>, body: object) =>
    agent.put("/api/admin/contact-settings").set("origin", ORIGIN).send(body);

  const form = {
    support_phone: "01711-000000",
    emergency_phone: "",
    whatsapp: "+880 1883-240405",
    support_email: "Help@Example.com",
    social: [
      { platform: "facebook", label: "", url: "facebook.com/campuscart.test", active: true },
      { platform: "youtube", label: "@cc", url: "https://youtube.com/@cc", active: false },
    ],
  };

  it("shows the defaults before anyone saves: the existing WhatsApp number, nothing invented", async () => {
    const r = await request(app).get("/api/contact");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({
      support_phone: null,
      emergency_phone: null,
      whatsapp: "+8801883240405",
      support_email: null,
      social: [],
    });
    expect(r.headers["cache-control"]).toContain("max-age=0");
  });

  it("refuses visitors, buyers and sellers", async () => {
    expect((await request(app).get("/api/admin/contact-settings")).status).toBe(401);
    expect((await put(request.agent(app), form)).status).toBe(401);
    const buyer = await signUp("buyer.contact@diu.edu.bd");
    expect((await buyer.get("/api/admin/contact-settings")).status).toBe(403);
    expect((await put(buyer, form)).status).toBe(403);
    expect((await request(app).get("/api/contact")).body.support_phone).toBeNull();
  });

  it("lets a Moderator save, validates, and the site shows only active accounts", async () => {
    const mod = await signUp("mod.contact@diu.edu.bd", "moderator");
    const r = await put(mod, form);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.support_phone).toBe("+8801711000000");
    expect(r.body.support_email).toBe("help@example.com");
    expect(r.body.social).toHaveLength(2);

    const pub = await request(app).get("/api/contact");
    expect(pub.body.support_phone).toBe("+8801711000000");
    expect(pub.body.social).toEqual([
      expect.objectContaining({
        platform: "facebook",
        url: "https://facebook.com/campuscart.test",
      }),
    ]);
    expect(pub.body.updated_by).toBeUndefined();

    const audit = await client
      .db(dbName)
      .collection("admin_audit_log")
      .findOne({ action: "contact_settings_update" });
    expect(audit).toBeTruthy();
  });

  it("lets an Admin edit, disable and remove accounts", async () => {
    const admin = await signUp("admin.contact@diu.edu.bd", "admin");
    const current = (await admin.get("/api/admin/contact-settings")).body;
    const r = await put(admin, {
      ...form,
      support_phone: "",
      social: current.social.map((s: { active: boolean }) => ({ ...s, active: !s.active })),
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    // The ids of existing accounts are kept.
    expect(r.body.social.map((s: { id: string }) => s.id)).toEqual(
      current.social.map((s: { id: string }) => s.id),
    );
    const pub = (await request(app).get("/api/contact")).body;
    expect(pub.support_phone).toBeNull();
    expect(pub.social.map((s: { platform: string }) => s.platform)).toEqual(["youtube"]);

    expect((await put(admin, { ...form, social: [] })).status).toBe(200);
    expect((await request(app).get("/api/contact")).body.social).toEqual([]);
  });

  it("refuses invalid numbers, addresses and links with a clear message", async () => {
    const admin = await signUp("admin2.contact@diu.edu.bd", "admin");
    for (const bad of [
      { ...form, whatsapp: "12345" },
      { ...form, support_email: "nope" },
      {
        ...form,
        social: [{ platform: "facebook", label: "", url: "http://facebook.com/x", active: true }],
      },
      {
        ...form,
        social: [{ platform: "instagram", label: "", url: "https://evil.example/x", active: true }],
      },
      {
        ...form,
        social: [{ platform: "other", label: "", url: "javascript:alert(1)", active: true }],
      },
      {
        ...form,
        social: [{ platform: "myspace", label: "", url: "https://myspace.com/x", active: true }],
      },
    ]) {
      const r = await put(admin, bad);
      expect(r.status, JSON.stringify(bad)).toBe(400);
      expect(typeof r.body.error).toBe("string");
    }
  });
});
