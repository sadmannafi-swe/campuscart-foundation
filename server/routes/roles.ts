/**
 * Account switching (any signed-in account) and administrative roles.
 *
 *   GET  /api/account/roles            the account types this identity has, and the one in use
 *   POST /api/account/switch           switch to another of them (no new sign-in)
 *   GET  /api/account/staff/profile    the administrative profile (prefilled from the Buyer profile)
 *   PUT  /api/account/staff/profile    complete / update it
 *   POST /api/account/staff/resign     give up one's own Admin or Moderator role
 *
 *   /api/admin/roles…                  the Administrative Roles page: Admins only, never Moderators
 */
import { Router } from "express";
import { ObjectId } from "mongodb";
import { z } from "zod";
import {
  ACCOUNT_ROLES,
  checkStaffProfile,
  type RoleNotice,
  type StaffHistoryEntry,
  type StaffMember,
  type StaffProfileState,
  type StaffRoster,
  type StaffSellerList,
  type StaffSellerRow,
} from "../../shared/roles";
import { UNIVERSITIES } from "../../shared/universities";
import { col, type StaffRoleDoc } from "../lib/db";
import {
  badRequest,
  HttpError,
  loadAuth,
  me,
  parse,
  requireAdmin,
  requireUser,
  staffRoleOf,
} from "../lib/http";
import {
  accountRoles,
  assignStaffRole,
  createBuyerProfile,
  ROLE_NOTICE_KIND,
  roleNoticeId,
  searchRoleCandidates,
  removeModerator,
  resignStaffRole,
  switchAccount,
} from "../lib/staff";

export const rolesRouter = Router();
rolesRouter.use(
  [
    "/account/roles",
    "/account/switch",
    "/account/staff",
    "/account/role-notices",
    "/account/buyer-profile",
  ],
  requireUser,
);

const userKey = (id: string) => (ObjectId.isValid(id) ? new ObjectId(id) : id);

async function sessionOf(req: Parameters<typeof loadAuth>[0]) {
  const auth = await loadAuth(req);
  if (!auth) throw new HttpError(401, "Please log in to continue");
  return auth;
}

rolesRouter.get("/account/roles", async (req, res) => {
  const auth = await sessionOf(req);
  res
    .set("cache-control", "no-store")
    .json(
      await accountRoles(auth.user.id, { id: auth.sessionId, expiresAt: auth.sessionExpiresAt }),
    );
});

rolesRouter.post("/account/switch", async (req, res) => {
  const { role } = parse(z.object({ role: z.enum(ACCOUNT_ROLES) }), req.body);
  const auth = await sessionOf(req);
  res.json(
    await switchAccount(
      auth.user.id,
      { id: auth.sessionId, expiresAt: auth.sessionExpiresAt },
      role,
    ),
  );
});

// ---- Administrative profile ------------------------------------------------------------

async function requireOwnStaffRole(userId: string) {
  const role = await staffRoleOf(userId);
  if (!role) throw new HttpError(403, "You don't have an administrative role.");
  return role;
}

rolesRouter.get("/account/staff/profile", async (req, res) => {
  const u = me(req);
  const role = await requireOwnStaffRole(u.id);
  const record = await col.staffRoles().findOne({ active_key: u.id });
  const profile = record?.profile ?? null;
  if (!profile) {
    // Prefill from what the Buyer profile already holds, for the person to confirm.
    const [user, store] = await Promise.all([
      col.users().findOne({ _id: userKey(u.id) } as never) as Promise<Record<
        string,
        unknown
      > | null>,
      col.stores().findOne({ user_id: u.id }, { projection: { university_slug: 1 } }),
    ]);
    const phone = String(user?.["phone"] ?? "")
      .replace(/[\s-]/g, "")
      .replace(/^\+?88/, "");
    const out: StaffProfileState = {
      role,
      completed: !record || !!record.profile_completed_at,
      profile: {
        full_name: String(user?.["name"] ?? ""),
        phone,
        university_slug: store?.university_slug ?? "diu",
        department: String(user?.["department"] ?? ""),
        id_number: String(user?.["studentId"] ?? ""),
      },
    };
    return res.set("cache-control", "no-store").json(out);
  }
  const out: StaffProfileState = { role, completed: !!record?.profile_completed_at, profile };
  return res.set("cache-control", "no-store").json(out);
});

