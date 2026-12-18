/**
 * Guards that keep local runs away from real data:
 *
 * - The local dev API refuses a remote PostgreSQL database with the production name
 *   unless ALLOW_PRODUCTION_DB=1 is set for that run.
 * - The test suite refuses a remote TEST_DATABASE_URL unless ALLOW_REMOTE_TEST_DB=1
 *   (the API tests create and drop databases).
 * - The MongoDB helpers remain for the migration and rollback tools, which read the
 *   old MongoDB database (scripts/migrate-to-postgres.ts, scripts/mongo-backup.ts).
 *
 * Vercel deployments are guarded separately: `databaseUrl()` in prisma.ts never lets a
 * preview use the production database.
 */
import { PRODUCTION_DB_NAME } from "./prisma";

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

/** Host name of a postgres:// URL (never its credentials); "" when it can't be read. */
export function postgresHost(url: string): string {
  try {
    const u = new URL(url.trim());
    if (!/^postgres(ql)?:$/i.test(u.protocol)) return "";
    return u.hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** True only when the PostgreSQL server is this machine. */
export function isLocalPostgresUrl(url: string): boolean {
  const host = postgresHost(url);
  return host !== "" && isLocalHost(host);
}

/** The database name in a postgres:// URL ("" when it can't be read). */
function postgresDatabase(url: string): string {
  try {
    return decodeURIComponent(new URL(url.trim()).pathname.replace(/^\//, ""));
  } catch {
    return "";
  }
}

/**
 * The local API server (`npm run dev`) must not write to production by accident:
 * a remote server plus the production database name needs an explicit opt-in.
 */
export function assertSafeDevDatabase(env: NodeJS.ProcessEnv = process.env): void {
  const url = env["DATABASE_URL"];
  if (!url || env["VERCEL"] || isLocalPostgresUrl(url)) return;
  if (postgresDatabase(url) !== PRODUCTION_DB_NAME || truthy(env["ALLOW_PRODUCTION_DB"])) return;
  throw new UnsafeDatabaseError(
    [
      `The local API is pointed at a remote PostgreSQL database named "${PRODUCTION_DB_NAME}" (production).`,
      "Use a local database, or a development branch/database (e.g. campuscart_dev).",
      "If you really mean to work on production data, run once with ALLOW_PRODUCTION_DB=1.",
    ].join("\n"),
  );
}

/** The API tests create and drop databases: only on this machine, unless explicitly allowed. */
export function assertSafeTestDatabase(env: NodeJS.ProcessEnv = process.env): void {
  const url = env["TEST_DATABASE_URL"];
  if (!url || isLocalPostgresUrl(url) || truthy(env["ALLOW_REMOTE_TEST_DB"])) return;
  throw new UnsafeDatabaseError(
    [
      "TEST_DATABASE_URL must point at a PostgreSQL server on this machine (localhost / 127.0.0.1),",
      "because the API tests create and drop databases.",
      "For a dedicated, disposable remote test server, set ALLOW_REMOTE_TEST_DB=1.",
    ].join("\n"),
  );
}
