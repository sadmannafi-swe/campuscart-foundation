import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { databaseMisconfigured, databaseName, PreviewDatabaseError } from "./lib/db";

// Placeholder URLs on a documentation address (192.0.2.0/24): nothing here ever connects.
const url = (name: string) => `postgresql://app:not-a-password@192.0.2.1:5432/${name}`;

describe("database selection", () => {
  it("production and local use the database named in DATABASE_URL", () => {
    expect(databaseName({ VERCEL_ENV: "production", DATABASE_URL: url("campuscart") })).toBe(
      "campuscart",
    );
    expect(databaseName({ DATABASE_URL: ` ${url("campuscart_dev")} ` })).toBe("campuscart_dev");
    expect(() => databaseName({})).toThrow(/DATABASE_URL is not set/);
  });

  it("previews must name their own, non-production database", () => {
    expect(() => databaseName({ VERCEL_ENV: "preview" })).toThrow(PreviewDatabaseError);
    expect(() => databaseName({ VERCEL_ENV: "preview", DATABASE_URL: "  " })).toThrow(
      /DATABASE_URL/,
    );
    expect(() => databaseName({ VERCEL_ENV: "preview", DATABASE_URL: url("CampusCart") })).toThrow(
      PreviewDatabaseError,
    );
    expect(() => databaseName({ VERCEL_ENV: "preview", DATABASE_URL: url("") })).toThrow(
      PreviewDatabaseError,
    );
    expect(databaseName({ VERCEL_ENV: "preview", DATABASE_URL: url("campuscart_preview") })).toBe(
      "campuscart_preview",
    );
    expect(databaseMisconfigured({ VERCEL_ENV: "preview" })).toBe(true);
    expect(
      databaseMisconfigured({ VERCEL_ENV: "production", DATABASE_URL: url("campuscart") }),
    ).toBe(false);
  });

  it("never puts the connection string in the error", () => {
    try {
      databaseName({ VERCEL_ENV: "preview", DATABASE_URL: url("campuscart") });
      expect.unreachable();
    } catch (err) {
      expect(String(err)).not.toContain("not-a-password");
      expect(String(err)).not.toContain("192.0.2.1");
    }
  });
});

describe("misconfigured preview deployment", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("refuses every API request before touching the database", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    // The production database name in a preview: if anything tried to connect, the
    // unroutable address would make the test time out.
    vi.stubEnv("DATABASE_URL", url("campuscart"));
    const app = createApp();

    const health = await request(app).get("/api/health");
    expect(health.body).toMatchObject({ ok: false, db: "misconfigured" });

    const products = await request(app).get("/api/products");
    expect(products.status).toBe(503);
    expect(products.body.error).toMatch(/Preview database/);

    const session = await request(app).get("/api/auth/get-session");
    expect(session.status).toBe(503);
  });
});
