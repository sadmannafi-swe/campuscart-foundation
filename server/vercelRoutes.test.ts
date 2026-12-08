/**
 * Walks scripts/routes.mjs the way Vercel does (top to bottom; `continue` rules only add
 * headers; the first other match answers), for the addresses that matter.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HOME_PATH, vercelRoutes, type VercelRoute } from "../scripts/routes.mjs";
import { DEFAULT_MARKETPLACE } from "../shared/site";

type Outcome =
  | { kind: "redirect"; status: number; location: string; headers: Record<string, string> }
  | { kind: "serve"; target: string; headers: Record<string, string> };

const FILES = new Set(["/assets/index-abc.js", "/robots.txt", "/brand/hero/hero-640.avif"]);

function resolve(routes: VercelRoute[], path: string): Outcome {
  const headers: Record<string, string> = {};
  for (const r of routes) {
    if (r.handle) {
      if (r.handle === "filesystem" && FILES.has(path))
        return { kind: "serve", target: path, headers };
      continue;
    }
    if (!new RegExp(r.src!).test(path)) continue;
    Object.assign(headers, r.headers ?? {});
    if (r.continue) continue;
    if (r.status && r.headers?.["Location"])
      return { kind: "redirect", status: r.status, location: r.headers["Location"], headers };
    if (r.dest) return { kind: "serve", target: r.dest, headers };
  }
  throw new Error(`no route for ${path}`);
}

const routes = vercelRoutes("default-src 'self'");
const at = (p: string) => resolve(routes, p);

describe("Vercel routes", () => {
  it("sends /admin and every other /admin address to the home page", () => {
    for (const p of [
      "/admin",
      "/admin/",
      "/admin/users",
      "/admin/payments/overview",
      "/admin_/analytics",
      "/administrator",
      "/admin-panel",
      "/admin.html",
    ]) {
      const r = at(p);
      expect(r, p).toMatchObject({ kind: "redirect", status: 307, location: "/diu" });
      // Security headers still apply to the redirect.
      expect(r.headers["x-frame-options"], p).toBe("DENY");
    }
    expect(HOME_PATH).toBe(`/${DEFAULT_MARKETPLACE}`);
  });

  it("serves the console only at /ccadmingo, marked noindex", () => {
    for (const p of ["/ccadmingo", "/ccadmingo/", "/ccadmingo/users", "/ccadmingo/anything"]) {
      const r = at(p);
      expect(r, p).toMatchObject({ kind: "serve", target: "/index.html" });
      expect(r.headers["x-robots-tag"], p).toBe("noindex, nofollow");
    }
    // Pages that only look similar are untouched.
    for (const p of ["/ccadmingox", "/products/ccadmingo-1a2b3c4d", "/sell/dashboard"]) {
      expect(at(p).headers["x-robots-tag"], p).toBeUndefined();
      expect(at(p).kind, p).toBe("serve");
    }
  });

  it("leaves the admin API, the home page, the sitemap and files alone", () => {
    expect(at("/api/admin/access")).toMatchObject({ kind: "serve", target: "/api" });
    expect(at("/api/admin")).toMatchObject({ kind: "serve", target: "/api" });
    expect(at("/sitemap.xml")).toMatchObject({ kind: "serve", target: "/api" });
    for (const p of ["/", "/diu", "/diu/"]) expect(at(p), p).toMatchObject({ target: "/diu.html" });
    for (const p of ["/products", "/products/samsung-s24-1a2b3c4d", "/stores", "/auth"])
      expect(at(p), p).toMatchObject({ kind: "serve", target: "/index.html" });
    const asset = at("/assets/index-abc.js");
    expect(asset).toMatchObject({ kind: "serve", target: "/assets/index-abc.js" });
    expect(asset.headers["cache-control"]).toContain("immutable");
    expect(at("/robots.txt")).toMatchObject({ kind: "serve", target: "/robots.txt" });
  });

  it("is what the build writes", () => {
    const build = readFileSync("scripts/build-vercel.mjs", "utf8");
    expect(build).toContain('import { vercelRoutes } from "./routes.mjs"');
    expect(build).toContain("routes: vercelRoutes(csp)");
  });
});
