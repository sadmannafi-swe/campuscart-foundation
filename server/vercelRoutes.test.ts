/**
 * Walks scripts/routes.mjs the way Vercel does (top to bottom; `continue` rules only add
 * headers; the first other match answers), for the addresses that matter.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  HOME_PATH,
  routePattern,
  SITE_HOST,
  vercelRoutes,
  type VercelRoute,
} from "../scripts/routes.mjs";
import { SITE_ORIGIN } from "../shared/site";
import { DEFAULT_MARKETPLACE } from "../shared/site";

type Outcome =
  | { kind: "redirect"; status: number; location: string; headers: Record<string, string> }
  | { kind: "serve"; target: string; status: number; headers: Record<string, string> };

const FILES = new Set(["/assets/index-abc.js", "/robots.txt", "/brand/hero/hero-640.avif"]);

/** Every page the app has, as src/routeTree.gen.ts lists them. */
const APP_PATHS = [
  ...(
    /fullPaths:([\s\S]*?)fileRoutesByTo/.exec(readFileSync("src/routeTree.gen.ts", "utf8"))?.[1] ??
    ""
  ).matchAll(/'([^']+)'/g),
].map((m) => m[1]!);
const SEO_PAGES = [
  { path: "/products", file: "/seo/products.html" },
  {
    path: "/products",
    query: ["category", "electronics"] as [string, string],
    file: "/seo/category-electronics.html",
  },
  { path: "/universities/diu", file: "/seo/universities-diu.html" },
];

const SITE = "www.campuscart.com.bd";

function resolve(routes: VercelRoute[], url: string, host = SITE): Outcome {
  const u = new URL(url, `https://${host}`);
  const path = u.pathname;
  const headers: Record<string, string> = {};
  const holds = (c: { type: string; key?: string; value?: string }) =>
    c.type === "host"
      ? host === c.value
      : c.type === "query"
        ? u.searchParams.get(c.key!) === c.value
        : false;
  for (const r of routes) {
    if (r.handle) {
      if (r.handle === "filesystem" && FILES.has(path))
        return { kind: "serve", target: path, status: 200, headers };
      continue;
    }
    const m = new RegExp(r.src!).exec(path);
    if (!m) continue;
    if (r.has && !r.has.every(holds)) continue;
    if (r.missing && r.missing.some(holds)) continue;
    Object.assign(headers, r.headers ?? {});
    if (r.continue) continue;
    if (r.status && r.headers?.["Location"])
      return {
        kind: "redirect",
        status: r.status,
        location: r.headers["Location"].replace("$1", m[1] ?? ""),
        headers,
      };
    if (r.dest) return { kind: "serve", target: r.dest, status: r.status ?? 200, headers };
  }
  throw new Error(`no route for ${path}`);
}

