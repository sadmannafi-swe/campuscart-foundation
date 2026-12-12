/**
 * Settings shared by the browser tests, the servers they start and the seed step.
 * Everything runs against a throwaway database on a LOCAL MongoDB: never a real one.
 */

/** The site as the browser sees it (vite preview of the build, proxying /api). */
export const BASE = "http://localhost:4173";
export const API_PORT = 3001;
export const DB_NAME = "campuscart_e2e";

/** Local MongoDB replica set (the same one the API tests use). */
export const MONGO_URI =
  process.env["E2E_MONGODB_URI"] ??
  process.env["TEST_MONGODB_URI"] ??
  "mongodb://127.0.0.1:27017/?replicaSet=rs0";

/** Refuses anything but a MongoDB on this machine, so the tests can never touch real data. */
export function assertLocalMongo(uri: string): void {
  const host = uri.replace(/^mongodb:\/\/(?:[^@/]*@)?/, "").split(/[/?,]/)[0] ?? "";
  if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) || uri.startsWith("mongodb+srv:"))
    throw new Error("E2E tests only run against a MongoDB on localhost.");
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
  MONGODB_URI: MONGO_URI,
  MONGODB_DB: DB_NAME,
  API_PORT: String(API_PORT),
  SITE_URL: BASE,
  BETTER_AUTH_SECRET: "e2e-only-secret-not-used-anywhere-else-0123456789",
  CLOUDINARY_URL: `cloudinary://e2ekey:e2esecret@${CLOUD_NAME}`,
  ADMIN_EMAILS: ACCOUNTS.admin.email,
  CRON_SECRET: "e2e-cron-secret-0123456789",
  NODE_ENV: "test",
};
