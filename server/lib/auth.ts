import { createHash, randomBytes } from "node:crypto";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { admin } from "better-auth/plugins";
import { renderPasswordResetEmail, renderVerifyEmail } from "../../shared/email/authEmails";
import { getPrisma } from "./prisma";
import { accountDeletionBlocker, scrubUserData } from "./accountDeletion";
import { loginGuardAfter, loginGuardBefore } from "./loginGuard";
import { isMailConfigured, sendMail, siteUrl } from "./mailer";
import { signUpPasswordProblem } from "../../shared/accountForms";

export function trustedOrigins(): string[] {
  const list = [siteUrl()];
  if (process.env["VERCEL_URL"]) list.push(`https://${process.env["VERCEL_URL"]}`);
  if (process.env["VERCEL_BRANCH_URL"]) list.push(`https://${process.env["VERCEL_BRANCH_URL"]}`);
  for (const extra of (process.env["TRUSTED_ORIGINS"] ?? "").split(","))
    if (extra.trim()) list.push(extra.trim());
  if (process.env["NODE_ENV"] !== "production")
    list.push("http://localhost:5173", "http://localhost:3000");
  return [...new Set(list)];
}

/**
 * BETTER_AUTH_SECRET if set; otherwise derived from the (private) MongoDB URI, as every
 * earlier release did, so a deployment that never set BETTER_AUTH_SECRET keeps its
 * sessions. Changing the secret signs everyone out (passwords keep working): set
 * BETTER_AUTH_SECRET before MONGODB_URI is ever removed.
 */
function authSecret(): string {
  const explicit = process.env["BETTER_AUTH_SECRET"]?.trim();
  if (explicit) return explicit;
  const uri = process.env["MONGODB_URI"];
  if (uri) return createHash("sha256").update(`campuscart-auth:${uri}`).digest("base64url");
  // A deployed site never signs sessions with a public, well-known value.
  if (process.env["VERCEL_ENV"] === "production" || process.env["VERCEL_ENV"] === "preview")
    throw new Error(
      "BETTER_AUTH_SECRET is not set (and there is no MONGODB_URI to derive it from)",
    );
  return "dev-only-secret-change-me-dev-only-secret";
}

