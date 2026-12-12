import type { JSX } from "react";
// Relative imports only: src/lib/homeFirstPaint.ts uses this file at build time.
import {
  absoluteUrl,
  DEFAULT_OG_IMAGE,
  HOME_DESCRIPTION,
  HOME_TITLE,
  homeJsonLd,
  homeSeo,
  metaDescription,
  plainText,
  STATIC_SEO,
  type PageSeo,
} from "../../shared/seo";
import { SITE_ORIGIN } from "../../shared/site";
import { brandAssets, HOME_HEADING } from "./brand";

// Route head() functions are part of the app's first download, so this module stays
// small: the heads of seller listings and stores (src/lib/listingSeo.ts) are built in
// their pages' loaders, which load with the page. What each page says lives in
// shared/seo.ts, which the API and the build use too.

type MetaTag = JSX.IntrinsicElements["meta"];
type LinkTag = JSX.IntrinsicElements["link"];

/** What a route's head() returns. */
export interface PageHead {
  meta: MetaTag[];
  links?: LinkTag[];
}

/**
 * The public site (shared/site.ts). Canonical links and structured data name this address
 * whichever one served the page (a preview, localhost), so search engines credit a single
 * site.
 */
export { SITE_ORIGIN };
export { absoluteUrl, metaDescription, plainText, HOME_TITLE, HOME_DESCRIPTION, HOME_HEADING };
export type { PageSeo };

/** head() link naming the page's one address, whatever query string it was opened with. */
export const canonical = (path: string): LinkTag => ({ rel: "canonical", href: absoluteUrl(path) });

/** Keeps a page out of search results; its links are still followed. */
export const NOINDEX: MetaTag = { name: "robots", content: "noindex" };

/**
 * Structured data (JSON-LD) as a head() meta entry. TanStack Router renders it as
 * <script type="application/ld+json"> with "<", ">" and "&" escaped, so a listing's text
 * can't end the element, and the browser never runs it.
 */
export const jsonLd = (data: Record<string, unknown>): MetaTag =>
  ({ "script:ld+json": data }) as unknown as MetaTag;

/** A page's search and sharing details (shared/seo.ts) as head() tags. */
export function pageHead(seo: PageSeo): PageHead {
  const url = seo.path ? absoluteUrl(seo.path) : null;
  const image = seo.image ?? DEFAULT_OG_IMAGE;
  return {
    meta: [
      { title: seo.title },
      { name: "description", content: seo.description },
      ...(seo.noindex ? [NOINDEX] : []),
      { property: "og:type", content: seo.ogType ?? "website" },
      { property: "og:title", content: seo.title },
      { property: "og:description", content: seo.description },
      ...(url ? [{ property: "og:url", content: url }] : []),
      ...(seo.image ? [{ property: "og:image", content: image }] : []),
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: seo.title },
      { name: "twitter:description", content: seo.description },
      ...(seo.image ? [{ name: "twitter:image", content: image }] : []),
      ...(seo.jsonLd ?? []).map(jsonLd),
    ],
    links: url ? [{ rel: "canonical", href: url }] : [],
  };
}

/** head() of a fixed public page (shared/seo.ts STATIC_SEO). */
export const staticHead = (path: keyof typeof STATIC_SEO & string): PageHead =>
  pageHead(STATIC_SEO[path]!);

// ---- Home ------------------------------------------------------------------------

/** The site's name and owner, on the home page. */
export const homeSchema = () => homeJsonLd(brandAssets.mainLogo);

export const homeHead = (): PageHead => pageHead(homeSeo(brandAssets.mainLogo));
