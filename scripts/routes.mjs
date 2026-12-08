// Vercel routing for the Build Output API (config.json "routes"), kept out of
// build-vercel.mjs so tests can walk it (server/vercelRoutes.test.ts). Vercel checks the
// routes top to bottom: rules with `continue` only add headers; the first other match
// answers (a redirect, or the file/function in `dest`).

/** The home page: where every /admin address goes (the console itself is /ccadmingo). */
export const HOME_PATH = "/diu";

const IMMUTABLE = { "cache-control": "public, max-age=31536000, immutable" };

export function vercelRoutes(csp) {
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
    // /admin, /admin/..., /administrator and the like are not the console: the home
    // page, before any of the app loads. Temporary, so browsers don't keep it forever.
    { src: "^/admin[^/]*(?:/.*)?$", status: 307, headers: { Location: HOME_PATH } },
    { src: "^/api(/.*)?$", dest: "/api" },
    // Built from the database by the API (server/routes/sitemap.ts).
    { src: "^/sitemap\\.xml$", dest: "/api" },
    // The home page, with its header and banner already in the HTML.
    { src: "^/(diu/?)?$", dest: "/diu.html" },
    { handle: "filesystem" },
    { src: "^/(.*)$", dest: "/index.html" },
  ];
}
