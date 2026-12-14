import type { NextFunction, Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { ObjectId } from "mongodb";
import { z, ZodError, type ZodTypeAny } from "zod";
import { getAuth } from "./auth";
import { isOpenUniversity, isUniversitySlug } from "../../shared/universities";
import { col } from "./db";
import { logError } from "./log";
import type { StaffRole } from "../../shared/roles";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Machine-readable reason, returned as `code` next to `error`. */
    public code?: string,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string) => new HttpError(400, msg);
export const notFound = (msg = "Not found") => new HttpError(404, msg);
export const forbidden = (msg = "Forbidden") => new HttpError(403, msg);

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
  role?: string | null;
  image?: string | null;
  phone?: string | null;
  department?: string | null;
  batch?: string | null;
}

declare module "express-serve-static-core" {
  interface Request {
    user?: SessionUser;
    /** Set by requireStaffRole: the caller's administrative role. */
    staffRole?: StaffRole;
  }
}

export interface AuthState {
  user: SessionUser;
  /** Better Auth session id (the account type in use is kept per session). */
  sessionId: string;
  sessionExpiresAt: Date;
  /** When this sign-in happened (Better Auth never moves it on refresh). */
  signedInAt: Date;
}

/** One session lookup per request, however many middlewares ask. */
const authByRequest = new WeakMap<Request, Promise<AuthState | null>>();

export function loadAuth(req: Request): Promise<AuthState | null> {
  let pending = authByRequest.get(req);
  if (!pending) {
    // Always validate against the database (not the cookie cache), so sign-out
    // elsewhere, password resets and bans take effect immediately.
    pending = getAuth()
      .api.getSession({
        headers: fromNodeHeaders(req.headers),
        query: { disableCookieCache: true },
      })
      .then((s) =>
        s?.user
          ? {
              user: s.user as SessionUser,
              sessionId: String(s.session.id),
              sessionExpiresAt: new Date(s.session.expiresAt),
              signedInAt: new Date(s.session.createdAt),
            }
          : null,
      );
    authByRequest.set(req, pending);
  }
  return pending;
}

export async function loadSession(req: Request): Promise<SessionUser | null> {
  return (await loadAuth(req))?.user ?? null;
}

export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  if (req.user) return next();
  const user = await loadSession(req);
  if (!user) throw new HttpError(401, "Please log in to continue");
  req.user = user;
  next();
}

/** Signed-in user that is the given id's owner — use after requireUser. */
export const me = (req: Request): SessionUser => {
  if (!req.user) throw new HttpError(401, "Please log in to continue");
  return req.user;
};

export function adminEmails(): string[] {
  return (process.env["ADMIN_EMAILS"] ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Admin actions need a sign-in from the last 12 hours. Everyone else keeps the
 * normal 30-day session; a stolen or forgotten admin session stops being useful
 * for the admin console after half a day.
 */
export const ADMIN_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;

/**
 * The administrative role of an account: "admin" or "moderator" from the database
 * (never from the client), or null. E-mails listed in ADMIN_EMAILS are promoted to
 * Admin on their first visit, but only once their e-mail address is verified.
 */
export async function staffRoleOf(userId: string): Promise<StaffRole | null> {
  const _id = ObjectId.isValid(userId) ? new ObjectId(userId) : userId;
  const record = await col
    .users()
    .findOne({ _id } as never, { projection: { role: 1, email: 1, emailVerified: 1 } });
  const role = record?.["role"];
  if (role === "admin" || role === "moderator") return role;
  const email = String(record?.["email"] ?? "").toLowerCase();
  if (record?.["emailVerified"] === true && email && adminEmails().includes(email)) {
    await col.users().updateOne({ _id } as never, { $set: { role: "admin" } });
    // Role changes are always audited, including this automatic one.
    await col
      .adminAudit()
      .insertOne({
        _id: newId(),
        actor_id: "system:ADMIN_EMAILS",
        action: "user_role_admin",
        target_type: "user",
        target_id: userId,
        note: "Promoted automatically: the address is listed in ADMIN_EMAILS",
        created_at: new Date(),
      })
      .catch((err: unknown) => logError("admin-audit", err, "write failed:"));
    return "admin";
  }
  return null;
}

/**
 * An Admin or Moderator given the role on the Administrative Roles page completes an
 * administrative profile before the panel opens (roles from before that page had none).
 */
export async function staffProfileRequired(userId: string): Promise<boolean> {
  const record = await col
    .staffRoles()
    .findOne({ active_key: userId }, { projection: { profile_completed_at: 1 } });
  return !!record && !record.profile_completed_at;
}

interface StaffCheck {
  /** Roles allowed through. */
  roles: readonly StaffRole[];
  /** Also require the administrative profile (default true). */
  profile?: boolean;
}

/**
 * Middleware for the administrative panel. Checks, on every request and from the
 * database: a sign-in, an allowed role, a sign-in from the last 12 hours, and (unless
 * `profile: false`) a completed administrative profile.
 */
export function requireStaffRole({ roles, profile = true }: StaffCheck) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const auth = await loadAuth(req);
    if (!auth) throw new HttpError(401, "Please log in to continue");
    req.user = auth.user;
    const role = await staffRoleOf(auth.user.id);
    if (!role) throw forbidden("Admin access only");
    if (!roles.includes(role)) throw new HttpError(403, "Only Admins can do this.", "ADMIN_ONLY");
    if (Date.now() - auth.signedInAt.getTime() > ADMIN_SESSION_MAX_AGE_MS)
      throw new HttpError(
        401,
        "For security, please sign in again to use the admin console.",
        "ADMIN_REAUTH_REQUIRED",
      );
    if (profile && (await staffProfileRequired(auth.user.id)))
      throw new HttpError(
        403,
        "Complete your administrative profile first.",
        "STAFF_PROFILE_REQUIRED",
      );
    req.staffRole = role;
    return next();
  };
}

