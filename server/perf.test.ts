/**
 * Phase-1 performance changes: CDN caching only on public marketplace reads,
 * read-first index setup, serverless pool settings and the Mumbai region.
 * The API parts run with TEST_DATABASE_URL (a local PostgreSQL server).
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { openTestDatabase, TEST_DB, type TestDatabase } from "./testing/pgTestDb";
import { PUBLIC_CDN_CACHE, STATIC_CDN_CACHE } from "./lib/http";
import pg from "pg";
import { POOL_OPTIONS } from "./lib/prisma";

const ORIGIN = "http://localhost:5173";
const root = path.resolve(__dirname, "..");

/** Every route that may be cached by the CDN. Anything else must stay no-store. */
const CACHEABLE = [
  "/api/universities",
  "/api/products?university=diu",
  "/api/catalog?university=diu",
  "/api/catalog?university=diu&q=notes&cats=textbooks&sort=price-asc&page=2",
  "/api/catalog/categories?university=diu",
  "/api/catalog/suggest?university=diu&q=no",
  "/api/products/lookup?university=diu&ids=00000000-0000-4000-8000-000000000000",
  "/api/stores?university=diu",
  "/api/stores/featured?university=diu",
];

describe("CDN cache policy (static checks)", () => {
  it("public cache headers never let browsers or the CDN keep data for long", () => {
    expect(PUBLIC_CDN_CACHE).toMatch(/^public, max-age=0, s-maxage=30, stale-while-revalidate=60$/);
    expect(STATIC_CDN_CACHE).toContain("s-maxage=3600");
  });

  it("only the public router, the sitemap, public page HTML and the static universities route opt into CDN caching", () => {
    const files = readdirSync(path.join(root, "server/routes")).filter((f) => f.endsWith(".ts"));
    const users = files.filter((f) =>
      /PUBLIC_CDN_CACHE|STATIC_CDN_CACHE|s-maxage|"public,/.test(
        readFileSync(path.join(root, "server/routes", f), "utf8"),
      ),
    );
    expect(users).toEqual(["public.ts", "seoPages.ts", "sitemap.ts"]);
    for (const file of users) {
      const src = readFileSync(path.join(root, "server/routes", file), "utf8");
      // A cached response must never depend on who is asking.
      expect(src, file).not.toMatch(
        /\bme\(|optionalUser|getSession|headers\.cookie|authorization/i,
      );
    }
  });
});

describe("serverless pool settings", () => {
  it("uses a small pool that closes idle connections", async () => {
    expect(POOL_OPTIONS.max).toBeLessThanOrEqual(5);
    expect(POOL_OPTIONS.idleTimeoutMillis).toBeGreaterThan(0);
    expect(POOL_OPTIONS.connectionTimeoutMillis).toBeGreaterThan(0);
    const p = new pg.Pool({ connectionString: "postgresql://u@127.0.0.1:1/x", ...POOL_OPTIONS });
    expect(p.options.max).toBe(POOL_OPTIONS.max);
    expect(p.options.idleTimeoutMillis).toBe(POOL_OPTIONS.idleTimeoutMillis);
    await p.end();
  });
});

describe("function region", () => {
  it("runs the API in Mumbai (bom1) by default; only bom1/sin1 may be chosen", () => {
    const vercel = JSON.parse(readFileSync(path.join(root, "vercel.json"), "utf8"));
    expect(vercel.regions).toEqual(["bom1"]);
    const build = readFileSync(path.join(root, "scripts/build-vercel.mjs"), "utf8");
    expect(build).toContain('const DEFAULT_REGION = "bom1"');
    expect(build).toContain('const ALLOWED_REGIONS = ["bom1", "sin1"]');
    expect(build).toContain("regions: [FUNCTION_REGION]");
  });
});

