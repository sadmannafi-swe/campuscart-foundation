import { afterEach, describe, expect, it, vi } from "vitest";
import { checkConfig, reportConfigIssues } from "./config";

const GOOD = {
  MONGODB_URI: "mongodb+srv://app:pw-should-never-print@cluster0.example.net/",
  BETTER_AUTH_SECRET: "s".repeat(44),
  SITE_URL: "https://campuscart.example",
  CRON_SECRET: "c".repeat(32),
  CLOUDINARY_URL: "cloudinary://123:cloud-secret-value@democloud",
  ADMIN_EMAILS: "admin@diu.edu.bd",
};
const vars = (issues: ReturnType<typeof checkConfig>) => issues.map((i) => i.variable);

describe("environment configuration check", () => {
  afterEach(() => vi.restoreAllMocks());

  it("a complete configuration has no issues (Gmail and Google are optional outside production)", () => {
    expect(checkConfig({ ...GOOD, VERCEL_ENV: "development" })).toEqual([]);
  });

  it("flags a missing or malformed database connection as an error", () => {
    expect(checkConfig({ ...GOOD, MONGODB_URI: "" })).toContainEqual(
      expect.objectContaining({ level: "error", variable: "MONGODB_URI" }),
    );
    expect(checkConfig({ ...GOOD, MONGODB_URI: "postgres://x" })[0]).toMatchObject({
      level: "error",
      variable: "MONGODB_URI",
    });
    expect(vars(checkConfig({ ...GOOD, MONGODB_DB: "bad name!" }))).toContain("MONGODB_DB");
  });

  it("warns when a preview would use the production database name", () => {
    expect(vars(checkConfig({ ...GOOD, VERCEL_ENV: "preview" }))).toContain("MONGODB_DB");
    expect(
      vars(checkConfig({ ...GOOD, VERCEL_ENV: "preview", MONGODB_DB: "campuscart" })),
    ).toContain("MONGODB_DB");
    expect(
      vars(checkConfig({ ...GOOD, VERCEL_ENV: "preview", MONGODB_DB: "campuscart_preview" })),
    ).not.toContain("MONGODB_DB");
  });

  it("warns about a derived or short session secret", () => {
    const { BETTER_AUTH_SECRET: _drop, ...noSecret } = GOOD;
    expect(checkConfig(noSecret)).toContainEqual(
      expect.objectContaining({ level: "warning", variable: "BETTER_AUTH_SECRET" }),
    );
    expect(vars(checkConfig({ ...GOOD, BETTER_AUTH_SECRET: "short" }))).toContain(
      "BETTER_AUTH_SECRET",
    );
  });

  it("catches half-configured integrations", () => {
    expect(vars(checkConfig({ ...GOOD, GMAIL_CLIENT_ID: "id" }))[0]).toMatch(/GMAIL_CLIENT_ID/);
    expect(vars(checkConfig({ ...GOOD, GOOGLE_CLIENT_ID: "id" }))[0]).toMatch(/GOOGLE_CLIENT_ID/);
    const { CLOUDINARY_URL: _c, ...noUrl } = GOOD;
    expect(vars(checkConfig({ ...noUrl, CLOUDINARY_CLOUD_NAME: "x" }))[0]).toMatch(/CLOUDINARY/);
    expect(vars(checkConfig({ ...GOOD, CLOUDINARY_URL: "https://wrong" }))).toContain(
      "CLOUDINARY_URL",
    );
    expect(vars(checkConfig({ ...GOOD, CRON_SECRET: "short" }))).toContain("CRON_SECRET");
    expect(vars(checkConfig({ ...GOOD, REQUIRE_EMAIL_VERIFICATION: "true" }))).toContain(
      "REQUIRE_EMAIL_VERIFICATION",
    );
  });

  it("checks list-valued variables and reports counts, not entries", () => {
    const issues = checkConfig({
      ...GOOD,
      ADMIN_EMAILS: "admin@diu.edu.bd, not-an-email",
      TRUSTED_ORIGINS: "https://ok.example, https://bad.example/path/",
    });
    expect(issues.find((i) => i.variable === "ADMIN_EMAILS")?.message).toMatch(/^1 entry/);
    expect(issues.find((i) => i.variable === "TRUSTED_ORIGINS")?.message).toMatch(/^1 entry/);
    expect(JSON.stringify(issues)).not.toContain("not-an-email");
    expect(JSON.stringify(issues)).not.toContain("bad.example");
  });

  it("names production-only gaps only in production", () => {
    const prod = vars(
      checkConfig({
        MONGODB_URI: GOOD.MONGODB_URI,
        BETTER_AUTH_SECRET: GOOD.BETTER_AUTH_SECRET,
        VERCEL_ENV: "production",
      }),
    );
    expect(prod).toEqual(
      expect.arrayContaining(["SITE_URL", "CRON_SECRET", "CLOUDINARY_URL", "GMAIL_*"]),
    );
    const dev = vars(
      checkConfig({ MONGODB_URI: GOOD.MONGODB_URI, BETTER_AUTH_SECRET: GOOD.BETTER_AUTH_SECRET }),
    );
    expect(dev).toEqual([]);
  });

  it("never includes a value in any message, and only logs (never throws)", () => {
    const env = {
      MONGODB_URI: "mysql://user:pw-should-never-print@h",
      BETTER_AUTH_SECRET: "tiny-secret",
      CRON_SECRET: "cron-tiny",
      CLOUDINARY_URL: "cloudinary-broken-secret",
      GMAIL_CLIENT_SECRET: "gmail-secret-value",
      GOOGLE_CLIENT_SECRET: "google-secret-value",
      VERCEL_ENV: "production",
    };
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const issues = reportConfigIssues({ ...env, NODE_ENV: "production" });
    const logged = [...warn.mock.calls, ...error.mock.calls].flat().join("\n");
    expect(issues.length).toBeGreaterThan(0);
    expect(logged.length).toBeGreaterThan(0);
    for (const value of Object.values(env).filter((v) => v !== "production")) {
      expect(JSON.stringify(issues)).not.toContain(value);
      expect(logged).not.toContain(value);
    }
  });
});
