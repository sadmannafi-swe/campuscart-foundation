/**
 * PostgreSQL (Neon) access through Prisma.
 *
 * - One Prisma client and one `pg` pool per process. On Vercel the module is reused
 *   across warm invocations, and `attachDatabasePool` lets Fluid compute close idle
 *   connections before an instance is suspended.
 * - DATABASE_URL is Neon's *pooled* connection string (PgBouncer, "-pooler" host) for the
 *   app; DIRECT_URL is the direct one, used only by `prisma migrate` (prisma.config.ts).
 * - Preview deployments fail closed: they must use their own database and may never name
 *   the production one, so a preview built from any branch cannot touch live data.
 */
import { attachDatabasePool } from "@vercel/functions/db-connections";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { Prisma, PrismaClient } from "../generated/prisma/client";
import { pgConfig } from "./pgSession";

export { Prisma };
export type Tx = Prisma.TransactionClient;
export type Db = PrismaClient | Tx;

/** The production database's name inside the Neon project. */
export const PRODUCTION_DB_NAME = "campuscart";

export class PreviewDatabaseError extends Error {
  constructor() {
    super("Preview deployments must set DATABASE_URL to a non-production database.");
    this.name = "PreviewDatabaseError";
  }
}

/** The database name in a postgres:// URL ("" when it can't be read). Never the credentials. */
export function databaseNameOf(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  } catch {
    return "";
  }
}

/** Host name of a postgres:// URL ("" when it can't be read). Never the credentials. */
export function databaseHostOf(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** The connection string this deployment may use (see PreviewDatabaseError). */
export function databaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = (env["DATABASE_URL"] ?? "").trim();
  if (env["VERCEL_ENV"] === "preview") {
    const name = databaseNameOf(url).toLowerCase();
    if (!url || !name || name === PRODUCTION_DB_NAME) throw new PreviewDatabaseError();
  }
  if (!url) throw new Error("DATABASE_URL is not set");
  return url;
}

/** The database name this deployment uses. */
export function databaseName(env: NodeJS.ProcessEnv = process.env): string {
  return databaseNameOf(databaseUrl(env));
}

/** True when this deployment's database settings are unusable (see databaseUrl). */
export function databaseMisconfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  try {
    databaseUrl(env);
    return false;
  } catch {
    return true;
  }
}

/**
 * Pool sizing for serverless: one instance serves many concurrent requests and Neon's
 * pooler multiplexes them, so a small pool per instance is plenty and keeps the total
 * across warm instances low. Neon's pooler accepts up to 10,000 client connections, while
 * direct connections are limited by compute size (about 100 at the smallest), which is
 * why the app always uses the pooled URL.
 */
export const POOL_OPTIONS = {
  max: 5,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 10_000,
  application_name: "campuscart",
} as const;

let pool: pg.Pool | undefined;
let client: PrismaClient | undefined;

function createClient(url: string): { pool: pg.Pool; client: PrismaClient } {
  // Sessions run in UTC (pgSession.ts): the Prisma adapter misreads dates otherwise.
  const p = new pg.Pool(pgConfig<pg.PoolConfig>(url, POOL_OPTIONS));
  // A dropped idle connection must not crash the process.
  p.on("error", (err) => console.warn("[db] idle connection error:", err.message));
  const c = new PrismaClient({ adapter: new PrismaPg(p) });
  return { pool: p, client: c };
}

export function getPrisma(): PrismaClient {
  if (!client) {
    ({ pool, client } = createClient(databaseUrl()));
    attachDatabasePool(pool);
  }
  return client;
}

/** The pg pool behind the Prisma client (raw SQL for backups and the migration tool). */
export function getPool(): pg.Pool {
  getPrisma();
  return pool!;
}

/** Test helper: point the module at another database. */
export async function setPrismaForTests(url: string): Promise<PrismaClient> {
  await closePrisma();
  ({ pool, client } = createClient(url));
  return client;
}

export async function closePrisma(): Promise<void> {
  const c = client;
  const p = pool;
  client = undefined;
  pool = undefined;
  await c?.$disconnect().catch(() => {});
  await p?.end().catch(() => {});
}

// ---- Errors ----------------------------------------------------------------------------

/** A unique constraint was violated (MongoDB's duplicate-key error 11000). */
export function isUniqueViolation(err: unknown, field?: string): boolean {
  const e = err as { code?: string; meta?: { target?: unknown; driverAdapterError?: unknown } };
  if (e?.code !== "P2002") return false;
  if (!field) return true;
  return JSON.stringify(e.meta ?? {}).includes(field);
}

/** The row to update or delete does not exist. */
export const isNotFound = (err: unknown) => (err as { code?: string })?.code === "P2025";

// ---- Row ↔ document mapping ----------------------------------------------------------------
// The server keeps its MongoDB-era document types (`_id`, numbers, absent optional
// fields), so business logic and API serialisation are unchanged.

const isDecimal = (v: unknown): v is Prisma.Decimal => Prisma.Decimal.isDecimal(v);

/** Decimal → number (money is NUMERIC in PostgreSQL; the API has always sent numbers). */
export const num = (v: Prisma.Decimal | number): number => (isDecimal(v) ? v.toNumber() : v);
export const numOrNull = (v: Prisma.Decimal | number | null | undefined): number | null =>
  v === null || v === undefined ? null : num(v);

/**
 * A row as the server's document type: `id` → `_id`, Decimal → number, and the listed
 * optional fields dropped while NULL (they were absent in MongoDB documents).
 */
export function toDoc<T>(row: object, optional: readonly string[] = []): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null && optional.includes(k)) continue;
    out[k === "id" ? "_id" : k] = isDecimal(v) ? v.toNumber() : v;
  }
  return out as T;
}

/** Same, for a list of rows. */
export const toDocs = <T>(rows: object[], optional: readonly string[] = []): T[] =>
  rows.map((r) => toDoc<T>(r, optional));

/** A JSON column value for a write: null becomes SQL NULL. */
export function json(v: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return v === null || v === undefined ? Prisma.DbNull : (v as Prisma.InputJsonValue);
}

/** A document (with `_id`) as row data for a write; undefined fields are skipped. */
export function fromDoc<T extends Record<string, unknown>>(
  doc: T,
  jsonFields: readonly string[] = [],
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc)) {
    if (v === undefined) continue;
    out[k === "_id" ? "id" : k] = jsonFields.includes(k) ? json(v) : v;
  }
  return out;
}
