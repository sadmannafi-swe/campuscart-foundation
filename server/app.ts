import express, { type NextFunction, type Request, type Response } from "express";
import { toNodeHandler } from "better-auth/node";
import { createHash, timingSafeEqual } from "node:crypto";
import { getAuth, googleConfig, trustedOrigins } from "./lib/auth";
import { reportConfigIssues } from "./lib/config";
import { databaseMisconfigured, ensureDatabase, purgeExpiredRows, sessionTimeZone } from "./lib/db";
import { isUtcTimeZone } from "./lib/pgSession";
import { dbStatus } from "./lib/health";
import { isMailConfigured } from "./lib/mailer";
import { userWriteLimits } from "./lib/userRateLimit";
import { errorHandler, STATIC_CDN_CACHE } from "./lib/http";
import { UNIVERSITIES } from "../shared/universities";
import { processEmailOutbox } from "./lib/outbox";
import { accountRouter } from "./routes/account";
import { adminAccessRouter, adminRouter } from "./routes/admin";
import { adminUsersRouter } from "./routes/adminUsers";
import { adminProductsRouter } from "./routes/adminProducts";
import { adminComplaintsRouter } from "./routes/adminComplaints";
import { adminRefundsRouter } from "./routes/adminRefunds";
import { adminOrderPaymentsRouter } from "./routes/adminOrderPayments";
import { complaintsRouter } from "./routes/complaints";
import { chatRouter } from "./routes/chat";
import { ordersRouter } from "./routes/orders";
import { publicRouter } from "./routes/public";
import { sellerRouter } from "./routes/seller";
import { preownedRouter } from "./routes/preowned";
import { bloodRouter } from "./routes/blood";
import { bashaRouter } from "./routes/basha";
import { reportsRouter } from "./routes/reports";
import { searchRouter } from "./routes/search";
import { adminPaymentsRouter, sellerPaymentsRouter } from "./routes/payments";
import { followsRouter } from "./routes/follows";
import { adminRolesRouter, rolesRouter } from "./routes/roles";
import { sitemap, sitemapPart } from "./routes/sitemap";
import { seoPagesRouter } from "./routes/seoPages";
import { runBillingSweep } from "./lib/billing";
import { logError } from "./lib/log";

/**
 * Better Auth endpoints that are closed over HTTP, in any spelling (case, repeated
 * slashes, dot segments, percent-encoding): its admin API, and account deletion
 * (which goes through POST /api/me/delete and its safety checks instead).
 */
export function isBlockedAuthPath(path: string): boolean {
  let decoded = path;
  try {
    for (let i = 0; i < 3 && /%[0-9a-f]{2}/i.test(decoded); i++)
      decoded = decodeURIComponent(decoded);
  } catch {
    return true; // malformed encoding: refuse rather than guess
  }
  return /^\/api\/auth\/(admin|delete-user)(\/|$)/i.test(
    decoded.replace(/\/{2,}/g, "/").replace(/\/\.(?=\/|$)/g, ""),
  );
}

function cronAuthorized(req: Request): boolean {
  const secret = process.env["CRON_SECRET"];
  if (!secret || secret.length < 16) return false;
  const token = /^Bearer ([^\s,]+)$/.exec(req.headers.authorization ?? "")?.[1];
  if (!token) return false;
  const digest = (v: string) => createHash("sha256").update(v, "utf8").digest();
  return timingSafeEqual(digest(token), digest(secret));
}

