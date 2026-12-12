import { readFileSync } from "node:fs";

/**
 * The app's built index.html, for pages the API serves with their own head tags
 * (server/routes/seoPages.ts). scripts/build-vercel.mjs bakes it into the function as
 * __SPA_INDEX_HTML__; elsewhere (tests, a local run after `npm run build`) it is read from
 * dist/index.html, then from the source index.html.
 */
declare const __SPA_INDEX_HTML__: string | undefined;

let cached: string | null = null;

export function spaShell(): string {
  if (cached) return cached;
  const baked = typeof __SPA_INDEX_HTML__ === "string" ? __SPA_INDEX_HTML__ : undefined;
  if (baked) return (cached = baked);
  for (const file of ["dist/index.html", "index.html"]) {
    try {
      return (cached = readFileSync(file, "utf8"));
    } catch {
      /* next */
    }
  }
  throw new Error("index.html not found");
}

/** For tests: use this document as the shell. */
export function setSpaShell(html: string | null) {
  cached = html;
}
