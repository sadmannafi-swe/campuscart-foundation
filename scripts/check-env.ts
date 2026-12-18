/**
 * Check a deployment's environment variables before deploying — names and
 * problems only; a value is never printed.
 *
 *   npm run check:env                                   # .env.local / this shell
 *   npm run check:env -- --file .env.vercel --as production
 *   npm run check:env -- --file .env.preview --as preview
 *
 * To check what Vercel has, download it first. The file holds real secrets: it
 * is git-ignored by the `.env.*` rule, but delete it as soon as you are done:
 *   vercel env pull .env.vercel --environment=production
 */
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { checkConfig } from "../server/lib/config";
import { databaseName, PRODUCTION_DB_NAME } from "../server/lib/db";

const args = process.argv.slice(2);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const file = option("--file");
const as = option("--as");
if (as && !["production", "preview", "development"].includes(as)) {
  console.error("--as must be production, preview or development");
  process.exit(1);
}

let env: NodeJS.ProcessEnv;
try {
  env = file ? { ...parseEnv(readFileSync(file, "utf8")) } : { ...process.env };
} catch (err) {
  console.error(`✖ Could not read ${file}: ${(err as NodeJS.ErrnoException).code ?? "error"}`);
  process.exit(1);
}
if (as) env["VERCEL_ENV"] = as;

const VARIABLES: [name: string, purpose: string][] = [
  [
    "DATABASE_URL",
    `PostgreSQL connection, pooled (required; Preview must not name "${PRODUCTION_DB_NAME}")`,
  ],
  ["DIRECT_URL", "PostgreSQL direct connection for migrations (optional)"],
  [
    "MONGODB_URI",
    "old MongoDB (rollback only; session secret fallback until BETTER_AUTH_SECRET is set)",
  ],
  ["BETTER_AUTH_SECRET", "session signing secret"],
  ["SITE_URL", "public address used in e-mails and sign-in"],
  ["TRUSTED_ORIGINS", "extra allowed origins (optional)"],
  ["CRON_SECRET", "authorises the daily billing and e-mail jobs"],
  ["ADMIN_EMAILS", "verified addresses promoted to admin"],
  ["CLOUDINARY_URL", "image uploads"],
  ["GOOGLE_CLIENT_ID", "Continue with Google"],
  ["GOOGLE_CLIENT_SECRET", "Continue with Google"],
  ["GMAIL_CLIENT_ID", "sending e-mail"],
  ["GMAIL_CLIENT_SECRET", "sending e-mail"],
  ["GMAIL_REFRESH_TOKEN", "sending e-mail"],
  ["GMAIL_SENDER", "sending e-mail (from address)"],
  ["REQUIRE_EMAIL_VERIFICATION", "true/false (optional)"],
];

const target = env["VERCEL_ENV"] ?? "local";
console.log(`Environment check (${file ?? "current shell / .env.local"}, as ${target})\n`);
const width = Math.max(...VARIABLES.map(([n]) => n.length));
for (const [name, purpose] of VARIABLES) {
  const state = env[name]?.trim() ? "set    " : "not set";
  console.log(`  ${name.padEnd(width)}  ${state}  ${purpose}`);
}

let issues = checkConfig(env);
if (target === "preview") {
  try {
    databaseName(env);
  } catch {
    // The runtime refuses this outright, so report it as an error in place of
    // checkConfig's softer warning about the same variable.
    issues = issues.filter((i) => i.variable !== "DATABASE_URL");
    issues.unshift({
      level: "error",
      variable: "DATABASE_URL",
      message: `a preview may not use "${PRODUCTION_DB_NAME}": every API request would answer 503 until DATABASE_URL names a separate database`,
    });
  }
}

console.log("");
if (issues.length === 0) {
  console.log("✓ No problems found.");
} else {
  for (const i of issues)
    console.log(
      `  ${i.level === "error" ? "✖ error  " : "! warning"}  ${i.variable}: ${i.message}`,
    );
}
process.exit(issues.some((i) => i.level === "error") ? 1 : 0);
