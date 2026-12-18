/**
 * Time zones: the app must read and write the same instants whatever the PostgreSQL
 * server's default TimeZone is. @prisma/adapter-pg assumes a UTC session, so in any other
 * zone it stores and reads dates shifted by that zone's offset (see lib/pgSession.ts). This file runs the app against a database whose default zone is
 * Asia/Dhaka (UTC+6) and checks sessions, admin re-auth, orders, notifications, chat and
 * the expiry housekeeping. Run with TEST_DATABASE_URL (a local PostgreSQL server).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import pg from "pg";
import { adminClient, openTestDatabase, TEST_DB, type TestDatabase } from "./testing/pgTestDb";
import { isUtcTimeZone, pgConfig } from "./lib/pgSession";

const ORIGIN = "http://localhost:5173";
const CLOUD = "https://res.cloudinary.com/testcloud/image/upload/v1";
const HOUR = 3600_000;
const DAY = 24 * HOUR;
/** Allowed clock skew between the test and the database server. */
const SKEW = 60_000;

describe("pgConfig and isUtcTimeZone", () => {
  it("pins the session to UTC and keeps other options given in the URL", () => {
    const c = pgConfig<pg.ClientConfig>(
      "postgresql://u:p@db.example/x?sslmode=require&options=-c%20statement_timeout%3D5000",
      { application_name: "t" },
    );
    expect(c.options).toBe("-c statement_timeout=5000 -c TimeZone=UTC");
    expect(c.connectionString).not.toContain("options");
    expect(c.connectionString).toContain("sslmode=require");
    expect(c.application_name).toBe("t");
    // A later TimeZone in the URL can't win: the pin comes last.
    const d = pgConfig("postgresql://u:p@db.example/x?options=-c%20TimeZone%3DAsia%2FDhaka");
    expect(d.options).toBe("-c TimeZone=Asia/Dhaka -c TimeZone=UTC");
    expect(pgConfig("postgresql://u:p@db.example/x").options).toBe("-c TimeZone=UTC");
  });

  it("recognises UTC zone names only", () => {
    for (const z of ["UTC", "utc", "Etc/UTC", "GMT", "Etc/GMT", "Zulu", "Universal"])
      expect(isUtcTimeZone(z), z).toBe(true);
    for (const z of ["Asia/Dhaka", "Europe/London", "", "GMT+6", "Etc/GMT-6"])
      expect(isUtcTimeZone(z), z).toBe(false);
  });
});

