import { Router } from "express";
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
import type { Prisma } from "../generated/prisma/client";
import { db } from "../lib/db";
import { escapeLike } from "../lib/modules";
import { adminEmails, badRequest, HttpError, me, notFound, parse, requireAdmin } from "../lib/http";
import { assignStaffRole, removeModerator } from "../lib/staff";

/**
 * User management for admins: search, ban / unban and role changes. Better Auth's
 * own /api/auth/admin/* endpoints stay closed (app.ts); every change here is
 * checked against the rules below and written to the admin audit log.
 */
export const adminUsersRouter = Router();
// Users is Admin-only: Moderators get 403 on every endpoint here.
adminUsersRouter.use(requireAdmin);

export const USERS_PAGE_SIZE = 25;
/** Better Auth account ids are 24 hex characters (ObjectId-shaped, kept from MongoDB). */
const AUTH_ID_RE = /^[0-9a-f]{24}$/i;
const authContext = () => getAuth().$context;

/** Only what the admin list needs: never the student ID, avatar id or password. */
const LIST_SELECT = {
  id: true,
  name: true,
  email: true,
  emailVerified: true,
  role: true,
  banned: true,
  banReason: true,
  banExpires: true,
  createdAt: true,
} as const satisfies Prisma.UserSelect;
type ListedUser = Prisma.UserGetPayload<{ select: typeof LIST_SELECT }>;

const staffRoleIn = (d: Pick<ListedUser, "role">): "admin" | "moderator" | null =>
  d.role === "admin" || d.role === "moderator" ? d.role : null;

const isBannedNow = (d: Pick<ListedUser, "banned" | "banExpires">) => {
  if (d.banned !== true) return false;
  const until = d.banExpires;
  return !(until instanceof Date && until.getTime() <= Date.now());
};

type StoreRef = { id: string; name: string; status: StoreStatus };

/** The store (if any) of each user, by user id. */
async function storesByUser(userIds: string[]): Promise<Map<string, StoreRef>> {
  const sellers = await db().seller.findMany({
    where: { user_id: { in: userIds } },
    select: { id: true, user_id: true },
  });
  const stores = await db().store.findMany({
    where: { seller_id: { in: sellers.map((s) => s.id) } },
    select: { id: true, seller_id: true, name: true, status: true },
  });
  const userBySeller = new Map(sellers.map((s) => [s.id, s.user_id]));
  const out = new Map<string, StoreRef>();
  for (const s of stores) {
    const uid = userBySeller.get(s.seller_id);
    if (uid) out.set(uid, { id: s.id, name: s.name, status: s.status as StoreStatus });
  }
  return out;
}

function toRow(d: ListedUser, stores: Map<string, StoreRef>): AdminUserRow {
  const id = d.id;
  const email = d.email ?? "";
  const banned = isBannedNow(d);
  const until = d.banExpires;
  return {
    id,
    name: d.name ?? "",
    email,
    email_verified: d.emailVerified === true,
    role: staffRoleIn(d) ?? "user",
    banned,
    ban_reason: banned ? d.banReason || null : null,
    ban_expires: banned && until instanceof Date ? until.toISOString() : null,
    created_at: d.createdAt instanceof Date ? d.createdAt.toISOString() : null,
    store: stores.get(id) ?? null,
    admin_by_config: email !== "" && adminEmails().includes(email.toLowerCase()),
  };
}

async function findUser(id: string) {
  const doc = await db().user.findUnique({
    where: { id },
    select: { ...LIST_SELECT, phone: true, department: true, batch: true },
  });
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
      role: z.enum(["admin", "moderator", "user"]).optional(),
      status: z.enum(["active", "banned"]).optional(),
      page: z.coerce.number().int().min(1).max(10_000).default(1),
    }),
    req.query,
  );
  const now = new Date();
  const and: Prisma.UserWhereInput[] = [];
  if (query.q) {
    const like = { contains: escapeLike(query.q), mode: "insensitive" as const };
    const or: Prisma.UserWhereInput[] = [{ name: like }, { email: like }];
    if (AUTH_ID_RE.test(query.q)) or.push({ id: query.q.toLowerCase() });
    and.push({ OR: or });
  }
  if (query.role === "admin") and.push({ role: "admin" });
  if (query.role === "moderator") and.push({ role: "moderator" });
  if (query.role === "user")
    and.push({ OR: [{ role: null }, { role: { notIn: ["admin", "moderator"] } }] });
  if (query.status === "banned")
    and.push({ banned: true, OR: [{ banExpires: null }, { banExpires: { gt: now } }] });
  if (query.status === "active")
    and.push({
      OR: [{ banned: null }, { banned: { not: true } }, { banExpires: { lte: now } }],
    });
  const filter: Prisma.UserWhereInput = and.length ? { AND: and } : {};

  const [docs, total] = await Promise.all([
    db().user.findMany({
      where: filter,
      select: LIST_SELECT,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * USERS_PAGE_SIZE,
      take: USERS_PAGE_SIZE,
    }),
    db().user.count({ where: filter }),
  ]);
  const stores = await storesByUser(docs.map((d) => d.id));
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
    db().order.groupBy({ by: ["status"], where: { buyer_id: id }, _count: { _all: true } }),
    ctx.internalAdapter.listSessions(id),
    auditFor("user", id),
  ]);
  const orders = { confirmed: 0, delivered: 0, cancelled: 0 };
  for (const c of orderCounts) orders[normalizeOrderStatus(c.status)] += c._count._all;
  const out: AdminUserDetail = {
    ...toRow(doc, stores),
    phone: doc.phone ?? "",
    department: doc.department ?? "",
    batch: doc.batch ?? "",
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
  if (staffRoleIn(doc))
    throw new HttpError(409, "Admins and Moderators can't be banned. Their role has to end first.");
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
  if (doc.banned !== true) return res.json(toRow(doc, await storesByUser([id])));
  const ctx = await authContext();
  await ctx.internalAdapter.updateUser(id, { banned: false, banReason: null, banExpires: null });
  await logAdmin(req, "user_unban", "user", id);
  return res.json(await rowFor(id));
});

/**
 * Legacy role switch on the Users page, now routed through the Administrative Roles
 * rules: making someone an Admin attaches the role to their existing account (with the
 * same checks as the roles page), "user" can only take the Moderator role away, and
 * no Admin can ever remove another Admin (an Admin stops being one only by resigning).
 */
adminUsersRouter.post("/:id/role", async (req, res) => {
  const id = String(req.params["id"]);
  const { role } = parse(z.object({ role: z.enum(["admin", "moderator", "user"]) }), req.body);
  if (id === me(req).id) throw badRequest("You can't change your own role.");
  const doc = await findUser(id);
  const current = staffRoleIn(doc);
  if (current === role || (role === "user" && !current))
    return res.json(toRow(doc, await storesByUser([id])));

  if (role === "user") {
    if (current === "admin")
      throw new HttpError(
        403,
        "Admins can't remove other Admins. An Admin stops being one only by resigning.",
        "ADMIN_NOT_REMOVABLE",
      );
    await removeModerator(me(req).id, id, null);
  } else {
    await assignStaffRole(me(req).id, { userId: id }, role);
  }
  return res.json(await rowFor(id));
});
