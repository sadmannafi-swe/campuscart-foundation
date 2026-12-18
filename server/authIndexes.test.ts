/**
 * Better Auth table indexes on PostgreSQL (local server, TEST_DATABASE_URL).
 *
 * Every index comes from the Prisma migrations; these tests pin the lookups Better Auth
 * relies on (and CampusCart's Google sign-in lookup), so a schema change can't silently
 * bring back sequential scans or drop a uniqueness guarantee.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import pg from "pg";
import { auditAuthIndexes } from "./lib/authIndexAudit";
import { openTestDatabase, TEST_DB, type TestDatabase } from "./testing/pgTestDb";

const ORIGIN = "http://localhost:5173";

describe.skipIf(!TEST_DB)("Better Auth indexes", () => {
  let t: TestDatabase;
  let client: pg.Client;
  let app: import("express").Express;

  beforeAll(async () => {
    t = await openTestDatabase("authIndexes");
    (await import("./lib/auth")).resetAuthForTests();
    app = (await import("./app")).createApp();
    client = new pg.Client({ connectionString: t.url });
    await client.connect();
    // Sign-up, sign-in, session check and a reset request touch every auth table.
    const agent = request.agent(app);
    const signUp = await agent.post("/api/auth/sign-up/email").set("origin", ORIGIN).send({
      email: "idx@diu.edu.bd",
      password: "password123",
      confirmPassword: "password123",
      name: "Idx",
    });
    expect(signUp.status).toBe(200);
    await agent.get("/api/auth/get-session");
    await agent
      .post("/api/auth/request-password-reset")
      .set("origin", ORIGIN)
      .send({ email: "idx@diu.edu.bd", redirectTo: `${ORIGIN}/reset-password` });
  });

  afterAll(async () => {
    (await import("./lib/auth")).resetAuthForTests();
    await client?.end();
    await t.drop();
  });

  it("has every auth lookup index, with the right uniqueness, and no duplicates", async () => {
    const audit = await auditAuthIndexes(client);
    expect(audit.indexes.filter((i) => !i.ok)).toEqual([]);
    expect(audit.duplicates.every((d) => d.duplicateValues === 0)).toBe(true);
  });

  it("serves the Google sign-in account lookup from an index", async () => {
    await client.query("BEGIN");
    try {
      // The tables are tiny, so make the planner show which index it would use.
      await client.query("SET LOCAL enable_seqscan = off");
      const { rows } = await client.query<{ "QUERY PLAN": string }>(
        `EXPLAIN SELECT * FROM "account" WHERE "providerId" = 'google' AND "accountId" = '1'`,
      );
      const plan = rows.map((r) => r["QUERY PLAN"]).join("\n");
      expect(plan).toMatch(/Index (Only )?Scan|Bitmap Index Scan/);
      expect(plan).toContain("account_providerId_accountId_idx");
    } finally {
      await client.query("ROLLBACK");
    }
  });

  it("the duplicate check reports counts (never values) and catches duplicates", async () => {
    // A scratch schema without unique indexes, so duplicates can exist.
    await client.query("CREATE SCHEMA scratch");
    try {
      await client.query("SET search_path TO scratch");
      await client.query(`CREATE TABLE "user" (email text)`);
      await client.query(`CREATE TABLE "account" ("providerId" text, "accountId" text)`);
      await client.query(
        `INSERT INTO "user" VALUES ('same@diu.edu.bd'), ('SAME@diu.edu.bd'), ('other@diu.edu.bd')`,
      );
      await client.query(`INSERT INTO "account" VALUES ('google', '42'), ('google', '42')`);
      const audit = await auditAuthIndexes(client);
      const byName = Object.fromEntries(audit.duplicates.map((d) => [d.name, d]));
      expect(byName["user.email (case-insensitive)"]).toMatchObject({
        duplicateValues: 1,
        affectedRows: 2,
      });
      expect(byName["account (providerId, accountId)"]).toMatchObject({ duplicateValues: 1 });
      expect(byName["session.token"]?.duplicateValues).toBe(0);
      expect(JSON.stringify(audit)).not.toMatch(/same@|other@|"42"/);
      expect(audit.indexes.find((i) => i.table === "user")?.present).toBe(false);
    } finally {
      await client.query("SET search_path TO public");
      await client.query("DROP SCHEMA scratch CASCADE");
    }
  });
});