describe.skipIf(!TEST_DB)("PostgreSQL in a non-UTC server time zone (Asia/Dhaka)", () => {
  let t: TestDatabase;
  let app: import("express").Express;
  let dbm: typeof import("./lib/db");
  /** A plain connection with the server's own default zone (no UTC pin). */
  let raw: pg.Client;

  beforeAll(async () => {
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    process.env["ADMIN_EMAILS"] = "tzadmin@diu.edu.bd";
    delete process.env["GMAIL_CLIENT_ID"];
    t = await openTestDatabase("timezone");
    const admin = adminClient();
    await admin.connect();
    await admin.query(`ALTER DATABASE "${t.name}" SET timezone TO 'Asia/Dhaka'`);
    await admin.end();
    // Reconnect so no pooled connection predates the new default.
    const { setPrismaForTests } = await import("./lib/prisma");
    await setPrismaForTests(t.url);
    dbm = await import("./lib/db");
    dbm.resetDatabaseStateForTests();
    const { createApp } = await import("./app");
    app = createApp();
    raw = new pg.Client({ connectionString: t.url });
    await raw.connect();
  });

  afterAll(async () => {
    await raw?.end().catch(() => {});
    await t.drop();
  });

  const agent = () => request.agent(app);
  type Agent = ReturnType<typeof agent>;
  const post = (a: Agent, url: string, body?: object) =>
    a
      .post(url)
      .set("origin", ORIGIN)
      .send(body ?? {});
  const near = (iso: string | Date, expected: number) =>
    expect(Math.abs(new Date(iso).getTime() - expected)).toBeLessThan(SKEW);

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
  const sessionOf = async (email: string) => {
    const u = await t.col.users().findOne({ email });
    const s = await dbm.db().session.findFirst({
      where: { userId: u!._id as string },
      orderBy: { createdAt: "desc" },
    });
    return s!;
  };

  it("the server default really is Asia/Dhaka, and the app's sessions are UTC", async () => {
    const r = await raw.query<{ tz: string }>("SELECT current_setting('TimeZone') AS tz");
    expect(r.rows[0]!.tz).toBe("Asia/Dhaka");
    expect(await dbm.sessionTimeZone()).toBe("UTC");
    const pinned = new pg.Client(pgConfig<pg.ClientConfig>(t.url));
    await pinned.connect();
    try {
      const p = await pinned.query<{ tz: string }>("SELECT current_setting('TimeZone') AS tz");
      expect(p.rows[0]!.tz).toBe("UTC");
    } finally {
      await pinned.end();
    }
    expect((await request(app).get("/api/health")).status).toBe(200);
  });

  it("writes and reads the same instant, with no double conversion", async () => {
    const at = new Date("2026-03-01T12:34:56.789Z");
    const row = await dbm.db().apiRateLimit.create({
      data: { id: "tz-roundtrip", count: 1, expires_at: at },
    });
    expect(row.expires_at.toISOString()).toBe(at.toISOString());
    const back = await dbm.db().apiRateLimit.findUnique({ where: { id: "tz-roundtrip" } });
    expect(back!.expires_at.toISOString()).toBe(at.toISOString());
    // An independent reader in Asia/Dhaka sees the same instant, shown at +06.
    const r = await raw.query<{ v: Date; txt: string; epoch: string }>(
      "SELECT expires_at AS v, expires_at::text AS txt, extract(epoch FROM expires_at)::text AS epoch FROM api_rate_limits WHERE id = 'tz-roundtrip'",
    );
    expect(r.rows[0]!.v.toISOString()).toBe(at.toISOString());
    expect(r.rows[0]!.txt).toBe("2026-03-01 18:34:56.789+06");
    expect(Number(r.rows[0]!.epoch)).toBeCloseTo(at.getTime() / 1000, 3);
    // Raw SQL through the app's pool reads it the same way too.
    const viaApp = await dbm.db().$queryRaw<{ v: Date }[]>`
      SELECT expires_at AS v FROM api_rate_limits WHERE id = 'tz-roundtrip'`;
    expect(viaApp[0]!.v.toISOString()).toBe(at.toISOString());
  });

  it("database now() and the app clock agree", async () => {
    const before = Date.now();
    const rows = await dbm.db().$queryRaw<{ now: Date }[]>`SELECT now() AS now`;
    near(rows[0]!.now, before);
  });

  let buyer: Agent;

  it("sign-up sessions start now and last 30 days", async () => {
    const start = Date.now();
    buyer = await signUp("tzbuyer@diu.edu.bd", "Buyer");
    const s = await sessionOf("tzbuyer@diu.edu.bd");
    near(s.createdAt, start);
    near(s.updatedAt, start);
    near(s.expiresAt, start + 30 * DAY);
    const me = await buyer.get("/api/auth/get-session");
    expect(me.status).toBe(200);
    near(me.body.session.expiresAt, start + 30 * DAY);
    near(me.body.user.createdAt, start);
    // The account type row expires with the session.
    const role = await dbm.db().sessionRole.findUnique({ where: { id: s.id } });
    if (role) near(role.expires_at, s.expiresAt.getTime());
  });

  it("a session that expired an hour ago is refused", async () => {
    const a = await signUp("tzexpired@diu.edu.bd", "Expired");
    expect((await a.get("/api/me")).status).toBe(200);
    const s = await sessionOf("tzexpired@diu.edu.bd");
    await dbm.db().session.update({
      where: { id: s.id },
      data: { expiresAt: new Date(Date.now() - HOUR) },
    });
    expect((await a.get("/api/me")).status).toBe(401);
    // …and one that expires in an hour is still accepted (a +6h misread would refuse it).
    const b = await signUp("tzsoon@diu.edu.bd", "Soon");
    const s2 = await sessionOf("tzsoon@diu.edu.bd");
    await dbm.db().session.update({
      where: { id: s2.id },
      data: { expiresAt: new Date(Date.now() + HOUR) },
    });
    expect((await b.get("/api/me")).status).toBe(200);
  });

  let admin: Agent;

  it("admin re-auth uses the real sign-in time: 11 hours ok, 13 hours refused", async () => {
    admin = await signUp("tzadmin@diu.edu.bd", "Admin");
    await t
      .collection("user")
      .updateOne({ email: "tzadmin@diu.edu.bd" }, { $set: { emailVerified: true } });
    expect((await admin.get("/api/admin/access")).status).toBe(200);
    const s = await sessionOf("tzadmin@diu.edu.bd");
    await dbm.db().session.update({
      where: { id: s.id },
      data: { createdAt: new Date(Date.now() - 11 * HOUR) },
    });
    expect((await admin.get("/api/admin/access")).status).toBe(200);
    await dbm.db().session.update({
      where: { id: s.id },
      data: { createdAt: new Date(Date.now() - 13 * HOUR) },
    });
    const stale = await admin.get("/api/admin/access");
    expect(stale.status).toBe(401);
    expect(stale.body.code).toBe("ADMIN_REAUTH_REQUIRED");
    // Sign in again for the rest of the file.
    admin = agent();
    const r = await post(admin, "/api/auth/sign-in/email", {
      email: "tzadmin@diu.edu.bd",
      password: "password123",
    });
    expect(r.status).toBe(200);
    expect((await admin.get("/api/admin/access")).status).toBe(200);
  });

  it("orders, notifications and chat messages are stamped now", async () => {
    const seller = await signUp("tzseller@diu.edu.bd", "Seller");
    const uid = await userIdOf(seller);
    let r = await post(seller, "/api/seller/account", {
      university_slug: "diu",
      full_name: "Seller Owner",
      phone: "01711111111",
      department: "CSE",
      batch: "60",
      student_id: "221-15-0009",
      student_id_image: `campuscart/student-id/${uid}/card`,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    r = await post(seller, "/api/seller/store", {
      name: "Time Shop",
      description: "Things students need on campus",
      category: "Electronics",
      contact_number: "01711111111",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const storeId = r.body.id as string;
    near(r.body.created_at, Date.now());
    r = await post(admin, `/api/admin/stores/${storeId}/status`, { status: "approved" });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    r = await post(seller, "/api/seller/products", {
      name: "Clock",
      category: "Electronics",
      price: 300,
      condition: "new",
      images: [`${CLOUD}/campuscart/product/${uid}/clock.jpg`],
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const productId = r.body.id as string;
    near(r.body.created_at, Date.now());
    near(r.body.updated_at, Date.now());

    const orderedAt = Date.now();
    r = await post(buyer, "/api/orders", {
      university: "diu",
      items: [{ product_id: productId, quantity: 1 }],
      name: "Buyer",
      phone: "01700000000",
      fulfillment: "pickup",
      address: "Hall 2, Room 7",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const orders = (await buyer.get("/api/orders")).body as { created_at: string }[];
    expect(orders.length).toBe(1);
    near(orders[0]!.created_at, orderedAt);
    const stored = await dbm.db().order.findFirst();
    near(stored!.created_at, orderedAt);

    const notes = (await seller.get("/api/notifications")).body as { created_at: string }[];
    expect(notes.length).toBeGreaterThan(0);
    for (const n of notes) near(n.created_at, orderedAt);

    r = await post(buyer, "/api/chat/open", { product_id: productId, university: "diu" });
    expect([200, 201], JSON.stringify(r.body)).toContain(r.status);
    const convo = r.body.id as string;
    const sentAt = Date.now();
    r = await post(buyer, `/api/chat/conversations/${convo}/messages`, { body: "Still there?" });
    expect([200, 201]).toContain(r.status);
    const msgs = (await seller.get(`/api/chat/conversations/${convo}/messages`)).body as {
      body: string;
      created_at: string;
    }[];
    const mine = msgs.find((m) => m.body === "Still there?");
    expect(mine).toBeDefined();
    near(mine!.created_at, sentAt);
  });

  it("housekeeping deletes only rows that have really expired", async () => {
    const now = Date.now();
    await dbm.db().apiRateLimit.createMany({
      data: [
        { id: "tz-past", count: 1, expires_at: new Date(now - 60_000) },
        // Expires in 3 hours: a +6h misread would make it look expired.
        { id: "tz-future", count: 1, expires_at: new Date(now + 3 * HOUR) },
      ],
    });
    await dbm.purgeExpiredRows(new Date(now), true);
    const left = await dbm.db().apiRateLimit.findMany({
      where: { id: { in: ["tz-past", "tz-future"] } },
    });
    expect(left.map((x) => x.id)).toEqual(["tz-future"]);
  });
});