/** Google sign-in is on only when both OAuth credentials are set (Vercel → Environment Variables). */
export function googleConfig(): { clientId: string; clientSecret: string } | null {
  const clientId = process.env["GOOGLE_CLIENT_ID"]?.trim();
  const clientSecret = process.env["GOOGLE_CLIENT_SECRET"]?.trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

/**
 * New Better Auth ids look like the existing ones (24 hex characters, like the MongoDB
 * ObjectIds every current account has): 4 bytes of time, then 8 random bytes.
 */
export function newAuthId(): string {
  const time = Buffer.alloc(4);
  time.writeUInt32BE(Math.floor(Date.now() / 1000));
  return time.toString("hex") + randomBytes(8).toString("hex");
}

function createAuth() {
  const secret = authSecret();
  // Only demand e-mail verification when we can actually send the e-mail.
  const verify = process.env["REQUIRE_EMAIL_VERIFICATION"] === "true" && isMailConfigured();

  return betterAuth({
    appName: "CampusCart",
    baseURL: siteUrl(),
    basePath: "/api/auth",
    secret,
    trustedOrigins: trustedOrigins(),
    database: prismaAdapter(getPrisma(), { provider: "postgresql" }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      requireEmailVerification: verify,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendMail(user.email, renderPasswordResetEmail(url));
      },
    },
    // "Continue with Google". Google confirms the e-mail address, so the account is
    // created verified. It links to an existing account with the same e-mail only
    // when that account's e-mail was already verified (Better Auth's default), so a
    // stranger can't pre-register someone's address and capture their Google sign-in.
    socialProviders: (() => {
      const google = googleConfig();
      return google ? { google: { ...google, prompt: "select_account" as const } } : {};
    })(),
    account: {
      accountLinking: { enabled: true, trustedProviders: ["google"] },
    },
    emailVerification: {
      sendOnSignUp: isMailConfigured(),
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendMail(user.email, renderVerifyEmail(url));
      },
    },
    user: {
      // Only through POST /api/me/delete (the HTTP endpoint itself is closed in app.ts).
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          const blocker = await accountDeletionBlocker(user.id);
          if (blocker) throw new APIError("BAD_REQUEST", { message: blocker });
          await scrubUserData(user.id, user.email);
        },
      },
      additionalFields: {
        phone: { type: "string", required: false, defaultValue: "", input: true },
        department: { type: "string", required: false, defaultValue: "", input: true },
        batch: { type: "string", required: false, defaultValue: "", input: true },
        // Private: never returned in sessions or user responses.
        studentId: {
          type: "string",
          required: false,
          defaultValue: "",
          input: true,
          returned: false,
        },
        // Private profile photo (Cloudinary "authenticated" public_id) — set only via PATCH /api/me.
        avatarId: { type: "string", required: false, input: false, returned: false },
        // Which registration form created the account. Only read by the create hook
        // below (turned into buyerProfile) and never stored.
        signupAs: { type: "string", required: false, input: true, returned: false },
        // false = the account was created by Seller registration and has no Buyer
        // profile yet. Missing (every older account) means it has one.
        buyerProfile: { type: "boolean", required: false, input: false, returned: false },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const clip = (v: unknown, n: number) =>
              String(v ?? "")
                .trim()
                .slice(0, n);
            const { signupAs, ...rest } = user as Record<string, unknown>;
            return {
              data: {
                ...(rest as typeof user),
                buyerProfile: signupAs !== "seller",
                name: clip(user.name, 80),
                phone: clip((user as Record<string, unknown>)["phone"], 20),
                department: clip((user as Record<string, unknown>)["department"], 60),
                batch: clip((user as Record<string, unknown>)["batch"], 20),
                studentId: clip((user as Record<string, unknown>)["studentId"], 40),
                image: null,
              },
            };
          },
        },
        update: {
          before: async (data) => {
            const rest = { ...(data as Record<string, unknown>) };
            const clip = (k: string, n: number) => {
              if (typeof rest[k] === "string") rest[k] = (rest[k] as string).trim().slice(0, n);
            };
            clip("name", 80);
            clip("phone", 20);
            clip("department", 60);
            clip("batch", 20);
            return { data: rest };
          },
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // The student ID is identity data, fixed after sign-up; `image` is unused
        // (profile photos are private, set via PATCH /api/me).
        if (ctx.path === "/update-user") {
          const body = (ctx.body ?? {}) as Record<string, unknown>;
          if ("studentId" in body || "image" in body || "signupAs" in body) {
            throw new APIError("BAD_REQUEST", { message: "This field can't be changed here." });
          }
        }
        // Every account-creation form has a Confirm Password field. It is checked here
        // and never stored (Better Auth only saves the fields it declares).
        if (ctx.path === "/sign-up/email") {
          const body = (ctx.body ?? {}) as Record<string, unknown>;
          const problem = signUpPasswordProblem(body["password"], body["confirmPassword"]);
          if (problem) throw new APIError("BAD_REQUEST", { message: problem });
          const as = body["signupAs"];
          if (as !== undefined && as !== "buyer" && as !== "seller") {
            throw new APIError("BAD_REQUEST", { message: "Unknown account type." });
          }
        }
        await loginGuardBefore(ctx);
      }),
      after: loginGuardAfter,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      // No cookie cache: sign-outs, password resets and bans apply on the next request.
      cookieCache: { enabled: false },
    },
    // Per-IP limits, stored in the database so they hold across serverless instances.
    // Students on campus Wi-Fi share one public IP, so sign-in/sign-up limits are
    // sized for a whole campus; each account is additionally protected by the
    // failed-login lock in loginGuard.ts.
    rateLimit: {
      enabled: process.env["NODE_ENV"] !== "test" || process.env["RATE_LIMIT_IN_TESTS"] === "true",
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 60 },
        "/sign-up/email": { window: 60, max: 30 },
        "/request-password-reset": { window: 60, max: 10 },
        "/reset-password": { window: 60, max: 20 },
        // Every page load checks the session. Whole campuses share one NAT address,
        // so a per-IP cap here would sign everyone out at busy times; the lookup is
        // an indexed read by an unguessable token, so it isn't a brute-force target.
        "/get-session": false,
      },
    },
    advanced: {
      useSecureCookies: process.env["NODE_ENV"] === "production",
      // Keep CSRF/origin protection on in every environment (it is skipped under tests by default).
      disableOriginCheck: false,
      disableCSRFCheck: false,
      // Vercel's edge sets these single-address headers (overwriting client values),
      // so rate limits are per real client instead of one shared bucket.
      ipAddress: { ipAddressHeaders: ["x-vercel-forwarded-for", "x-real-ip"] },
      database: { generateId: () => newAuthId() },
    },
    plugins: [
      admin({
        defaultRole: "user",
        adminRoles: ["admin"],
        // Shown when a banned account tries to sign in (bans are set in the admin console).
        bannedUserMessage:
          "This account has been suspended by CampusCart. If you think this is a mistake, contact CampusCart support.",
      }),
    ],
  });
}

let instance: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  instance ??= createAuth();
  return instance;
}
export function resetAuthForTests() {
  instance = undefined;
}
export type Auth = ReturnType<typeof createAuth>;