export function createApp() {
  // Logs misconfigured environment variables once per instance; never blocks the API.
  reportConfigIssues();
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", true);

  app.use((_req, res, next) => {
    res.set("x-content-type-options", "nosniff");
    res.set("referrer-policy", "strict-origin-when-cross-origin");
    next();
  });

  // Public liveness check: only whether the API can reach its database.
  // Configuration details are admin-only (GET /api/admin/health).
  // Server-Timing reports the database round trip (SELECT 1) as seen by the function.
  app.get("/api/health", async (_req, res) => {
    const started = performance.now();
    const db = await dbStatus();
    const dur = (performance.now() - started).toFixed(1);
    res
      .set("cache-control", "no-store")
      .set("server-timing", `db;dur=${dur}`)
      .json({ ok: db === "ok", db });
  });

  // Which sign-in methods the login pages should offer.
  app.get("/api/auth-providers", (_req, res) => {
    res.set("cache-control", "no-store").json({ google: googleConfig() !== null });
  });

  // Static data — no database needed.
  app.get("/api/universities", (_req, res) => {
    res.set("cache-control", STATIC_CDN_CACHE).json(UNIVERSITIES);
  });

  const requireDatabase = async (_req: Request, res: Response, next: NextFunction) => {
    if (!process.env["DATABASE_URL"]) {
      return res.status(503).json({ error: "Service is not configured yet (database missing)." });
    }
    if (databaseMisconfigured()) {
      return res.status(503).json({ error: "Preview database not configured." });
    }
    // Set-up and housekeeping (reference data once per process; expired rate-limit and
    // account-type rows at most every 10 minutes): if they fail, the request must still
    // be served, never answered with a 500.
    try {
      await ensureDatabase();
      await purgeExpiredRows();
    } catch (err) {
      logError("db", err, "database set-up failed; serving the request anyway:");
    }
    // A session outside UTC would shift every date read back (session expiry included):
    // refuse rather than serve wrong times. If the check itself fails, serve as usual.
    const tz = await sessionTimeZone().catch(() => null);
    if (tz !== null && !isUtcTimeZone(tz)) {
      logError("db", new Error(`database session time zone is ${tz}, not UTC`));
      return res.status(503).json({ error: "Service temporarily unavailable." });
    }
    return next();
  };
  app.use("/api", requireDatabase);

  // For search engines: the public pages, from the database (server/routes/sitemap.ts).
  app.get("/sitemap.xml", requireDatabase, sitemap);
  app.get("/sitemap-:n.xml", requireDatabase, sitemapPart);
  // Listing and store pages with their own head tags and status (server/routes/seoPages.ts).
  // Without a usable database they are served as the plain app, never as an error.
  app.use(seoPagesRouter);

  // Better Auth must see the raw body, so it is mounted before express.json().
  // Without e-mail there is no way to deliver a reset link. Say so plainly (for any
  // address, before any account lookup) instead of claiming a link was sent.
  app.post("/api/auth/request-password-reset", (_req, res, next) => {
    if (isMailConfigured()) return next();
    return res.status(503).json({
      code: "PASSWORD_RESET_UNAVAILABLE",
      message:
        "Password reset by e-mail isn't available yet. Please contact CampusCart support to recover your account.",
    });
  });
  // Better Auth's own admin endpoints (impersonation, role changes, bans, user
  // removal) are closed: the console doesn't use them, and admin actions go through
  // /api/admin, where they are audited and need a recent sign-in. Server code can
  // still call auth.api.* directly. The check normalises case, repeated slashes and
  // percent-encoding so no spelling of the path slips through.
  app.all("/api/auth/*splat", (req, res) => {
    if (isBlockedAuthPath(req.path)) return res.status(404).json({ error: "Not found" });
    return toNodeHandler(getAuth())(req, res);
  });

  app.use(express.json({ limit: "200kb" }));

  // CSRF defence in depth (cookies are also SameSite=Lax): browsers always send
  // Origin on cross-site mutations, so reject any that isn't ours.
  app.use("/api", (req: Request, res: Response, next: NextFunction) => {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
    const origin = req.headers.origin;
    if (origin && !trustedOrigins().includes(origin)) {
      return res.status(403).json({ error: "Cross-site request blocked" });
    }
    return next();
  });
  app.use("/api", (_req, res, next) => {
    res.set("cache-control", "no-store");
    next();
  });
  app.use("/api", userWriteLimits);

  const cron = async (req: Request, res: Response) => {
    if (!cronAuthorized(req)) return res.status(401).json({ error: "Unauthorized" });
    return res.json(await processEmailOutbox({ limit: 50 }));
  };
  app.get("/api/cron/order-emails", cron);
  app.post("/api/cron/order-emails", cron);
  // Daily: invoice closed months, unpublish stores with overdue fees, end promotions.
  const billingCron = async (req: Request, res: Response) => {
    if (!cronAuthorized(req)) return res.status(401).json({ error: "Unauthorized" });
    return res.json(await runBillingSweep(new Date(), { force: true }));
  };
  app.get("/api/cron/billing", billingCron);
  app.post("/api/cron/billing", billingCron);

  app.use("/api", publicRouter);
  app.use("/api", followsRouter);
  // Campus modules: public reads, owner-only writes. Mounted before the routers
  // that require a login for every request they see.
  app.use("/api", searchRouter);
  app.use("/api", preownedRouter);
  app.use("/api", bloodRouter);
  app.use("/api", bashaRouter);
  app.use("/api", reportsRouter);
  app.use("/api", complaintsRouter);
  app.use("/api/admin/access", adminAccessRouter);
  app.use("/api/admin/roles", adminRolesRouter);
  app.use("/api/admin/payments", adminPaymentsRouter);
  app.use("/api/admin/order-payments", adminOrderPaymentsRouter);
  app.use("/api/admin/users", adminUsersRouter);
  app.use("/api/admin/products", adminProductsRouter);
  app.use("/api/admin/complaints", adminComplaintsRouter);
  // Only /api/admin/orders/:id/refunds; the order list itself is in adminRouter.
  app.use("/api/admin/orders", adminRefundsRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/seller", sellerPaymentsRouter);
  app.use("/api/seller", sellerRouter);
  app.use("/api", ordersRouter);
  app.use("/api", chatRouter);
  app.use("/api", rolesRouter);
  app.use("/api", accountRouter);

  app.use("/api", (_req, res) => res.status(404).json({ error: "Not found" }));
  app.use(errorHandler);
  return app;
}
