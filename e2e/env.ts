/**
 * Settings shared by the browser tests, the servers they start and the seed step.
 * Everything runs against a throwaway database on a LOCAL PostgreSQL server: never a real one.
 */

/** The site as the browser sees it (vite preview of the build, proxying /api). */
export const BASE = "http://localhost:4173";
export const API_PORT = 3001;
export const DB_NAME = "campuscart_e2e";

/** Local PostgreSQL server (the same one the API tests use); the database is DB_NAME. */
const SERVER_URL =
  process.env["E2E_DATABASE_URL"] ??
  process.env["TEST_DATABASE_URL"] ??
  "postgresql://postgres:localdev@127.0.0.1:5432/postgres";

function withDatabase(url: string, name: string): string {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.toString();
}

/** The throwaway e2e database, and the server's maintenance database (to create it). */
export const DATABASE_URL = withDatabase(SERVER_URL, DB_NAME);
export const MAINTENANCE_URL = withDatabase(SERVER_URL, "postgres");

/** Refuses anything but a PostgreSQL server on this machine, so the tests can never touch real data. */
export function assertLocalDatabase(url: string): void {
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    // unreadable: refused below
  }
  if (!/^(?:127\.0\.0\.1|localhost|\[::1\])$/.test(host))
    throw new Error("E2E tests only run against a PostgreSQL server on localhost.");
}

/** A connection to the e2e database (local only). */
export async function e2eDb() {
  assertLocalDatabase(DATABASE_URL);
  const { default: pg } = await import("pg");
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  return client;
}

export const PASSWORD = "E2e-Password-2026";

export const ACCOUNTS = {
  admin: { email: "admin@e2e.test", name: "E2E Admin" },
  seller: { email: "seller@e2e.test", name: "Rafi Seller" },
  pendingSeller: { email: "pending@e2e.test", name: "Mitu Pending" },
  buyer: { email: "buyer@e2e.test", name: "Nadia Buyer" },
} as const;

export const STORE = { name: "Rafi's Desk Shop", pending: "Mitu's Book Corner" };
export const PRODUCT = { name: "E2E Desk Lamp", price: 650 };

/** Fake Cloudinary account: uploads and images are answered by the tests themselves. */
export const CLOUD_NAME = "e2ecloud";

/** Environment of the API server under test. */
export const apiEnv: Record<string, string> = {
  DATABASE_URL,
  API_PORT: String(API_PORT),
  SITE_URL: BASE,
  BETTER_AUTH_SECRET: "e2e-only-secret-not-used-anywhere-else-0123456789",
  CLOUDINARY_URL: `cloudinary://e2ekey:e2esecret@${CLOUD_NAME}`,
  ADMIN_EMAILS: ACCOUNTS.admin.email,
  CRON_SECRET: "e2e-cron-secret-0123456789",
  NODE_ENV: "test",
};
