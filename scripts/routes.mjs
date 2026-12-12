// Vercel routing for the Build Output API (config.json "routes"), kept out of
// build-vercel.mjs so tests can walk it (server/vercelRoutes.test.ts). Vercel checks the
// routes top to bottom: rules with `continue` only add headers; the first other match
// answers (a redirect, or the file/function in `dest`).

/** The home page: where every /admin address goes (the console itself is /ccadmingo). */
export const HOME_PATH = "/";

/** The public site's host (shared/site.ts SITE_ORIGIN; a test checks they match). */
export const SITE_HOST = "www.campuscart.com.bd";

const IMMUTABLE = { "cache-control": "public, max-age=31536000, immutable" };
const NOINDEX = { "x-robots-tag": "noindex" };

/**
 * App pages that are private, forms, or someone's own data: kept out of search results
 * by a header, which crawlers read without running the app (the pages also carry a
 * robots meta tag). Their links are still followed.
 */
export const PRIVATE_PAGES = [
  "/account(?:/.*)?",
  "/auth",
  "/cart",
  "/checkout",
  "/orders",
  "/order-confirmation",
  "/notifications",
  "/followed-stores",
  "/complaints",
  "/reset-password",
  "/chat(?:/.*)?",
  "/sell/(?:dashboard|login|register|status)(?:/.*)?",
  "/(?:preowned|basha)/new",
  "/(?:preowned|basha)/[^/]+/edit",
  "/blood/(?:donor|donors/[^/]+|requests/new|requests/[^/]+(?:/edit)?)",
  "/events/[^/]+",
];

/** A TanStack Router path ("/stores/$storeSlug", "/admin/$") as a regular expression. */
export function routePattern(fullPath) {
  const parts = fullPath.replace(/\/+$/, "").split("/").filter(Boolean);
  const body = parts
    .map((p) =>
      p === "$"
        ? "(?:/.*)?"
        : p.startsWith("$")
          ? "/[^/]+"
          : `/${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
    )
    .join("");
  return body || "/";
}

/**
 * @param {string} csp
 * @param {{ appPaths?: string[]; seoPages?: { path: string; query?: [string, string]; file: string }[] }} [opts]
 *   appPaths: every page the app has (src/routeTree.gen.ts), so any other address is a
 *   real 404; seoPages: fixed pages the build wrote with their own head tags.
 */
export function vercelRoutes(csp, { appPaths = [], seoPages = [] } = {}) {
  const known = appPaths.length
    ? `^(?:${[...new Set(appPaths.map(routePattern))].join("|")})$`
    : "^/.*$";
  return [
    {
      src: "^/(.*)$",
      headers: {
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "referrer-policy": "strict-origin-when-cross-origin",
        "permissions-policy": "camera=(), microphone=(), geolocation=()",
        "strict-transport-security": "max-age=63072000; includeSubDomains",
        "content-security-policy": csp,
        "cross-origin-opener-policy": "same-origin-allow-popups",
      },
      continue: true,
    },
    // Previews and the *.vercel.app address are copies of the site: only the public
    // domain is indexed (canonical links name it too).
    {
      src: "^/(.*)$",
      missing: [{ type: "host", value: SITE_HOST }],
      headers: NOINDEX,
      continue: true,
    },
    { src: "^/assets/(.*)$", headers: IMMUTABLE, continue: true },
    // Home banner sizes: versioned names, never overwritten (scripts/make-hero-images.sh).
    { src: "^/brand/hero/(.*)$", headers: IMMUTABLE, continue: true },
    // The admin console (signed-in admins only, checked by the app and on every admin
    // API call) stays out of search results.
    {
      src: "^/ccadmingo(?:/.*)?$",
      headers: { "x-robots-tag": "noindex, nofollow" },
      continue: true,
    },
    { src: `^(?:${PRIVATE_PAGES.join("|")})/?$`, headers: NOINDEX, continue: true },
    // /admin, /admin/..., /administrator and the like are not the console: the home
    // page, before any of the app loads. Temporary, so browsers don't keep it forever.
    { src: "^/admin[^/]*(?:/.*)?$", status: 307, headers: { Location: HOME_PATH } },
    { src: "^/api(/.*)?$", dest: "/api" },
    // Built from the database by the API (server/routes/sitemap.ts).
    { src: "^/sitemap(?:-[a-z0-9-]+)?\\.xml$", dest: "/api" },
    // The site's root is the home page (the DIU marketplace). Its old address /diu and
    // the files behind pages have no address of their own.
    { src: "^/(?:index\\.html|diu\\.html|diu/?)$", status: 308, headers: { Location: HOME_PATH } },
    // One address per page: no trailing slash.
    { src: "^/(.+)/$", status: 308, headers: { Location: "/$1" } },
    // The home page, with its header and banner already in the HTML.
    { src: "^/$", dest: "/diu.html" },
    // Listings and stores: their HTML comes from the API with their own head tags and a
    // 404 when they aren't public (server/routes/seoPages.ts).
    { src: "^/(?:products|stores)/[^/]+$", dest: "/api" },
    {
      src: "^/(?:preowned|basha)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
      dest: "/api",
    },
    // Fixed public pages the build wrote with their own head tags (vite.config.ts).
    // Pages with a query (a category) come first, so they win over the plain page.
    ...[...seoPages]
      .sort((a, b) => Number(!!b.query) - Number(!!a.query))
      .map((p) => ({
        src: `^${routePattern(p.path)}$`,
        ...(p.query ? { has: [{ type: "query", key: p.query[0], value: p.query[1] }] } : {}),
        dest: p.file,
      })),
    { handle: "filesystem" },
    // The app's own pages.
    { src: known, dest: "/index.html" },
    // Anything else: the app's "page not found", with a real 404.
    { src: "^/(.*)$", dest: "/index.html", status: 404 },
  ];
}
