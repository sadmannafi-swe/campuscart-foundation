/**
 * Vitest global setup: the API test files need a PostgreSQL server (TEST_DATABASE_URL)
 * and skip themselves without one. A skipped test must never look like a passed one, so:
 *
 * - CI (CI=true) or REQUIRE_TEST_DB=1 without TEST_DATABASE_URL → the run fails.
 * - Locally without it → a loud warning naming every file that will be skipped.
 * - TEST_DATABASE_URL set but unreachable, or not on this machine → the run fails at once
 *   (instead of every test timing out one by one).
 *
 * With a server, the schema is migrated once into a template database
 * (`prisma migrate deploy`, the same migrations production uses); every test file then
 * gets its own copy of it (server/testing/pgTestDb.ts).
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertSafeTestDatabase } from "./lib/dbSafety";
import { adminClient, dropDatabase, TEMPLATE_DB, withDatabase } from "./testing/pgTestDb";

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SERVER_DIR);

/** Test files under server/ that only run with a test database. */
export function databaseTestFiles(dir = SERVER_DIR): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...databaseTestFiles(full));
    else if (
      entry.name.endsWith(".test.ts") &&
      readFileSync(full, "utf8").includes("skipIf(!TEST_DB)")
    )
      out.push(path.relative(path.dirname(SERVER_DIR), full).split(path.sep).join("/"));
  }
  return out.sort();
}

const truthy = (v: string | undefined) => !!v && v !== "0" && v.toLowerCase() !== "false";

/** What to do about the test database; exported so it can be unit-tested. */
export function testDbDecision(env: NodeJS.ProcessEnv): "check" | "fail" | "warn" {
  if (env["TEST_DATABASE_URL"]) return "check";
  return truthy(env["CI"]) || truthy(env["REQUIRE_TEST_DB"]) ? "fail" : "warn";
}

export default async function setup() {
  const decision = testDbDecision(process.env);
  if (decision !== "check") {
    const files = databaseTestFiles();
    const lines = [
      "",
      "⚠ TEST_DATABASE_URL is not set: these API test files will be SKIPPED, not passed:",
      ...files.map((f) => `    - ${f}`),
      "  Start a local PostgreSQL 17 server and run:",
      '    TEST_DATABASE_URL="postgresql://postgres:<password>@127.0.0.1:5432/postgres" npm test',
      "",
    ];
    if (decision === "fail")
      throw new Error(
        `${lines.join("\n")}\nRefusing to run: CI / REQUIRE_TEST_DB needs the database tests to run.`,
      );
    console.warn(lines.join("\n"));
    return;
  }

  // The API tests create and drop databases: never on a remote server by accident.
  assertSafeTestDatabase(process.env);
  const url = process.env["TEST_DATABASE_URL"]!;

  const admin = adminClient(url);
  try {
    await admin.connect();
    const { rows } = await admin.query<{ v: string }>("SHOW server_version_num");
    if (Number(rows[0]?.v) < 150000)
      throw new Error("PostgreSQL 15 or newer is needed (production runs Neon PostgreSQL 17).");
  } catch (err) {
    throw new Error(
      `The test database server at TEST_DATABASE_URL is not usable: ${(err as Error).message}`,
    );
  } finally {
    await admin.end().catch(() => {});
  }

  // A fresh template with the current migrations.
  await dropDatabase(TEMPLATE_DB, url);
  const create = adminClient(url);
  await create.connect();
  try {
    await create.query(`CREATE DATABASE "${TEMPLATE_DB}"`);
  } finally {
    await create.end();
  }
  const templateUrl = withDatabase(url, TEMPLATE_DB);
  // Prisma's CLI run with this Node: node_modules/.bin/prisma is a .cmd shim on Windows.
  execFileSync(
    process.execPath,
    [path.join(ROOT, "node_modules/prisma/build/index.js"), "migrate", "deploy"],
    {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: templateUrl, DIRECT_URL: templateUrl },
      stdio: "pipe",
    },
  );

  return async () => {
    // Leftovers of a crashed run, and the template.
    const sweep = adminClient(url);
    await sweep.connect();
    try {
      const { rows } = await sweep.query<{ datname: string }>(
        "SELECT datname FROM pg_database WHERE datname LIKE 'cc\\_test\\_%'",
      );
      await sweep.end();
      for (const r of rows) await dropDatabase(r.datname, url);
    } catch {
      await sweep.end().catch(() => {});
    }
  };
}
