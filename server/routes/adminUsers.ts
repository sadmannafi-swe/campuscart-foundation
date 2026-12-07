import { Router } from "express";
import { ObjectId, type Document } from "mongodb";
import { z } from "zod";
import {
  BAN_DURATIONS_DAYS,
  normalizeOrderStatus,
  type AdminUserDetail,
  type AdminUserList,
  type AdminUserRow,
  type StoreStatus,
} from "../../shared/types";
import { getAuth } from "../lib/auth";
import { auditFor, logAdmin } from "../lib/adminAudit";
import { col } from "../lib/db";
import { adminEmails, badRequest, HttpError, me, notFound, parse, requireAdmin } from "../lib/http";

/**
 * User management for admins: search, ban / unban and role changes. Better Auth's
 * own /api/auth/admin/* endpoints stay closed (app.ts); every change here is
 * checked against the rules below and written to the admin audit log.
 */
export const adminUsersRouter = Router();
adminUsersRouter.use(requireAdmin);

export const USERS_PAGE_SIZE = 25;
const userKey = (id: string) => (ObjectId.isValid(id) ? new ObjectId(id) : id);
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const authContext = () => getAuth().$context;

/** Only what the admin list needs: never the student ID, avatar id or password. */
const LIST_PROJECTION = {
  name: 1,
  email: 1,
  emailVerified: 1,
  role: 1,
  banned: 1,
  banReason: 1,
  banExpires: 1,
  createdAt: 1,
} as const;

const isBannedNow = (d: Document) => {
  if (d["banned"] !== true) return false;
  const until = d["banExpires"];
  return !(until instanceof Date && until.getTime() <= Date.now());
};

type StoreRef = { id: string; name: string; status: StoreStatus };

/** The store (if any) of each user, by user id. */
async function storesByUser(userIds: string[]): Promise<Map<string, StoreRef>> {
  const sellers = await col
    .sellers()
    .find({ user_id: { $in: userIds } }, { projection: { user_id: 1 } })
    .toArray();
  const stores = await col
    .stores()
    .find(
      { seller_id: { $in: sellers.map((s) => s._id) } },
      { projection: { seller_id: 1, name: 1, status: 1 } },
    )
    .toArray();
  const userBySeller = new Map(sellers.map((s) => [s._id, s.user_id]));
  const out = new Map<string, StoreRef>();
  for (const s of stores) {
    const uid = userBySeller.get(s.seller_id);
    if (uid) out.set(uid, { id: s._id, name: s.name, status: s.status });
  }
  return out;
}

function toRow(d: Document, stores: Map<string, StoreRef>): AdminUserRow {
  const id = String(d["_id"]);
  const email = String(d["email"] ?? "");
  const banned = isBannedNow(d);
  const until = d["banExpires"];
  return {
    id,
    name: String(d["name"] ?? ""),
    email,
    email_verified: d["emailVerified"] === true,
    role: d["role"] === "admin" ? "admin" : "user",
    banned,
    ban_reason: banned ? String(d["banReason"] ?? "") || null : null,
    ban_expires: banned && until instanceof Date ? until.toISOString() : null,
    created_at: d["createdAt"] instanceof Date ? d["createdAt"].toISOString() : null,
    store: stores.get(id) ?? null,
    admin_by_config: email !== "" && adminEmails().includes(email.toLowerCase()),
  };
}

async function findUser(id: string): Promise<Document> {
  const doc = await col.users().findOne({ _id: userKey(id) } as never);
  if (!doc) throw notFound("User not found");
  return doc;
}

async function rowFor(id: string): Promise<AdminUserRow> {
  const doc = await findUser(id);
  return toRow(doc, await storesByUser([id]));
}

/** GET /api/admin/users?q=&role=&status=&page= — newest first, 25 per page. */
adminUsersRouter.get("/", async (req, res) => {
  const query = parse(
    z.object({
      q: z.string().trim().max(100).optional(),
      role: z.enum(["admin", "user"]).optional(),
      status: z.enum(["active", "banned"]).optional(),
      page: z.coerce.number().int().min(1).max(10_000).default(1),
    }),
    req.query,
  );
  const now = new Date();
  const and: Document[] = [];
  if (query.q) {
    const rx = { $regex: escapeRegex(query.q), $options: "i" };
    const or: Document[] = [{ name: rx }, { email: rx }];
    if (ObjectId.isValid(query.q)) or.push({ _id: new ObjectId(query.q) });
    and.push({ $or: or });
  }
  if (query.role === "admin") and.push({ role: "admin" });
  if (query.role === "user") and.push({ role: { $ne: "admin" } });
  if (query.status === "banned")
    and.push({
      banned: true,
      $or: [{ banExpires: null }, { banExpires: { $exists: false } }, { banExpires: { $gt: now } }],
    });
  if (query.status === "active")
    and.push({ $or: [{ banned: { $ne: true } }, { banExpires: { $lte: now } }] });
  const filter = and.length ? { $and: and } : {};

  const [docs, total] = await Promise.all([
    col
      .users()
      .find(filter, { projection: LIST_PROJECTION })
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * USERS_PAGE_SIZE)
      .limit(USERS_PAGE_SIZE)
      .toArray(),
    col.users().countDocuments(filter),
  ]);
  const stores = await storesByUser(docs.map((d) => String(d["_id"])));
  const out: AdminUserList = {
    users: docs.map((d) => toRow(d, stores)),
    total,
    page: query.page,
    page_size: USERS_PAGE_SIZE,
  };
  res.set("cache-control", "no-store").json(out);
});

