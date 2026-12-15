/**
 * Account types and administrative roles (shared/roles.ts).
 *
 * - Buyer: every account. Seller: the account has a store. Admin / Moderator: the
 *   user's `role` field, the single source the API checks on every request.
 * - Administrative roles given on the Administrative Roles page have a `staff_roles`
 *   record (who gave it, when, the administrative profile, and how it ended). Admins
 *   from before that page have none until their role changes.
 * - The account type a session is using is kept on the server (`session_roles`); a
 *   switch is only ever to a type the account really has.
 */
import { ObjectId } from "mongodb";
import type { ClientSession } from "mongodb";
import {
  ACCOUNT_ROLES,
  isStaffRole,
  type AccountRole,
  type AccountRoles,
  type RoleCandidate,
  type StaffRole,
} from "../../shared/roles";

export const ROLE_NOTICE_KIND = "staff_role_assigned";
export const roleNoticeId = (staffRecordId: string) => `staff-role-${staffRecordId}`;
import { col, getClient, getDb, type StaffRoleDoc } from "./db";
import { adminEmails, HttpError, newId, staffProfileRequired, staffRoleOf } from "./http";

const userKey = (id: string) => (ObjectId.isValid(id) ? new ObjectId(id) : id);

/**
 * Whether the account has a Buyer profile. Accounts created by Seller registration
 * have none (`buyerProfile: false`) until the person creates one; every other account,
 * including every account from before this field, has one.
 */
export async function hasBuyerProfile(userId: string): Promise<boolean> {
  const user = (await col
    .users()
    .findOne({ _id: userKey(userId) } as never, { projection: { buyerProfile: 1 } })) as Record<
    string,
    unknown
  > | null;
  return user?.["buyerProfile"] !== false;
}

/** Every account type an account has, Buyer first. */
export async function accountRolesOf(userId: string): Promise<AccountRole[]> {
  const [store, staff, buyer] = await Promise.all([
    col.stores().findOne({ user_id: userId }, { projection: { _id: 1 } }),
    staffRoleOf(userId),
    hasBuyerProfile(userId),
  ]);
  const roles: AccountRole[] = buyer ? ["buyer"] : [];
  if (store) roles.push("seller");
  if (staff) roles.push(staff);
  return roles;
}

/**
 * The account type a session uses: its saved choice while still allowed, else Buyer.
 *
 * The choice is kept per Better Auth session (session_roles), so it survives a refresh
 * and closing the browser for as long as the sign-in does. Better Auth extends a session
 * while it is used; the saved choice's expiry follows it here, so the database never
 * deletes the choice of a session that is still signed in (it used to expire 30 days
 * after the switch, and the session then showed Buyer again).
 */
export async function accountRoles(
  userId: string,
  session: { id: string; expiresAt?: Date },
): Promise<AccountRoles> {
  const sessionId = session.id;
  const [roles, saved] = await Promise.all([
    accountRolesOf(userId),
    col.sessionRoles().findOne({ _id: sessionId, user_id: userId }),
  ]);
  if (saved && session.expiresAt && saved.expires_at.getTime() < session.expiresAt.getTime())
    await col
      .sessionRoles()
      .updateOne({ _id: sessionId, user_id: userId }, { $set: { expires_at: session.expiresAt } });
  // Without a saved choice: Buyer, or the account's first type when it has no Buyer
  // profile (a seller-only account opens as Seller).
  const fallback: AccountRole = roles[0] ?? "buyer";
  const active = saved && roles.includes(saved.role) ? saved.role : fallback;
  const staffRole = roles.find(isStaffRole) ?? null;
  return {
    roles,
    active,
    staff: staffRole
      ? { role: staffRole, profile_required: await staffProfileRequired(userId) }
      : null,
  };
}

/**
 * Switches the session to another account type of the same identity. No new sign-in:
 * the Better Auth session stays as it is. Refused for a type the account doesn't have.
 */
