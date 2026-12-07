/**
 * Guards that keep local runs away from real data:
 *
 * - The local dev API refuses a remote MongoDB with the production database name
 *   unless ALLOW_PRODUCTION_DB=1 is set for that run.
 * - The test suite refuses a remote TEST_MONGODB_URI unless ALLOW_REMOTE_TEST_DB=1
 *   (the API tests create and drop databases).
 *
 * Vercel deployments are guarded separately: `databaseName()` in db.ts never lets
 * a preview use the production database.
 */
import { databaseName, PRODUCTION_DB_NAME } from "./db";

const truthy = (v: string | undefined) => v === "1" || v?.toLowerCase() === "true";

/** Host names of a MongoDB connection string (never its credentials). */
export function mongoHosts(uri: string): string[] {
  const match = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?#]*)/i.exec(uri.trim());
  if (!match) return [];
  return (match[1] ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)
    .map((h) => (h.startsWith("[") ? h.slice(0, h.indexOf("]") + 1) : h.replace(/:\d+$/, "")));
}

const LOCAL_HOSTS = new Set(["localhost", "[::1]"]);
const isLocalHost = (h: string) => LOCAL_HOSTS.has(h) || /^127(\.\d{1,3}){3}$/.test(h);

/** True only when every host is this machine (an SRV record never is). */
export function isLocalMongoUri(uri: string): boolean {
  if (/^mongodb\+srv:/i.test(uri.trim())) return false;
  const hosts = mongoHosts(uri);
  return hosts.length > 0 && hosts.every(isLocalHost);
}

export class UnsafeDatabaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeDatabaseError";
  }
}

/**
 * The local API server (`npm run dev`) must not write to production by accident:
 * a remote cluster plus the production database name needs an explicit opt-in.
 */
export function assertSafeDevDatabase(env: NodeJS.ProcessEnv = process.env): void {
  const uri = env["MONGODB_URI"];
  if (!uri || env["VERCEL"] || isLocalMongoUri(uri)) return;
  if (databaseName(env) !== PRODUCTION_DB_NAME || truthy(env["ALLOW_PRODUCTION_DB"])) return;
  throw new UnsafeDatabaseError(
    [
      `The local API is pointed at a remote MongoDB with the production database name "${PRODUCTION_DB_NAME}".`,
      "Use a local database, or set MONGODB_DB to a development database (e.g. campuscart_dev).",
      "If you really mean to work on production data, run once with ALLOW_PRODUCTION_DB=1.",
    ].join("\n"),
  );
}

/** The API tests create and drop databases: only on this machine, unless explicitly allowed. */
export function assertSafeTestDatabase(env: NodeJS.ProcessEnv = process.env): void {
  const uri = env["TEST_MONGODB_URI"];
  if (!uri || isLocalMongoUri(uri) || truthy(env["ALLOW_REMOTE_TEST_DB"])) return;
  throw new UnsafeDatabaseError(
    [
      "TEST_MONGODB_URI must point at a MongoDB on this machine (localhost / 127.0.0.1),",
      "because the API tests create and drop databases.",
      "For a dedicated, disposable remote test cluster, set ALLOW_REMOTE_TEST_DB=1.",
    ].join("\n"),
  );
}
