import type { NextFunction, Request, Response } from "express";
import { db } from "./db";
import { loadSession } from "./http";
import { logError } from "./log";

export interface WriteLimit {
  bucket: string;
  max: number;
  windowSec: number;
}

/**
 * Per-account caps on write actions, so one account (or a stolen session) can't
 * flood sellers with orders, spam chats or reports, or burn the upload quota.
 * Counted per signed-in user, never per IP: a whole campus shares one address.
 */
export function writeLimitFor(method: string, path: string): WriteLimit {
  const p = path.replace(/\/+$/, "");
  if (method === "POST" && p === "/orders") return { bucket: "checkout", max: 20, windowSec: 600 };
  if (
    method === "POST" &&
    /^\/chat\/(open|open-context|open-store|conversations\/[^/]+\/messages)$/.test(p)
  )
    return { bucket: "chat", max: 60, windowSec: 60 };
  if (method === "POST" && p === "/reports") return { bucket: "report", max: 20, windowSec: 3600 };
  // Marketplace complaints are read one by one by an admin: a tighter cap (plus a daily one).
  if (method === "POST" && p === "/complaints")
    return { bucket: "complaint", max: 5, windowSec: 3600 };
  if (
    method === "POST" &&
    ["/preowned", "/basha", "/blood/requests", "/seller/products"].includes(p)
  )
    return { bucket: "listing", max: 30, windowSec: 3600 };
  if (method === "POST" && p === "/uploads/sign")
    return { bucket: "upload", max: 60, windowSec: 600 };
  if (method === "POST" && /^\/seller\/(payments|promotions)$/.test(p))
    return { bucket: "payment", max: 20, windowSec: 3600 };
  return { bucket: "write", max: 300, windowSec: 600 };
}

const enabled = () =>
  process.env["NODE_ENV"] !== "test" || process.env["RATE_LIMIT_IN_TESTS"] === "true";

/** Fixed-window counter in the database. Returns seconds to wait, or 0 when allowed. */
export async function consume(userId: string, limit: WriteLimit, now = Date.now()) {
  const windowMs = limit.windowSec * 1000;
  const start = Math.floor(now / windowMs) * windowMs;
  // One atomic INSERT … ON CONFLICT DO UPDATE (Prisma's native upsert).
  const id = `${limit.bucket}:${userId}:${start}`;
  const doc = await db().apiRateLimit.upsert({
    where: { id },
    create: { id, count: 1, expires_at: new Date(start + windowMs) },
    update: { count: { increment: 1 } },
  });
  return (doc?.count ?? 0) > limit.max ? Math.ceil((start + windowMs - now) / 1000) : 0;
}

/** Express middleware for /api (mount after the auth handler, before the routers). */
export async function userWriteLimits(req: Request, res: Response, next: NextFunction) {
  if (!enabled() || ["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  // Admin tools and cron jobs have their own protection.
  if (/^\/(admin|cron|auth)(\/|$)/.test(req.path)) return next();
  const user = req.user ?? (await loadSession(req));
  if (!user) return next(); // the route itself answers 401
  req.user = user; // reused by requireUser: no second session lookup
  let wait = 0;
  try {
    wait = await consume(user.id, writeLimitFor(req.method, req.path));
  } catch (err) {
    // Never block real users because the counter store hiccuped.
    logError("rate-limit", err, "counter failed; allowing request:");
  }
  if (wait > 0) {
    res.set("retry-after", String(wait));
    return res
      .status(429)
      .json({ error: "You're doing that too often. Please wait a moment and try again." });
  }
  return next();
}
