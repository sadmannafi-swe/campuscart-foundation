import { Router } from "express";
import { z } from "zod";
import type { Profile, UploadKind } from "../../shared/types";
import {
  assertOwnPrivateId,
  signedPrivateUrl,
  signUpload,
  withinUploadLimit,
} from "../lib/cloudinary";
import { fromNodeHeaders } from "better-auth/node";
import { getAuth, googleConfig } from "../lib/auth";
import { db, notifications as notificationRows, reviews as reviewRows, toApi } from "../lib/db";
import { isAPIError } from "better-auth/api";
import { accountDeletionBlocker } from "../lib/accountDeletion";
import { badRequest, HttpError, loadAuth, me, parse, requireUser } from "../lib/http";
import { savePersonalDetails } from "../lib/profile";

export const accountRouter = Router();
// Sign-in applies to this router's own paths only, so unknown /api paths answer 404.
accountRouter.use(["/me", "/notifications", "/uploads"], requireUser);

accountRouter.get("/me", async (req, res) => {
  const u = me(req);
  const doc = await db().user.findUnique({ where: { id: u.id } });
  const profile: Profile & { student_id: string | null } = {
    id: u.id,
    full_name: doc?.name ?? u.name ?? "",
    email: doc?.email ?? u.email,
    phone: doc?.phone ?? "",
    department: doc?.department || null,
    batch: doc?.batch || null,
    avatar_path: signedPrivateUrl(doc?.avatarId || null, 400),
    role: doc?.role ?? "user",
    student_id: doc?.studentId || null,
    buyer_profile: doc?.buyerProfile !== false,
  };
  res.json(profile);
});

/** Accounts without a password prove it's them with a sign-in this recent. */
export const DELETE_FRESH_SIGN_IN_MS = 15 * 60 * 1000;

/**
 * Delete the signed-in account. Needs the password (or, for Google-only accounts,
 * a sign-in from the last 15 minutes) and the word DELETE. Refused while the
 * account still has a store, orders in progress or an admin role. Better Auth does
 * the deletion (and calls the cleanup in lib/accountDeletion.ts first).
 */
accountRouter.post("/me/delete", async (req, res) => {
  const u = me(req);
  const body = parse(
    z.object({
      confirm: z.literal("DELETE", { message: "Type DELETE to confirm." }),
      password: z.string().max(128).optional(),
    }),
    req.body,
  );
  const blocker = await accountDeletionBlocker(u.id);
  if (blocker) throw new HttpError(409, blocker, "ACCOUNT_DELETION_BLOCKED");

  const methods = await signInMethods(u.id);
  if (methods.password && !body.password)
    throw new HttpError(400, "Enter your password to delete your account.", "PASSWORD_REQUIRED");
  if (!methods.password) {
    const auth = await loadAuth(req);
    if (!auth || Date.now() - auth.signedInAt.getTime() > DELETE_FRESH_SIGN_IN_MS)
      throw new HttpError(
        401,
        "For security, sign in again, then delete your account within 15 minutes.",
        "REAUTH_REQUIRED",
      );
  }

  try {
    const { headers } = await getAuth().api.deleteUser({
      body: methods.password ? { password: body.password } : {},
      headers: fromNodeHeaders(req.headers),
      returnHeaders: true,
    });
    // Better Auth expires the session cookies on this response.
    const cookies = headers.getSetCookie();
    if (cookies.length > 0) res.setHeader("set-cookie", cookies);
  } catch (err) {
    if (!isAPIError(err)) throw err;
    const code = String((err.body as { code?: unknown } | undefined)?.code ?? "");
    if (code === "INVALID_PASSWORD") throw new HttpError(400, "Incorrect password.", code);
    if (code === "SESSION_EXPIRED")
      throw new HttpError(401, "For security, please sign in again.", "REAUTH_REQUIRED");
    throw new HttpError(
      err.statusCode >= 400 && err.statusCode < 500 ? err.statusCode : 500,
      err.message || "Your account could not be deleted. Please try again.",
    );
  }
  res.json({ ok: true });
});

/** How this account can sign in. Google and e-mail/password resolve to the same user. */
async function signInMethods(userId: string) {
  const accounts = await db().account.findMany({
    where: { userId },
    select: { providerId: true },
  });
  const providers = new Set(accounts.map((a) => a.providerId));
  return {
    password: providers.has("credential"),
    google: providers.has("google"),
    google_available: googleConfig() !== null,
  };
}

accountRouter.get("/me/sign-in-methods", async (req, res) => {
  res.json(await signInMethods(me(req).id));
});

/**
 * Lets someone who signed up with Google add a password, so e-mail + password also
 * logs in to the same account. Only for accounts without one: changing an existing
 * password goes through the password-reset flow, which proves the old one or the inbox.
 */
accountRouter.post("/me/password", async (req, res) => {
  const u = me(req);
  const { new_password } = parse(z.object({ new_password: z.string().min(8).max(128) }), req.body);
  if ((await signInMethods(u.id)).password)
    throw badRequest("This account already has a password. Use “Forgot password” to change it.");
  await getAuth().api.setPassword({
    body: { newPassword: new_password },
    headers: fromNodeHeaders(req.headers),
  });
  res.json(await signInMethods(u.id));
});

const profilePatch = z.object({
  full_name: z.string().trim().min(2).max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  department: z.string().trim().max(60).optional(),
  batch: z.string().trim().max(20).optional(),
  avatar_id: z.string().max(300).nullable().optional(),
});

accountRouter.patch("/me", async (req, res) => {
  const u = me(req);
  const body = parse(profilePatch, req.body);
  await savePersonalDetails(u.id, {
    ...body,
    avatar_id:
      body.avatar_id === undefined || body.avatar_id === null
        ? body.avatar_id
        : await withinUploadLimit(assertOwnPrivateId(body.avatar_id, u.id, "avatar"), true),
  });
  res.json({ ok: true });
});

accountRouter.get("/me/reviews", async (req, res) => {
  const reviews = reviewRows.docs(
    await db().review.findMany({ where: { buyer_id: me(req).id }, orderBy: { created_at: "asc" } }),
  );
  res.json(reviews.map(({ author_name: _a, ...r }) => toApi(r)));
});

accountRouter.post("/uploads/sign", (req, res) => {
  const { kind } = parse(
    z.object({
      kind: z.enum([
        "product",
        "store-logo",
        "avatar",
        "student-id",
        "preowned",
        "basha",
        "payment-proof",
      ]),
    }),
    req.body,
  );
  res.json(signUpload(kind as UploadKind, me(req).id));
});

accountRouter.get("/notifications", async (req, res) => {
  const audience = req.query["audience"];
  const list = notificationRows.docs(
    await db().notification.findMany({
      where: {
        user_id: me(req).id,
        ...(audience === "buyer" || audience === "seller" ? { audience } : {}),
      },
      orderBy: { created_at: "desc" },
      take: 100,
    }),
  );
  res.json(list.map((n) => toApi(n)));
});

accountRouter.post("/notifications/read", async (req, res) => {
  // Not only UUIDs: role notices use "staff-role-<id>" (see lib/staff.ts). The query is
  // scoped to the caller's own notifications, so any id string is safe here.
  const { ids } = parse(
    z.object({ ids: z.array(z.string().trim().min(1).max(100)).max(200) }),
    req.body,
  );
  if (ids.length > 0) {
    await db().notification.updateMany({
      where: { id: { in: ids }, user_id: me(req).id, read_at: null },
      data: { read_at: new Date() },
    });
  }
  res.json({ ok: true });
});