rolesRouter.put("/account/staff/profile", async (req, res) => {
  const u = me(req);
  const role = await requireOwnStaffRole(u.id);
  const body = parse(
    z.object({
      full_name: z.unknown(),
      phone: z.unknown(),
      university_slug: z.unknown(),
      department: z.unknown(),
      affiliation: z.unknown(),
      id_number: z.unknown(),
      confirm: z.literal(true, { message: "Confirm that your details are correct." }),
    }),
    req.body,
  );
  const check = checkStaffProfile(
    body,
    UNIVERSITIES.map((u) => u.slug),
  );
  if ("error" in check) throw badRequest(check.error);
  const now = new Date();
  const updated = await col
    .staffRoles()
    .updateOne(
      { active_key: u.id, role },
      { $set: { profile: check.value, profile_completed_at: now, updated_at: now } },
    );
  if (updated.matchedCount === 0) {
    // A role from before role history: start its record with the profile.
    const user = (await col.users().findOne({ _id: userKey(u.id) } as never, {
      projection: { email: 1 },
    })) as Record<string, unknown> | null;
    await col.staffRoles().insertOne({
      _id: crypto.randomUUID(),
      user_id: u.id,
      email: String(user?.["email"] ?? ""),
      role,
      status: "active",
      active_key: u.id,
      assigned_by: "system:before-role-history",
      assigned_at: null,
      ended_at: null,
      ended_by: null,
      end_note: null,
      profile: check.value,
      profile_completed_at: now,
      updated_at: now,
    });
  }
  const out: StaffProfileState = { role, completed: true, profile: check.value };
  res.json(out);
});

rolesRouter.post("/account/staff/resign", async (req, res) => {
  const u = me(req);
  parse(
    z.object({
      confirm: z.literal("RESIGN", { message: "Type RESIGN to confirm." }),
    }),
    req.body,
  );
  const role = await resignStaffRole(u.id);
  res.json({ ok: true, resigned: role });
});

/**
 * GET /api/account/role-notices — unread "You are now an Admin/Moderator" notices for a
 * role the account still has (shown as a popup until read or dismissed).
 */
rolesRouter.get("/account/role-notices", async (req, res) => {
  const u = me(req);
  const role = await staffRoleOf(u.id);
  if (!role) return res.set("cache-control", "no-store").json([]);
  const notes = await col
    .notifications()
    .find({ user_id: u.id, kind: ROLE_NOTICE_KIND, read_at: null })
    .sort({ created_at: -1 })
    .limit(5)
    .toArray();
  const active = await col.staffRoles().findOne({ active_key: u.id }, { projection: { _id: 1 } });
  // Only the notice of the current assignment (older ones are for an ended role).
  const out: RoleNotice[] = notes
    .filter((n) => !active || n._id === roleNoticeId(active._id))
    .slice(0, 1)
    .map((n) => ({
      id: n._id,
      role,
      title: n.title,
      body: n.body,
      created_at: n.created_at.toISOString(),
    }));
  res.set("cache-control", "no-store").json(out);
});

/** POST /api/account/role-notices/:id/read — read or dismissed: not shown again. */
rolesRouter.post("/account/role-notices/:id/read", async (req, res) => {
  await col
    .notifications()
    .updateOne(
      { _id: String(req.params["id"]), user_id: me(req).id, kind: ROLE_NOTICE_KIND, read_at: null },
      { $set: { read_at: new Date() } },
    );
  res.json({ ok: true });
});

/**
 * POST /api/account/buyer-profile — a seller-only account (made by Seller registration)
 * creates its Buyer profile. Only ever on this explicit request.
 */
rolesRouter.post("/account/buyer-profile", async (req, res) => {
  const auth = await sessionOf(req);
  await createBuyerProfile(auth.user.id);
  res.json(
    await accountRoles(auth.user.id, { id: auth.sessionId, expiresAt: auth.sessionExpiresAt }),
  );
});