export async function switchAccount(
  userId: string,
  session: { id: string; expiresAt: Date },
  role: AccountRole,
): Promise<AccountRoles> {
  if (!ACCOUNT_ROLES.includes(role)) throw new HttpError(400, "Unknown account type.");
  const roles = await accountRolesOf(userId);
  if (!roles.includes(role))
    throw new HttpError(403, "Your account doesn't have that account type.", "ROLE_NOT_ASSIGNED");
  await col.sessionRoles().updateOne(
    { _id: session.id },
    {
      $set: { user_id: userId, role, expires_at: session.expiresAt, updated_at: new Date() },
    },
    { upsert: true },
  );
  return accountRoles(userId, session);
}

/** Sessions using a role the account just lost go back to Buyer. */
async function resetSessions(userId: string, role: StaffRole, session?: ClientSession) {
  await col
    .sessionRoles()
    .updateMany(
      { user_id: userId, role },
      { $set: { role: "buyer", updated_at: new Date() } },
      session ? { session } : {},
    );
}

/**
 * Creates the Buyer profile of an account that has none (a seller-only account), only
 * when the person asks for it. Idempotent; never touches any other field.
 */
export async function createBuyerProfile(userId: string): Promise<void> {
  await col.users().updateOne(
    { _id: userKey(userId), buyerProfile: false } as never,
    {
      $set: { buyerProfile: true, updatedAt: new Date() },
    } as never,
  );
}

/** Up to this many accounts per role-assignment search. */
export const ROLE_CANDIDATES_MAX = 10;

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Existing CampusCart accounts whose name or e-mail contains the search, for the
 * Administrative Roles page (Admins only). Read-only: no account is ever created here.
 */
export async function searchRoleCandidates(raw: string): Promise<RoleCandidate[]> {
  const q = raw.trim().slice(0, 80);
  if (q.length < 2) return [];
  const rx = new RegExp(escapeRegex(q), "i");
  const users = (await col
    .users()
    .find({ $or: [{ name: rx }, { email: rx }] } as never, {
      projection: { name: 1, email: 1, role: 1, createdAt: 1, banned: 1, banExpires: 1 },
    })
    .sort({ createdAt: -1 })
    .limit(ROLE_CANDIDATES_MAX)
    .toArray()) as unknown as Record<string, unknown>[];
  const ids = users.map((u) => String(u["_id"]));
  const [accounts, stores] = await Promise.all([
    getDb()
      .collection("account")
      .find({ userId: { $in: [...ids, ...ids.map(userKey)] } } as never, {
        projection: { userId: 1, providerId: 1 },
      })
      .toArray(),
    col
      .stores()
      .find({ user_id: { $in: ids } }, { projection: { user_id: 1, name: 1 } })
      .toArray(),
  ]);
  const methods = new Map<string, Set<string>>();
  for (const a of accounts) {
    const id = String(a["userId"]);
    if (!methods.has(id)) methods.set(id, new Set());
    methods.get(id)!.add(String(a["providerId"]));
  }
  const storeName = new Map(stores.map((st) => [st.user_id, st.name]));
  return users.map((u) => {
    const id = String(u["_id"]);
    const m = methods.get(id) ?? new Set<string>();
    const role = u["role"] === "admin" || u["role"] === "moderator" ? u["role"] : null;
    return {
      id,
      name: String(u["name"] ?? ""),
      email: String(u["email"] ?? ""),
      joined_at: u["createdAt"] instanceof Date ? u["createdAt"].toISOString() : null,
      sign_in: [
        ...(m.has("credential") ? (["password"] as const) : []),
        ...(m.has("google") ? (["google"] as const) : []),
      ],
      store_name: storeName.get(id) ?? null,
      staff_role: role,
      banned: isBannedNow(u),
      eligible: m.size > 0 && !isBannedNow(u),
    };
  });
}

async function audit(
  actorId: string,
  action: string,
  targetId: string,
  note: string | null,
  session?: ClientSession,
) {
  await col.adminAudit().insertOne(
    {
      _id: newId(),
      actor_id: actorId,
      action,
      target_type: "user",
      target_id: targetId,
      note,
      created_at: new Date(),
    },
    session ? { session } : {},
  );
}

