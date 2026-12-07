import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app";
import { databaseMisconfigured, databaseName } from "./lib/db";

describe("database selection", () => {
  it("production and local keep the existing default", () => {
    expect(databaseName({ VERCEL_ENV: "production" })).toBe("campuscart");
    expect(databaseName({})).toBe("campuscart");
    expect(databaseName({ MONGODB_DB: " campuscart_dev " })).toBe("campuscart_dev");
  });

  it("previews must name their own, non-production database", () => {
    expect(() => databaseName({ VERCEL_ENV: "preview" })).toThrow(/MONGODB_DB/);
    expect(() => databaseName({ VERCEL_ENV: "preview", MONGODB_DB: "  " })).toThrow();
    expect(() => databaseName({ VERCEL_ENV: "preview", MONGODB_DB: "CampusCart" })).toThrow();
    expect(databaseName({ VERCEL_ENV: "preview", MONGODB_DB: "campuscart_preview" })).toBe(
      "campuscart_preview",
    );
    expect(databaseMisconfigured({ VERCEL_ENV: "preview" })).toBe(true);
    expect(databaseMisconfigured({ VERCEL_ENV: "production" })).toBe(false);
  });
});

describe("misconfigured preview deployment", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("refuses every API request before touching the database", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("MONGODB_DB", "");
    // Unroutable address: if anything tried to connect, the test would time out.
    vi.stubEnv("MONGODB_URI", "mongodb://192.0.2.1:27017/");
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
