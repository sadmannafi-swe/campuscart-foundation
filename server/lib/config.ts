/**
 * Start-up check of the environment configuration. It only REPORTS problems (names and
 * reasons, never values) in the logs; it never stops the API or changes behaviour, so an
 * existing deployment keeps working exactly as before.
 */

export interface ConfigIssue {
  /** "error": a feature cannot work; "warning": works, but weaker or surprising. */
  level: "error" | "warning";
  variable: string;
  message: string;
}

const has = (env: NodeJS.ProcessEnv, name: string) => !!env[name]?.trim();

function isHttpOrigin(value: string): boolean {
  try {
    const u = new URL(value);
    return (u.protocol === "https:" || u.protocol === "http:") && u.origin === value;
  } catch {
    return false;
  }
}

function isBaseUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.search && !u.hash;
  } catch {
    return false;
  }
}

const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export function checkConfig(env: NodeJS.ProcessEnv = process.env): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const add = (level: ConfigIssue["level"], variable: string, message: string) =>
    issues.push({ level, variable, message });
  const vercelEnv = env["VERCEL_ENV"]; // "production" | "preview" | "development" | undefined
  const production = vercelEnv === "production";

  // Database
  const isPgUrl = (v: string) => /^postgres(ql)?:\/\//.test(v);
  const uri = env["DATABASE_URL"]?.trim();
  if (!uri) add("error", "DATABASE_URL", "not set: every database-backed API route answers 503");
  else if (!isPgUrl(uri))
    add("error", "DATABASE_URL", "is not a postgres:// or postgresql:// connection string");
  else {
    let dbName = "";
    try {
      dbName = decodeURIComponent(new URL(uri).pathname.replace(/^\//, ""));
    } catch {
      add("error", "DATABASE_URL", "is not a valid URL");
    }
    if (vercelEnv === "preview" && dbName.toLowerCase() === "campuscart")
      add(
        "error",
        "DATABASE_URL",
        'this preview names the production database "campuscart": give Preview its own database (preview API routes answer 503)',
      );
    if (production && !/[?&]sslmode=(require|verify-full|verify-ca)/.test(uri))
      add(
        "warning",
        "DATABASE_URL",
        "has no sslmode=require: production traffic may be unencrypted",
      );
  }
  const direct = env["DIRECT_URL"]?.trim();
  if (direct && !isPgUrl(direct))
    add("error", "DIRECT_URL", "is not a postgres:// or postgresql:// connection string");

  // Sessions
  const secret = env["BETTER_AUTH_SECRET"]?.trim();
  if (!secret)
    add(
      env["MONGODB_URI"]?.trim() ? "warning" : "error",
      "BETTER_AUTH_SECRET",
      env["MONGODB_URI"]?.trim()
        ? "not set: the session secret is derived from MONGODB_URI, so changing or removing that variable signs everyone out"
        : "not set and MONGODB_URI is gone: there is no session secret, so sign-in cannot work",
    );
  else if (secret.length < 32)
    add("warning", "BETTER_AUTH_SECRET", "shorter than 32 characters: use a long random value");

  // Public URL and origins
  const site = env["SITE_URL"]?.trim();
  if (site && !isBaseUrl(site))
    add("warning", "SITE_URL", "is not a plain http(s) URL: e-mail links may be wrong");
  if (production && !site)
    add("warning", "SITE_URL", "not set in production: links fall back to the Vercel project URL");
  const origins = (env["TRUSTED_ORIGINS"] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const badOrigins = origins.filter((o) => !isHttpOrigin(o)).length;
  if (badOrigins)
    add(
      "warning",
      "TRUSTED_ORIGINS",
      `${badOrigins} entr${badOrigins === 1 ? "y is" : "ies are"} not a bare origin like https://example.com (no path or trailing slash)`,
    );

  // Admins
  const admins = (env["ADMIN_EMAILS"] ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const badAdmins = admins.filter((a) => !looksLikeEmail(a)).length;
  if (badAdmins)
    add(
      "warning",
      "ADMIN_EMAILS",
      `${badAdmins} entr${badAdmins === 1 ? "y is" : "ies are"} not an e-mail address`,
    );

  // Scheduled jobs
  const cron = env["CRON_SECRET"]?.trim();
  if (cron && cron.length < 16)
    add("error", "CRON_SECRET", "shorter than 16 characters: scheduled jobs are rejected");
  else if (!cron && production)
    add("warning", "CRON_SECRET", "not set: order e-mail retries and the billing job never run");

  // Image uploads
  const cloudUrl = env["CLOUDINARY_URL"]?.trim();
  const cloudParts = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"];
  const partsSet = cloudParts.filter((n) => has(env, n)).length;
  if (cloudUrl && !/^cloudinary:\/\/[^:]+:[^@]+@.+$/.test(cloudUrl))
    add("error", "CLOUDINARY_URL", "is not in the form cloudinary://KEY:SECRET@CLOUD");
  if (!cloudUrl && partsSet > 0 && partsSet < cloudParts.length)
    add(
      "error",
      "CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET",
      "only some are set: image uploads are disabled",
    );
  if (production && !cloudUrl && partsSet === 0)
    add("warning", "CLOUDINARY_URL", "not set: image uploads are disabled");

  // E-mail
  const gmail = ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN", "GMAIL_SENDER"];
  const gmailSet = gmail.filter((n) => has(env, n)).length;
  if (gmailSet > 0 && gmailSet < gmail.length)
    add(
      "error",
      "GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET / GMAIL_REFRESH_TOKEN / GMAIL_SENDER",
      "only some are set: no e-mail is sent",
    );
  if (env["GMAIL_SENDER"]?.trim() && !looksLikeEmail(env["GMAIL_SENDER"].trim()))
    add("warning", "GMAIL_SENDER", "is not an e-mail address");
  const verification = env["REQUIRE_EMAIL_VERIFICATION"]?.trim();
  if (verification && verification !== "true" && verification !== "false")
    add("warning", "REQUIRE_EMAIL_VERIFICATION", 'should be "true" or "false"');
  if (verification === "true" && gmailSet < gmail.length)
    add(
      "warning",
      "REQUIRE_EMAIL_VERIFICATION",
      "is true but Gmail is not fully configured, so verification is NOT enforced",
    );
  if (production && gmailSet === 0)
    add(
      "warning",
      "GMAIL_*",
      "not set: password-reset, verification and seller order e-mails are not sent",
    );

  // Google sign-in
  const googleSet = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"].filter((n) => has(env, n)).length;
  if (googleSet === 1)
    add(
      "error",
      "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET",
      "only one is set: “Continue with Google” stays off",
    );

  return issues;
}

let reported = false;

/** Logs the configuration issues once per process (names and reasons only, never values). */
export function reportConfigIssues(env: NodeJS.ProcessEnv = process.env): ConfigIssue[] {
  const issues = checkConfig(env);
  if (reported || env["NODE_ENV"] === "test") return issues;
  reported = true;
  for (const i of issues) {
    const line = `[config] ${i.variable}: ${i.message}`;
    if (i.level === "error") console.error(line);
    else console.warn(line);
  }
  return issues;
}