const isBannedNow = (doc: Record<string, unknown>) => {
  if (doc["banned"] !== true) return false;
  const exp = doc["banExpires"];
  return !(exp instanceof Date) || exp.getTime() > Date.now();
};

/**
 * Gives an existing CampusCart account the Admin or Moderator role, chosen by its id
 * (from the account search) or its registered e-mail address.
 *
 * Eligibility is decided inside CampusCart, with no e-mail confirmation: the account
 * must exist (no new identity is ever created), have a sign-in method of its own
 * (password or Google) and no ban, and the request must come from a signed-in Admin
 * (the route checks that). An account can never give itself a role.
 */
export async function assignStaffRole(
  actorId: string,
  target: { userId?: string | undefined; email?: string | undefined },
  role: StaffRole,
): Promise<{ user_id: string }> {
  const filter = target.userId
    ? { _id: userKey(target.userId) }
    : { email: (target.email ?? "").trim().toLowerCase() };
  const user = (await col.users().findOne(filter as never)) as Record<string, unknown> | null;
  if (!user)
    throw new HttpError(
      404,
      "No CampusCart account matches. Ask the person to register on CampusCart first.",
      "NO_BUYER_ACCOUNT",
    );
  const userId = String(user["_id"]);
  const email = String(user["email"] ?? "").toLowerCase();
  if (userId === actorId)
    throw new HttpError(403, "You can't change your own administrative role.", "SELF_ASSIGN");
  const signIn = await getDb()
    .collection("account")
    .findOne({ userId: { $in: [userKey(userId), userId] } } as never, {
      projection: { _id: 1 },
    });
  if (!signIn)
    throw new HttpError(
      400,
      "This account has no sign-in method, so it can't get administrative access.",
    );
  if (isBannedNow(user)) throw new HttpError(400, "This account is banned. Lift the ban first.");
  const current = user["role"] === "admin" || user["role"] === "moderator" ? user["role"] : null;
  if (current === role)
    throw new HttpError(
      409,
      `This account is already ${role === "admin" ? "an Admin" : "a Moderator"}.`,
    );
  if (current === "admin")
    throw new HttpError(409, "This account is an Admin. Admins can't be changed to Moderators.");

  const now = new Date();
  const session = getClient().startSession();
  try {
    await session.withTransaction(async () => {
      if (current === "moderator") {
        await col.staffRoles().updateOne(
          { active_key: userId },
          {
            $set: {
              status: "replaced",
              ended_at: now,
              ended_by: actorId,
              end_note: "Made an Admin",
              updated_at: now,
            },
            $unset: { active_key: "" },
          },
          { session },
        );
      }
      const doc: StaffRoleDoc = {
        _id: newId(),
        user_id: userId,
        email,
        role,
        status: "active",
        active_key: userId,
        assigned_by: actorId,
        assigned_at: now,
        ended_at: null,
        ended_by: null,
        end_note: null,
        profile: null,
        profile_completed_at: null,
        updated_at: now,
      };
      await col.staffRoles().insertOne(doc, { session });
      // The in-app notice: one per assignment (its id is the record's), shown as a
      // popup until the person reads or dismisses it.
      const buyer = user["buyerProfile"] !== false;
      await col.notifications().insertOne(
        {
          _id: roleNoticeId(doc._id),
          user_id: userId,
          audience: buyer ? "buyer" : "seller",
          kind: ROLE_NOTICE_KIND,
          title: `You are now ${role === "admin" ? "an Admin" : "a Moderator"} on CampusCart`,
          body: `You can switch to your ${role === "admin" ? "Admin" : "Moderator"} account from the menu at any time.`,
          order_id: null,
          read_at: null,
          created_at: now,
        },
        { session },
      );
      await col
        .users()
        .updateOne(
          { _id: userKey(userId) } as never,
          { $set: { role, updatedAt: now } },
          { session },
        );
      await audit(
        actorId,
        role === "admin" ? "staff_add_admin" : "staff_add_moderator",
        userId,
        email,
        session,
      );
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000)
      throw new HttpError(409, "This account already has an administrative role.");
    throw err;
  } finally {
    await session.endSession();
  }
  return { user_id: userId };
}

/** Ends an active role: marks its record (or writes one for a role from before records). */
async function endRole(
  userId: string,
  role: StaffRole,
  status: "removed" | "resigned",
  actorId: string,
  note: string | null,
  session: ClientSession,
) {
  const now = new Date();
  const ended = await col.staffRoles().updateOne(
    { active_key: userId },
    {
      $set: { status, ended_at: now, ended_by: actorId, end_note: note, updated_at: now },
      $unset: { active_key: "" },
    },
    { session },
  );
  if (ended.matchedCount === 0) {
    const user = (await col
      .users()
      .findOne({ _id: userKey(userId) } as never, { session })) as Record<string, unknown> | null;
    await col.staffRoles().insertOne(
      {
        _id: newId(),
        user_id: userId,
        email: String(user?.["email"] ?? ""),
        role,
        status,
        assigned_by: "system:before-role-history",
        assigned_at: null,
        ended_at: now,
        ended_by: actorId,
        end_note: note,
        profile: null,
        profile_completed_at: null,
        updated_at: now,
      },
      { session },
    );
  }
  // Only this role is taken away, and only if the account still has it.
  await col
    .users()
    .updateOne(
      { _id: userKey(userId), role } as never,
      { $set: { role: "user", updatedAt: now } },
      { session },
    );
  await resetSessions(userId, role, session);
}

/**
 * An Admin removes a Moderator. Admins can never be removed by anyone: an Admin only
 * stops being one by resigning.
 */
export async function removeModerator(actorId: string, targetId: string, note: string | null) {
  if (actorId === targetId) throw new HttpError(400, "Use “Resign” to give up your own role.");
  const role = await staffRoleOf(targetId);
  if (role === "admin")
    throw new HttpError(403, "Admins can't remove other Admins.", "ADMIN_NOT_REMOVABLE");
  if (role !== "moderator") throw new HttpError(404, "This account isn't a Moderator.");
  const session = getClient().startSession();
  try {
    await session.withTransaction(async () => {
      await endRole(targetId, "moderator", "removed", actorId, note, session);
      await audit(actorId, "staff_remove_moderator", targetId, note, session);
    });
  } finally {
    await session.endSession();
  }
}

/**
 * Gives up one's own Admin or Moderator role. The last active Admin can't resign (the
 * platform always keeps one), and neither can an address listed in ADMIN_EMAILS, which
 * would be made an Admin again on its next visit.
 */
export async function resignStaffRole(userId: string): Promise<StaffRole> {
  const role = await staffRoleOf(userId);
  if (!role) throw new HttpError(404, "You don't have an administrative role.");
  if (role === "admin") {
    const user = (await col.users().findOne({ _id: userKey(userId) } as never, {
      projection: { email: 1 },
    })) as Record<string, unknown> | null;
    const email = String(user?.["email"] ?? "").toLowerCase();
    if (email && adminEmails().includes(email))
      throw new HttpError(
        409,
        "Your address is listed in ADMIN_EMAILS, so you would become an Admin again on your next visit. Remove it from ADMIN_EMAILS (Vercel → Environment Variables) first.",
      );
  }
  const session = getClient().startSession();
  try {
    await session.withTransaction(async () => {
      if (role === "admin") {
        // Every Admin resignation writes this one document, so two Admins resigning at
        // once conflict and one retries (and then sees the other's resignation).
        await col
          .siteConfig()
          .updateOne(
            { _id: "admin_resign_lock" },
            { $inc: { seq: 1 }, $set: { updated_at: new Date() } } as never,
            { upsert: true, session },
          );
        const others = await col
          .users()
          .countDocuments({ role: "admin", _id: { $ne: userKey(userId) } } as never, { session });
        if (others === 0)
          throw new HttpError(
            409,
            "You're the only Admin. Add another Admin first, so CampusCart always has one.",
            "LAST_ADMIN",
          );
      }
      await endRole(userId, role, "resigned", userId, null, session);
      await audit(
        userId,
        role === "admin" ? "staff_resign_admin" : "staff_resign_moderator",
        userId,
        null,
        session,
      );
    });
  } finally {
    await session.endSession();
  }
  return role;
}
