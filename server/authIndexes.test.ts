/**
 * Better Auth collection indexes (real MongoDB).
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 *
 * Better Auth's MongoDB adapter creates its own lookup indexes on first use; CampusCart adds
 * the one it lacks (Google sign-in: account by providerId + accountId). These tests pin both,
 * so a dependency upgrade or a config change can't silently bring back collection scans.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MongoClient, type Db } from "mongodb";
import { auditAuthIndexes } from "./lib/authIndexAudit";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";

async function waitFor<T>(fn: () => Promise<T>, ok: (v: T) => boolean, ms = 5000): Promise<T> {
  const until = Date.now() + ms;
  let v = await fn();
  while (!ok(v) && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 100));
    v = await fn();
  }
  return v;
}

describe.skipIf(!MONGO)("Better Auth indexes", () => {
  let client: MongoClient;
  let db: Db;
  let app: import("express").Express;
  const dbName = `cc_authidx_${Date.now()}`;

  beforeAll(async () => {
    process.env["MONGODB_URI"] ??= MONGO;
    client = new MongoClient(MONGO!);
    await client.connect();
    db = client.db(dbName);
    (await import("./lib/db")).setDbForTests(client, dbName);
    (await import("./lib/auth")).resetAuthForTests();
    app = (await import("./app")).createApp();
    // Sign-up, sign-in, session check and a reset request touch every auth collection.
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
    await db.dropDatabase();
    await client.close();
  });

  it("has every auth lookup index (Better Auth's own and CampusCart's), with the right uniqueness", async () => {
    const audit = await waitFor(
      () => auditAuthIndexes(db),
      (a) => a.indexes.every((i) => i.ok),
    );
    expect(audit.indexes.filter((i) => !i.ok)).toEqual([]);
    expect(audit.duplicates.every((d) => d.duplicateValues === 0)).toBe(true);
  });

  it("serves the Google sign-in account lookup from an index, not a collection scan", async () => {
    const plan = await db
      .collection("account")
      .find({ providerId: "google", accountId: "1234567890" })
      .explain("queryPlanner");
    const text = JSON.stringify(plan["queryPlanner"]["winningPlan"]);
    expect(text).toContain("IXSCAN");
    expect(text).not.toContain("COLLSCAN");
  });

  it("the duplicate check reports counts (never values) and catches duplicates", async () => {
    // A scratch database with no unique indexes, so duplicates can exist.
    const scratch = client.db(`${dbName}_dups`);
    try {
      await scratch
        .collection("user")
        .insertMany([
          { email: "same@diu.edu.bd" },
          { email: "SAME@diu.edu.bd" },
          { email: "other@diu.edu.bd" },
        ]);
      await scratch.collection("account").insertMany([
        { providerId: "google", accountId: "42" },
        { providerId: "google", accountId: "42" },
      ]);
      const audit = await auditAuthIndexes(scratch);
      const byName = Object.fromEntries(audit.duplicates.map((d) => [d.name, d]));
      expect(byName["user.email (case-insensitive)"]).toMatchObject({
        duplicateValues: 1,
        affectedDocuments: 2,
      });
      expect(byName["account (providerId, accountId)"]).toMatchObject({ duplicateValues: 1 });
      expect(byName["session.token"]?.duplicateValues).toBe(0);
      expect(JSON.stringify(audit)).not.toMatch(/same@|other@|"42"/);
      expect(audit.indexes.find((i) => i.collection === "user")?.present).toBe(false);
    } finally {
      await scratch.dropDatabase();
    }
  });
});
