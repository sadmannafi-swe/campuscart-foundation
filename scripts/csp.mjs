// Content-Security-Policy for the static SPA. Built from the final index.html so
// the inline theme script is allowed by its exact hash (no 'unsafe-inline').
import { createHash } from "node:crypto";

/**
 * sha256 source expressions for every inline <script> (no src) in the HTML. Structured
 * data (type="application/ld+json") is never run, so CSP doesn't apply to it and pages
 * may differ in it.
 */
export function inlineScriptHashes(html) {
  const hashes = [];
  for (const m of html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
    if (/\ssrc\s*=/i.test(m[1] ?? "")) continue;
    if (/\stype\s*=\s*"application\/ld\+json"/i.test(m[1] ?? "")) continue;
    hashes.push(`'sha256-${createHash("sha256").update(m[2]).digest("base64")}'`);
  }
  return hashes;
}

export function buildCsp(html) {
  return [
    "default-src 'self'",
    // Google Analytics (src/lib/analytics.ts) loads gtag.js from googletagmanager.com.
    ["script-src 'self'", ...inlineScriptHashes(html), "https://www.googletagmanager.com"].join(
      " ",
    ),
    // Radix/recharts set inline styles; styles cannot run script.
    "style-src 'self' 'unsafe-inline'",
    // Fonts are self-hosted (src/assets/fonts).
    "font-src 'self'",
    // Product and avatar photos come from Cloudinary; older listings may use other
    // https hosts, and images cannot execute script.
    "img-src 'self' data: blob: https:",
    // Uploads go straight to Cloudinary; GA sends its hits to the google-analytics hosts.
    "connect-src 'self' https://api.cloudinary.com https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
    // BashaLagbe map previews.
    "frame-src https://www.google.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "upgrade-insecure-requests",
  ].join("; ");
}