// ---- Administrative Roles page (Admins only) -------------------------------------------

export const adminRolesRouter = Router();
adminRolesRouter.use(requireAdmin);

const nameOf = (u: Record<string, unknown> | undefined) => String(u?.["name"] ?? "");
const iso = (d: Date | null | undefined) => (d instanceof Date ? d.toISOString() : null);

async function usersById(ids: string[]) {
  const unique = [...new Set(ids.filter((id) => id && !id.startsWith("system:")))];
  const docs = (await col
    .users()
    .find({ _id: { $in: unique.map(userKey) } } as never, {
      projection: { name: 1, email: 1, role: 1 },
    })
    .toArray()) as Record<string, unknown>[];
  return new Map(docs.map((d) => [String(d["_id"]), d]));
}

const matches = (q: string, ...values: (string | null | undefined)[]) =>
  !q || values.some((v) => (v ?? "").toLowerCase().includes(q));

/** GET /api/admin/roles?q= — Admins, Moderators and ended roles. */
adminRolesRouter.get("/", async (req, res) => {
  const q = String(req.query["q"] ?? "")
    .trim()
    .toLowerCase()
    .slice(0, 80);
  const viewer = me(req).id;
  const staffUsers = (await col
    .users()
    .find({ role: { $in: ["admin", "moderator"] } } as never, {
      projection: { name: 1, email: 1, role: 1 },
    })
    .limit(500)
    .toArray()) as Record<string, unknown>[];
  const ids = staffUsers.map((u) => String(u["_id"]));
  const records = await col
    .staffRoles()
    .find({ active_key: { $in: ids } })
    .toArray();
  const recordBy = new Map(records.map((r) => [r.user_id, r]));
  const ended = await col
    .staffRoles()
    .find({ status: { $in: ["removed", "resigned", "replaced"] } })
    .sort({ ended_at: -1 })
    .limit(200)
    .toArray();
  const people = await usersById([
    ...records.map((r) => r.assigned_by),
    ...ended.flatMap((r) => [r.user_id, r.ended_by ?? ""]),
  ]);

  const members: StaffMember[] = staffUsers.map((u) => {
    const id = String(u["_id"]);
    const r = recordBy.get(id);
    return {
      user_id: id,
      name: nameOf(u),
      email: String(u["email"] ?? ""),
      role: u["role"] === "admin" ? "admin" : "moderator",
      assigned_at: iso(r?.assigned_at),
      assigned_by_name: r ? nameOf(people.get(r.assigned_by)) || null : null,
      status: r && !r.profile_completed_at ? "profile_pending" : "active",
      profile: r?.profile ?? null,
      is_you: id === viewer,
    };
  });
  const filtered = members.filter((m) =>
    matches(q, m.name, m.email, m.profile?.department, m.profile?.university_slug),
  );
  const byDate = (a: StaffMember, b: StaffMember) =>
    (b.assigned_at ?? "").localeCompare(a.assigned_at ?? "");
  const history: StaffHistoryEntry[] = ended
    .map((r: StaffRoleDoc) => ({
      user_id: r.user_id,
      name: nameOf(people.get(r.user_id)),
      email: r.email,
      role: r.role,
      status: r.status as StaffHistoryEntry["status"],
      assigned_at: iso(r.assigned_at),
      ended_at: iso(r.ended_at),
      ended_by_name: r.ended_by ? nameOf(people.get(r.ended_by)) || null : null,
      note: r.end_note,
    }))
    .filter((h) => matches(q, h.name, h.email));
  const out: StaffRoster = {
    admins: filtered.filter((m) => m.role === "admin").sort(byDate),
    moderators: filtered.filter((m) => m.role === "moderator").sort(byDate),
    history,
  };
  res.set("cache-control", "no-store").json(out);
});

const SELLER_PAGE = 25;