/** Admins only (never Moderators). */
export const requireAdmin = requireStaffRole({ roles: ["admin"] });
/** Admins and Moderators: the normal administrative panel. */
export const requireStaff = requireStaffRole({ roles: ["admin", "moderator"] });
/** Admins and Moderators, before they've completed the administrative profile. */
export const requireStaffAnyProfile = requireStaffRole({
  roles: ["admin", "moderator"],
  profile: false,
});

export function parse<T extends ZodTypeAny>(schema: T, value: unknown): z.infer<T> {
  return schema.parse(value);
}

const FIELD_LABELS: Record<string, string> = {
  student_id: "Student ID",
  logo_url: "Logo",
  contact_number: "Contact number",
  original_price: "Original price",
  product_id: "Product",
};

function fieldLabel(path: (string | number)[]): string {
  const key = [...path].reverse().find((p): p is string => typeof p === "string");
  if (!key) return "This field";
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  const words = key.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Turn the first validation issue into a sentence a user can act on, e.g.
 * "Description must be at least 10 characters." Messages written explicitly
 * in a schema (`.min(1, "Message cannot be empty")`) are passed through.
 */
export function zodMessage(err: ZodError): string {
  const issue = err.issues[0];
  if (!issue) return "Invalid input.";
  const label = fieldLabel(issue.path.filter((k): k is string | number => typeof k !== "symbol"));
  // zod's own wording starts "Too small:", "Too big:" or "Invalid ..."; anything else
  // was written in the schema and is shown as it is.
  switch (issue.code) {
    case "too_small":
      if (!/^Too small/.test(issue.message)) return issue.message;
      if (issue.origin === "string")
        return Number(issue.minimum) <= 1
          ? `${label} is required.`
          : `${label} must be at least ${issue.minimum} characters.`;
      if (issue.origin === "number") return `${label} must be at least ${issue.minimum}.`;
      return `${label} is invalid.`;
    case "too_big":
      if (!/^Too big/.test(issue.message)) return issue.message;
      if (issue.origin === "string") return `${label} must be at most ${issue.maximum} characters.`;
      if (issue.origin === "number") return `${label} must be at most ${issue.maximum}.`;
      return `${label} is invalid.`;
    case "invalid_type":
      if (!/^Invalid input/.test(issue.message)) return issue.message;
      return /received (undefined|null)$/.test(issue.message)
        ? `${label} is required.`
        : `${label} is invalid.`;
    default:
      return /^(Invalid|Required|Expected)/.test(issue.message)
        ? `${label} is invalid.`
        : issue.message;
  }
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  // An error must never be cached, even if the route had already chosen a CDN cache header.
  if (!res.headersSent) res.set("cache-control", "no-store");
  if (err instanceof HttpError)
    return res
      .status(err.status)
      .json(err.code ? { error: err.message, code: err.code } : { error: err.message });
  if (err instanceof ZodError) {
    return res.status(400).json({ error: zodMessage(err) });
  }
  if (
    err &&
    typeof err === "object" &&
    "type" in err &&
    (err as { type?: string }).type === "entity.parse.failed"
  ) {
    return res.status(400).json({ error: "Invalid JSON body" });
  }
  // Path only (no query string), and credentials redacted from the error text.
  logError("api", err, `${req.method} ${req.path}`);
  return res.status(500).json({ error: "Something went wrong. Please try again." });
}

export const newId = () => crypto.randomUUID();

/** Every buyer-facing catalogue/checkout request names its university marketplace. */
export function marketplaceParam(value: unknown): string {
  if (typeof value !== "string" || !value) throw badRequest("University marketplace is required");
  if (!isUniversitySlug(value)) throw badRequest("Unknown university marketplace");
  if (!isOpenUniversity(value)) throw badRequest("This university marketplace isn't open yet");
  return value;
}
export const uuid = z.string().uuid();

/**
 * Cache-Control for responses that are identical for every visitor (no cookies,
 * no user data). Vercel's CDN may serve the response for 30 s and keep serving it
 * for up to 60 s more while it fetches a fresh copy in the background. Browsers
 * honour stale-while-revalidate too: a copy is stale at once (max-age=0), but within
 * that 60 s window the browser may show it while refreshing it in the background.
 * Either way a visitor can see data up to ~90 s old; the app adds a `fresh` query
 * parameter right after its own changes to skip both caches. Everything else under
 * /api stays `no-store`.
 *
 * Use it ONLY on GET routes that never read the session, cookies or the
 * Authorization header, and whose output depends on nothing but the URL.
 */
export const PUBLIC_CDN_CACHE = "public, max-age=0, s-maxage=30, stale-while-revalidate=60";
/** Same, for data that only changes with a deploy. */
export const STATIC_CDN_CACHE = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";
