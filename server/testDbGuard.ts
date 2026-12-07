/**
 * Vitest global setup: the API test files need a MongoDB replica set (TEST_MONGODB_URI)
 * and skip themselves without one. A skipped test must never look like a passed one, so:
 *
 * - CI (CI=true) or REQUIRE_TEST_DB=1 without TEST_MONGODB_URI → the run fails.
 * - Locally without it → a loud warning naming every file that will be skipped.
 * - TEST_MONGODB_URI set but unreachable, or not a replica set → the run fails at once
 *   (instead of every test timing out one by one).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { MongoClient } from "mongodb";
import { assertSafeTestDatabase } from "./lib/dbSafety";

const SERVER_DIR = path.dirname(new URL(import.meta.url).pathname);

/** Test files under server/ that only run with a test database. */
export function databaseTestFiles(dir = SERVER_DIR): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...databaseTestFiles(full));
    else if (
      entry.name.endsWith(".test.ts") &&
      readFileSync(full, "utf8").includes('process.env["TEST_MONGODB_URI"]')
    )
      out.push(path.relative(path.dirname(SERVER_DIR), full));
  }
  return out.sort();
}

const truthy = (v: string | undefined) => !!v && v !== "0" && v.toLowerCase() !== "false";

/** What to do about the test database; exported so it can be unit-tested. */
export function testDbDecision(env: NodeJS.ProcessEnv): "check" | "fail" | "warn" {
  if (env["TEST_MONGODB_URI"]) return "check";
  return truthy(env["CI"]) || truthy(env["REQUIRE_TEST_DB"]) ? "fail" : "warn";
}

export default async function setup() {
  const decision = testDbDecision(process.env);
  if (decision !== "check") {
    const files = databaseTestFiles();
    const lines = [
      "",
      "⚠ TEST_MONGODB_URI is not set: these API test files will be SKIPPED, not passed:",
      ...files.map((f) => `    - ${f}`),
      "  Start a local replica set and run:",
      '    TEST_MONGODB_URI="mongodb://127.0.0.1:27017/?replicaSet=rs0" npm test',
      "",
    ];
    if (decision === "fail")
      throw new Error(
        `${lines.join("\n")}\nRefusing to run: CI / REQUIRE_TEST_DB needs the database tests to run.`,
      );
    console.warn(lines.join("\n"));
    return;
  }

  // The API tests create and drop databases: never on a remote cluster by accident.
  assertSafeTestDatabase(process.env);

  const client = new MongoClient(process.env["TEST_MONGODB_URI"]!, {
    serverSelectionTimeoutMS: 5000,
    appName: "campuscart-test-guard",
  });
  try {
    await client.connect();
    const hello = await client.db("admin").command({ hello: 1 });
    if (!hello["setName"])
      throw new Error(
        "TEST_MONGODB_URI points at a standalone MongoDB; checkout and payments need transactions, i.e. a replica set (start mongod with --replSet rs0 and run rs.initiate()).",
      );
  } catch (err) {
    throw new Error(
      `The test database at TEST_MONGODB_URI is not usable: ${(err as Error).message}`,
    );
  } finally {
    await client.close();
  }
}
