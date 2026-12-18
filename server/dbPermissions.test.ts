/**
 * The API runs with a least-privilege database role (PostgreSQL, TEST_DATABASE_URL).
 *
 * Regression guard in the spirit of the 23 Nov 2026 outage, when the app user could not
 * run a schema command (MongoDB collMod) the API issued on every cold start and every
 * /api route answered 500. On PostgreSQL the schema belongs to `prisma migrate deploy`
 * (run with the owner role); the app itself must only read and write rows. Here the whole
 * API runs as a role that may SELECT/INSERT/UPDATE/DELETE and nothing else.
 */
import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { adminClient, openTestDatabase, TEST_DB, type TestDatabase } from "./testing/pgTestDb";
import { setPrismaForTests } from "./lib/prisma";

const ORIGIN = "http://localhost:5173";

describe.skipIf(!TEST_DB)("API with a DML-only database role", () => {
  let t: TestDatabase;
  let app: import("express").Express;
  const role = `cc_app_${randomBytes(4).toString("hex")}`;
  const password = randomBytes(12).toString("hex");

  async function asOwner(sql: string) {
    const c = new pg.Client({ connectionString: t.url });
    await c.connect();
    try {
      await c.query(sql);
    } finally {
      await c.end();
    }
  }

  beforeAll(async () => {
    t = await openTestDatabase("dbPermissions");
    // Existing marketplace data that must stay readable and untouched.
    await t.prisma.seller.create({
      data: {
        id: "keep-seller",
        user_id: "keep-user",
        university_slug: "diu",
        full_name: "Existing Seller",
        email: "keep@example.invalid",
        phone: "",
        department: "",
        batch: "",
        status: "approved",
        created_at: new Date(),
        updated_at: new Date(),
      },
    });
    await asOwner(`
      CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE;
      REVOKE CREATE ON SCHEMA public FROM PUBLIC;
      GRANT CONNECT ON DATABASE "${t.name}" TO ${role};
      GRANT USAGE ON SCHEMA public TO ${role};
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${role};
      GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${role};`);
    const url = new URL(t.url);
    url.username = role;
    url.password = password;
    process.env["DATABASE_URL"] = url.toString();
    await setPrismaForTests(url.toString());
    (await import("./lib/db")).resetDatabaseStateForTests();
    (await import("./lib/auth")).resetAuthForTests();
    app = (await import("./app")).createApp();
  });

  afterAll(async () => {
    (await import("./lib/auth")).resetAuthForTests();
    await t.drop();
    const c = adminClient();
    await c.connect();
    try {
      await c.query(`DROP ROLE IF EXISTS ${role}`);
    } finally {
      await c.end();
    }
  });

  it("really cannot change the schema", async () => {
    await expect(
      (await import("./lib/db")).db().$executeRawUnsafe(`CREATE TABLE should_fail (x int)`),
    ).rejects.toThrow(/permission denied/);
  });

  it("serves public routes instead of 500", async () => {
    const r = await request(app).get("/api/products?university=diu");
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await request(app).get("/api/health")).body).toMatchObject({ ok: true });
  });

  it("lets a user sign up, sign out and sign back in", async () => {
    const a = request.agent(app);
    const up = await a.post("/api/auth/sign-up/email").set("origin", ORIGIN).send({
      email: "seller@diu.edu.bd",
      password: "password123",
      confirmPassword: "password123",
      name: "Seller",
      phone: "01700000000",
    });
    expect(up.status, JSON.stringify(up.body)).toBe(200);
    expect((await a.get("/api/auth/get-session")).body?.user?.email).toBe("seller@diu.edu.bd");
    expect((await a.post("/api/auth/sign-out").set("origin", ORIGIN).send({})).status).toBe(200);
    const b = request.agent(app);
    const inR = await b
      .post("/api/auth/sign-in/email")
      .set("origin", ORIGIN)
      .send({ email: "seller@diu.edu.bd", password: "password123" });
    expect(inR.status, JSON.stringify(inR.body)).toBe(200);
    expect((await b.get("/api/auth/get-session")).body?.user?.email).toBe("seller@diu.edu.bd");
  });

  it("never touches existing rows", async () => {
    const c = new pg.Client({ connectionString: t.url });
    await c.connect();
    try {
      const { rows } = await c.query(`SELECT full_name FROM sellers WHERE id = 'keep-seller'`);
      expect(rows).toEqual([{ full_name: "Existing Seller" }]);
    } finally {
      await c.end();
    }
  });
});