describe.skipIf(!TEST_DB)("cache headers and indexes against PostgreSQL", () => {
  let t: TestDatabase;
  let app: import("express").Express;
  let db: typeof import("./lib/db");

  beforeAll(async () => {
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    process.env["ADMIN_EMAILS"] = "admin@diu.edu.bd";
    t = await openTestDatabase("perf");
    db = await import("./lib/db");
    const { createApp } = await import("./app");
    app = createApp();
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await t.drop();
  });

  async function signedIn(email: string, extraSetup?: (a: request.Agent) => Promise<void>) {
    const a = request.agent(app);
    const r = await a.post("/api/auth/sign-up/email").set("origin", ORIGIN).send({
      email,
      password: "password123",
      confirmPassword: "password123",
      name: "Test User",
      phone: "01700000000",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    if (extraSetup) await extraSetup(a);
    return a;
  }

  it("every index from the migrations exists, and the API never creates one itself", async () => {
    const dir = path.join(root, "prisma/migrations");
    const declared = new Set<string>();
    for (const m of readdirSync(dir).filter((d) => !d.endsWith(".toml"))) {
      const sql = readFileSync(path.join(dir, m, "migration.sql"), "utf8");
      for (const [, name] of sql.matchAll(/CREATE (?:UNIQUE )?INDEX "([^"]+)"/g))
        declared.add(name!);
      for (const [, name] of sql.matchAll(/DROP INDEX "([^"]+)"/g)) declared.delete(name!);
    }
    expect(declared.size).toBeGreaterThan(20);
    const rows = await t.prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`;
    const present = new Set(rows.map((r) => r.indexname));
    expect([...declared].filter((n) => !present.has(n))).toEqual([]);
    // Indexes are schema migrations (prisma migrate deploy), never request-time work.
    const src = readdirSync(path.join(root, "server/lib"))
      .concat(readdirSync(path.join(root, "server/routes")).map((f) => `../routes/${f}`))
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => readFileSync(path.join(root, "server/lib", f), "utf8"))
      .join("\n");
    expect(src).not.toMatch(/CREATE\s+(UNIQUE\s+)?INDEX|createIndex\(/i);
  });

  it("the catalogue's hot paths are indexed", async () => {
    const rows = await t.prisma.$queryRaw<{ tablename: string; indexdef: string }[]>`
      SELECT tablename, indexdef FROM pg_indexes WHERE schemaname = 'public'`;
    const on = (table: string, cols: string) =>
      rows.some((r) => r.tablename === table && r.indexdef.includes(`(${cols})`));
    expect(on("products", "is_active, created_at DESC")).toBe(true);
    expect(on("products", "university_slug, is_active")).toBe(true);
    expect(on("orders", "buyer_id, created_at DESC")).toBe(true);
    expect(on("reviews", "product_id, created_at DESC")).toBe(true);
  });

  it("public marketplace reads are CDN-cacheable, identical for everyone, and set no cookie", async () => {
    const user = await signedIn("buyer-cache@diu.edu.bd");
    for (const url of CACHEABLE) {
      const anon = await request(app).get(url);
      const auth = await user.get(url);
      expect(anon.status, url).toBe(200);
      expect(anon.headers["cache-control"], url).toMatch(/s-maxage=/);
      expect(anon.headers["set-cookie"], url).toBeUndefined();
      expect(auth.headers["set-cookie"], url).toBeUndefined();
      expect(auth.body, url).toEqual(anon.body);
    }
  });

  it("public error responses are not cached", async () => {
    const r = await request(app).get("/api/stores/does-not-exist?university=diu");
    expect(r.status).toBe(404);
    expect(r.headers["cache-control"]).toBe("no-store");
    const bad = await request(app).get("/api/products?university=nowhere");
    expect(bad.status).toBe(400);
    expect(bad.headers["cache-control"]).toBe("no-store");
    const badCatalog = await request(app).get("/api/catalog?university=nowhere");
    expect(badCatalog.status).toBe(400);
    expect(badCatalog.headers["cache-control"]).toBe("no-store");
    const gone = await request(app).get("/api/products/by-slug/gone-abcdef12?university=diu");
    expect(gone.status).toBe(404);
    expect(gone.headers["cache-control"]).toBe("no-store");
  });

  it("a failure after the cache header was set is still answered no-store", async () => {
    const find = vi.spyOn(db.db().product, "findMany").mockImplementationOnce(() => {
      throw new Error("simulated database failure");
    });
    vi.spyOn(console, "error").mockImplementationOnce(() => {});
    const products = await request(app).get("/api/products?university=diu");
    find.mockRestore();
    expect(products.status).toBe(500);
    expect(products.headers["cache-control"]).toBe("no-store");
  });

  it("private, personalised and module routes stay no-store", async () => {
    const user = await signedIn("private-cache@diu.edu.bd");
    const privateRoutes = [
      "/api/auth/get-session",
      "/api/me",
      "/api/me/reviews",
      "/api/orders",
      "/api/notifications",
      "/api/chat/conversations",
      "/api/chat/unread",
      "/api/seller/account",
      "/api/seller/orders",
      "/api/seller/products",
      "/api/admin/orders",
      "/api/seller/earnings",
      "/api/seller/reviews",
      "/api/preowned?university=diu",
      "/api/preowned/mine",
      "/api/blood/requests?university=diu",
      "/api/blood/donors?university=diu",
      "/api/blood/donors/me",
      "/api/basha?university=diu",
      "/api/basha/mine",
      "/api/search?q=a&university=diu",
    ];
    for (const url of privateRoutes) {
      const r = await user.get(url);
      expect(r.status, `${url} must be a real route`).not.toBe(404);
      const cc = String(r.headers["cache-control"] ?? "");
      expect(cc, `${url} (${r.status})`).not.toMatch(/s-maxage|public/);
    }
  });
});
