import { googleConfig } from "./auth";
import { getCloudinaryConfig } from "./cloudinary";
import { databaseMisconfigured, getDb } from "./db";
import { getGmailConfig } from "./gmail";

export type DbStatus = "ok" | "unreachable" | "not_configured" | "misconfigured";

/** Ping the database with a short timeout. Never throws. */
export async function dbStatus(): Promise<DbStatus> {
  if (databaseMisconfigured()) return "misconfigured";
  if (!process.env["MONGODB_URI"]) return "not_configured";
  try {
    await Promise.race([
      getDb().command({ ping: 1 }),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 5000)),
    ]);
    return "ok";
  } catch {
    return "unreachable";
  }
}

/**
 * Which integrations are configured, as yes/no flags (never values). Admin-only:
 * it tells an attacker which defences (secret, mail, cron) are missing.
 */
export function configStatus() {
  return {
    authSecret: process.env["BETTER_AUTH_SECRET"] ? "explicit" : "derived",
    siteUrl: Boolean(process.env["SITE_URL"]),
    cloudinary: getCloudinaryConfig() !== null,
    gmail: getGmailConfig() !== null,
    cron: (process.env["CRON_SECRET"] ?? "").length >= 16,
    admins: (process.env["ADMIN_EMAILS"] ?? "").split(",").filter((e) => e.trim()).length,
    google: googleConfig() !== null,
  };
}