/** One account: contact details, buyer order counts, active sessions and admin history. */
adminUsersRouter.get("/:id", async (req, res) => {
  const id = String(req.params["id"]);
  const doc = await findUser(id);
  const ctx = await authContext();
  const [stores, orderCounts, sessions, audit] = await Promise.all([
    storesByUser([id]),
    col
      .orders()
      .aggregate<{ _id: string; n: number }>([
        { $match: { buyer_id: id } },
        { $group: { _id: "$status", n: { $sum: 1 } } },
      ])
      .toArray(),
    ctx.internalAdapter.listSessions(id),
    auditFor("user", id),
  ]);
  const orders = { confirmed: 0, delivered: 0, cancelled: 0 };
  for (const c of orderCounts) orders[normalizeOrderStatus(c._id)] += c.n;
  const out: AdminUserDetail = {
    ...toRow(doc, stores),
    phone: String(doc["phone"] ?? ""),
    department: String(doc["department"] ?? ""),
    batch: String(doc["batch"] ?? ""),
    orders,
    active_sessions: sessions.filter((s) => new Date(s.expiresAt).getTime() > Date.now()).length,
    audit,
  };
  res.set("cache-control", "no-store").json(out);
});

/**
 * Ban an account: it can't sign in (Better Auth refuses new sessions for banned
 * users) and every session it has is ended now. Admins must be demoted first.
 */
adminUsersRouter.post("/:id/ban", async (req, res) => {
  const id = String(req.params["id"]);
  const body = parse(
    z.object({
      reason: z.string().trim().min(5).max(300),
      duration_days: z
        .number()
        .int()
        .refine((n) => (BAN_DURATIONS_DAYS as readonly number[]).includes(n), "Invalid duration")
        .nullable()
        .default(null),
    }),
    req.body,
  );
  if (id === me(req).id) throw badRequest("You can't ban your own account.");
  const doc = await findUser(id);
  if (doc["role"] === "admin")
    throw new HttpError(409, "Admins can't be banned. Remove the admin role first.");
  const banExpires = body.duration_days
    ? new Date(Date.now() + body.duration_days * 24 * 60 * 60 * 1000)
    : null;
  const ctx = await authContext();
  await ctx.internalAdapter.updateUser(id, {
    banned: true,
    banReason: body.reason,
    banExpires,
  });
  await ctx.internalAdapter.deleteUserSessions(id);
  await logAdmin(
    req,
    "user_ban",
    "user",
    id,
    `${body.duration_days ? `${body.duration_days} day(s)` : "until lifted"}: ${body.reason}`,
  );
  res.json(await rowFor(id));
});

adminUsersRouter.post("/:id/unban", async (req, res) => {
  const id = String(req.params["id"]);
  const doc = await findUser(id);
  if (doc["banned"] !== true) return res.json(toRow(doc, await storesByUser([id])));
  const ctx = await authContext();
  await ctx.internalAdapter.updateUser(id, { banned: false, banReason: null, banExpires: null });
  await logAdmin(req, "user_unban", "user", id);
  return res.json(await rowFor(id));
});

/**
 * Make an account an admin, or remove the role. Never your own role (no accidental
 * lock-out); new admins need a confirmed e-mail and no ban; an address listed in
 * ADMIN_EMAILS would be promoted again on its next visit, so it's refused here.
 */
adminUsersRouter.post("/:id/role", async (req, res) => {
  const id = String(req.params["id"]);
  const { role } = parse(z.object({ role: z.enum(["admin", "user"]) }), req.body);
  if (id === me(req).id) throw badRequest("You can't change your own role.");
  const doc = await findUser(id);
  const current = doc["role"] === "admin" ? "admin" : "user";
  if (current === role) return res.json(toRow(doc, await storesByUser([id])));

  if (role === "admin") {
    if (doc["emailVerified"] !== true)
      throw badRequest("Only accounts with a confirmed e-mail address can become admins.");
    if (isBannedNow(doc)) throw badRequest("Lift the ban before making this account an admin.");
  } else {
    const email = String(doc["email"] ?? "").toLowerCase();
    if (email && adminEmails().includes(email))
      throw new HttpError(
        409,
        "This address is listed in ADMIN_EMAILS, so it would become an admin again on its next visit. Remove it from ADMIN_EMAILS (Vercel → Environment Variables) first.",
      );
    const others = await col.users().countDocuments({ role: "admin", _id: { $ne: doc["_id"] } });
    if (others === 0) throw new HttpError(409, "CampusCart needs at least one admin.");
  }

  const ctx = await authContext();
  await ctx.internalAdapter.updateUser(id, { role });
  await logAdmin(req, role === "admin" ? "user_role_admin" : "user_role_user", "user", id);
  return res.json(await rowFor(id));
});
