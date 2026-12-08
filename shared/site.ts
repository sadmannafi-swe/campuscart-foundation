/**
 * The site's public address. Canonical links (src/lib/seo.ts), the sitemap
 * (server/routes/sitemap.ts) and public/robots.txt name pages with it, so they agree.
 * A custom domain changes it here, in index.html (og:image, twitter:image), in
 * public/robots.txt and in the SITE_URL setting together (docs/SEO_SETUP.md); tests
 * check that the files match.
 */
export const SITE_ORIGIN = "https://campuscart-foundation.vercel.app";

/** The marketplace a first visit opens: the one search engines see. */
export const DEFAULT_MARKETPLACE = "diu";
