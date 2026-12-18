// Packages the Vite SPA + Express API in Vercel's Build Output API v3 format:
//   .vercel/output/static/            ← dist/ (SPA)
//   .vercel/output/functions/api.func ← bundled Express app (Node.js)
// Routing is in routes.mjs: /api/* and /sitemap.xml go to the function; / and /diu get
// diu.html (index.html with the home page's first paint, src/lib/homeFirstPaint.ts);
// /admin addresses redirect to the home page; everything else falls back to index.html.
import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildCsp } from "./csp.mjs";
import { vercelRoutes } from "./routes.mjs";

// Mumbai, next to the MongoDB Atlas cluster. The PostgreSQL (Neon) database lives in
// Singapore, so a build for it sets CC_FUNCTION_REGION=sin1 (e.g. on Preview only while
// the migration is being tested; on Production only at the approved cutover).
const DEFAULT_REGION = "bom1";
const ALLOWED_REGIONS = ["bom1", "sin1"];
const FUNCTION_REGION = process.env.CC_FUNCTION_REGION || DEFAULT_REGION;
if (!ALLOWED_REGIONS.includes(FUNCTION_REGION))
  throw new Error(`CC_FUNCTION_REGION must be one of ${ALLOWED_REGIONS.join(", ")}`);

const out = ".vercel/output";
const fn = path.join(out, "functions/api.func");

await rm(out, { recursive: true, force: true });
await mkdir(fn, { recursive: true });
await cp("dist", path.join(out, "static"), { recursive: true });
const indexHtml = await readFile("dist/index.html", "utf8");
const csp = buildCsp(indexHtml);
// Fixed public pages written with their own head tags (vite.config.ts).
const seoPages = JSON.parse(await readFile("dist/seo/pages.json", "utf8"));
// One CSP header serves every page, so each must carry the same inline scripts.
for (const file of ["/diu.html", ...seoPages.map((p) => p.file)])
  if (buildCsp(await readFile(path.join("dist", file), "utf8")) !== csp)
    throw new Error(`dist${file} and dist/index.html must have the same inline scripts`);
// Every page the app has: any other address answers 404.
const routeTree = await readFile("src/routeTree.gen.ts", "utf8");
const appPaths = [
  ...(/fullPaths:([\s\S]*?)fileRoutesByTo/.exec(routeTree)?.[1] ?? "").matchAll(/'([^']+)'/g),
].map((m) => m[1]);
if (!appPaths.includes("/products/$productSlug"))
  throw new Error("could not read the app's pages from src/routeTree.gen.ts");

await build({
  entryPoints: ["server/vercel.ts"],
  outfile: path.join(fn, "index.mjs"),
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  minify: true,
  sourcemap: false,
  legalComments: "none",
  // The app's HTML, for listing and store pages the API serves (server/lib/spaShell.ts).
  define: { __SPA_INDEX_HTML__: JSON.stringify(indexHtml) },
  // Optional native/cloud add-ons of the MongoDB driver that we don't use.
  external: [
    "kerberos",
    "@mongodb-js/zstd",
    "snappy",
    "socks",
    "aws4",
    "mongodb-client-encryption",
    "gcp-metadata",
    "@aws-sdk/credential-providers",
  ],
  banner: {
    // CommonJS dependencies (e.g. Cloudinary) expect require/__dirname inside the ESM bundle.
    js: [
      "import { createRequire as __cr } from 'node:module';",
      "import { fileURLToPath as __f2p } from 'node:url';",
      "import { dirname as __dn } from 'node:path';",
      "const require = __cr(import.meta.url);",
      "const __filename = __f2p(import.meta.url);",
      "const __dirname = __dn(__filename);",
    ].join(" "),
  },
});

await writeFile(
  path.join(fn, ".vc-config.json"),
  JSON.stringify(
    {
      runtime: "nodejs22.x",
      handler: "index.mjs",
      launcherType: "Nodejs",
      shouldAddHelpers: false,
      maxDuration: 30,
      // Mumbai: same AWS region as the Atlas cluster (ap-south-1) and closest to our
      // users in Bangladesh. With the Build Output API this per-function setting is
      // what decides where the function runs (vercel.json "regions" mirrors it).
      regions: [FUNCTION_REGION],
    },
    null,
    2,
  ),
);
await writeFile(path.join(fn, "package.json"), JSON.stringify({ type: "module" }));

await writeFile(
  path.join(out, "config.json"),
  JSON.stringify(
    {
      version: 3,
      routes: vercelRoutes(csp, { appPaths, seoPages }),
      crons: [
        { path: "/api/cron/order-emails", schedule: "17 3 * * *" },
        // 18:05 UTC = 00:05 in Dhaka: invoices on the 1st, overdue on the 11th.
        { path: "/api/cron/billing", schedule: "5 18 * * *" },
      ],
    },
    null,
    2,
  ),
);
console.log("✓ Vercel build output written to .vercel/output");