/** GET /api/admin/roles/sellers?q=&status=&page= — sellers with their store. */
adminRolesRouter.get("/sellers", async (req, res) => {
  const query = parse(
    z.object({
      q: z.string().trim().max(80).optional(),
      status: z.enum(["pending", "approved", "rejected", "suspended"]).optional(),
      page: z.coerce.number().int().min(1).max(1000).default(1),
    }),
    req.query,
  );
  const filter: Record<string, unknown> = {};
  if (query.status) filter["status"] = query.status;
  if (query.q) {
    const text = query.q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const sellers = await col
      .sellers()
      .find(
        {
          $or: [
            { full_name: { $regex: text, $options: "i" } },
            { email: { $regex: text, $options: "i" } },
          ],
        } as never,
        { projection: { _id: 1 } },
      )
      .limit(500)
      .toArray();
    filter["$or"] = [
      { name: { $regex: text, $options: "i" } },
      { seller_id: { $in: sellers.map((s) => s._id) } },
    ];
  }
  const [stores, total] = await Promise.all([
    col
      .stores()
      .find(filter as never)
      .sort({ created_at: -1 })
      .skip((query.page - 1) * SELLER_PAGE)
      .limit(SELLER_PAGE)
      .toArray(),
    col.stores().countDocuments(filter as never),
  ]);
  const sellerDocs = await col
    .sellers()
    .find({ _id: { $in: stores.map((s) => s.seller_id) } })
    .toArray();
  const sellerBy = new Map(sellerDocs.map((s) => [s._id, s]));
  const counts = await col
    .products()
    .aggregate<{ _id: string; n: number }>([
      { $match: { store_id: { $in: stores.map((s) => s._id) } } },
      { $group: { _id: "$store_id", n: { $sum: 1 } } },
    ])
    .toArray();
  const countBy = new Map(counts.map((c) => [c._id, c.n]));
  const accountEmails = await usersById(stores.map((s) => s.user_id));
  const sellers: StaffSellerRow[] = stores.map((s) => {
    const seller = sellerBy.get(s.seller_id) as Record<string, unknown> | undefined;
    return {
      user_id: s.user_id,
      seller_name: String(seller?.["full_name"] ?? nameOf(accountEmails.get(s.user_id))),
      email: String(accountEmails.get(s.user_id)?.["email"] ?? seller?.["email"] ?? ""),
      store_id: s._id,
      store_name: s.name,
      university_slug: s.university_slug,
      category: s.category_other || s.category,
      status: s.status,
      product_count: countBy.get(s._id) ?? 0,
      created_at: s.created_at.toISOString(),
      approved_at: iso(s.approved_at),
    };
  });
  const out: StaffSellerList = { sellers, total, page: query.page, page_size: SELLER_PAGE };
  res.set("cache-control", "no-store").json(out);
});

/** GET /api/admin/roles/candidates?q= — existing accounts by name or e-mail (Admins only). */
adminRolesRouter.get("/candidates", async (req, res) => {
  const { q } = parse(z.object({ q: z.string().max(80).default("") }), req.query);
  res.set("cache-control", "no-store").json(await searchRoleCandidates(q));
});

/**
 * POST /api/admin/roles { user_id | email, role } — give an existing CampusCart account
 * a role (chosen from the account search, or by its registered e-mail).
 */
adminRolesRouter.post("/", async (req, res) => {
  const body = parse(
    z
      .object({
        user_id: z.string().trim().min(1).max(64).optional(),
        email: z
          .string()
          .trim()
          .email("Enter the person's registered e-mail address.")
          .max(200)
          .optional(),
        role: z.enum(["admin", "moderator"]),
      })
      .refine((b) => !!b.user_id || !!b.email, { message: "Choose an account." }),
    req.body,
  );
  const out = await assignStaffRole(
    me(req).id,
    { userId: body.user_id, email: body.email },
    body.role,
  );
  res.status(201).json(out);
});

/** POST /api/admin/roles/:userId/remove — remove a Moderator (never an Admin). */
adminRolesRouter.post("/:userId/remove", async (req, res) => {
  const body = parse(
    z.object({
      confirm: z.literal(true, { message: "Confirm the removal." }),
      note: z.string().trim().max(200).optional(),
    }),
    req.body,
  );
  await removeModerator(me(req).id, String(req.params["userId"]), body.note || null);
  res.json({ ok: true });
});