const routes = vercelRoutes("default-src 'self'", { appPaths: APP_PATHS, seoPages: SEO_PAGES });
const at = (p: string, host?: string) => resolve(routes, p, host);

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
    for (const p of ["/ccadmingo", "/ccadmingo/users", "/ccadmingo/anything"]) {
      const r = at(p);
      expect(r, p).toMatchObject({ kind: "serve", target: "/index.html" });
      expect(r.headers["x-robots-tag"], p).toBe("noindex, nofollow");
    }
    // Pages that only look similar are untouched.
    for (const p of ["/ccadmingox", "/products/ccadmingo-1a2b3c4d", "/stores"]) {
      expect(at(p).headers["x-robots-tag"] ?? "", p).not.toContain("nofollow");
      expect(at(p).kind, p).toBe("serve");
    }
  });

  it("leaves the admin API, the home page, the sitemap and files alone", () => {
    expect(at("/api/admin/access")).toMatchObject({ kind: "serve", target: "/api" });
    expect(at("/api/admin")).toMatchObject({ kind: "serve", target: "/api" });
    expect(at("/sitemap.xml")).toMatchObject({ kind: "serve", target: "/api" });
    expect(at("/diu")).toMatchObject({ target: "/diu.html" });
    for (const p of ["/stores", "/auth", "/cart"])
      expect(at(p), p).toMatchObject({ kind: "serve", target: "/index.html", status: 200 });
    const asset = at("/assets/index-abc.js");
    expect(asset).toMatchObject({ kind: "serve", target: "/assets/index-abc.js" });
    expect(asset.headers["cache-control"]).toContain("immutable");
    expect(at("/robots.txt")).toMatchObject({ kind: "serve", target: "/robots.txt" });
  });

  it("is what the build writes", () => {
    const build = readFileSync("scripts/build-vercel.mjs", "utf8");
    expect(build).toContain('import { vercelRoutes } from "./routes.mjs"');
    expect(build).toContain("routes: vercelRoutes(csp, { appPaths, seoPages })");
  });

  it("sends / and the files behind pages to /diu, and drops trailing slashes", () => {
    for (const p of ["/", "/diu/", "/index.html", "/diu.html"])
      expect(at(p), p).toMatchObject({ kind: "redirect", status: 308, location: "/diu" });
    expect(at("/products/")).toMatchObject({
      kind: "redirect",
      status: 308,
      location: "/products",
    });
    expect(at("/stores/abc/")).toMatchObject({ kind: "redirect", location: "/stores/abc" });
  });

  it("answers a real 404 for addresses the app has no page for", () => {
    for (const p of ["/nope", "/products/a/b", "/diu/x", "/universitiesx", "/wp-login.php"])
      expect(at(p), p).toMatchObject({ kind: "serve", target: "/index.html", status: 404 });
    for (const p of ["/blood/requests/new", "/sell/dashboard/orders", "/universities"])
      expect(at(p), p).toMatchObject({ kind: "serve", status: 200 });
  });

  it("serves listings, stores and listings of the services from the API", () => {
    for (const p of [
      "/products/samsung-s24-1a2b3c4d",
      "/stores/22222222-2222-4333-8444-555555555555",
      "/preowned/22222222-2222-4333-8444-555555555555",
      "/basha/22222222-2222-4333-8444-555555555555",
    ])
      expect(at(p), p).toMatchObject({ kind: "serve", target: "/api" });
    // Forms with fixed addresses stay in the app.
    for (const p of ["/preowned/new", "/basha/new"])
      expect(at(p), p).toMatchObject({ kind: "serve", target: "/index.html" });
  });

  it("serves fixed pages from their own HTML, a category's before the plain page", () => {
    expect(at("/products")).toMatchObject({ target: "/seo/products.html" });
    expect(at("/products?category=electronics&sort=newest")).toMatchObject({
      target: "/seo/category-electronics.html",
    });
    expect(at("/products?category=nope")).toMatchObject({ target: "/seo/products.html" });
    expect(at("/universities/diu")).toMatchObject({ target: "/seo/universities-diu.html" });
  });

  it("keeps private pages and every host but the public one out of search results", () => {
    for (const p of [
      "/account",
      "/cart",
      "/checkout",
      "/orders",
      "/chat/abc",
      "/sell/dashboard/orders",
      "/sell/login",
      "/preowned/new",
      "/basha/abc/edit",
      "/blood/donors/abc",
      "/auth",
    ])
      expect(at(p).headers["x-robots-tag"], p).toBe("noindex");
    for (const p of ["/diu", "/products", "/stores", "/preowned", "/blood", "/sell"])
      expect(at(p).headers["x-robots-tag"], p).toBeUndefined();
    for (const host of ["campuscart-foundation.vercel.app", "campuscart-git-x.vercel.app"])
      expect(at("/diu", host).headers["x-robots-tag"], host).toBe("noindex");
    expect(SITE_HOST).toBe(new URL(SITE_ORIGIN).host);
  });

  it("matches TanStack paths the way the app does", () => {
    expect(routePattern("/")).toBe("/");
    expect(routePattern("/stores/$storeSlug")).toBe("/stores/[^/]+");
    expect(routePattern("/admin/$")).toBe("/admin(?:/.*)?");
    expect(routePattern("/products/")).toBe("/products");
  });
});
