import type { JSX } from "react";
// Relative imports only: src/lib/homeFirstPaint.ts uses this file at build time.
import { brandAssets, HOME_HEADING } from "./brand";

// Route head() functions are part of the app's first download, so this module stays
// small: the heads of seller listings and stores (src/lib/listingSeo.ts) are built in
// their pages' loaders, which load with the page.

type MetaTag = JSX.IntrinsicElements["meta"];
type LinkTag = JSX.IntrinsicElements["link"];

/** What a route's head() returns. */
export interface PageHead {
  meta: MetaTag[];
  links?: LinkTag[];
}

/**
 * The public site. Canonical links and structured data name this address whichever one
 * served the page (a preview, localhost), so search engines credit a single site. With a
 * custom domain, change it here, in index.html (og:image) and in the SITE_URL setting.
 */
export const SITE_ORIGIN = "https://campuscart-foundation.vercel.app";

/** The public address of a path on this site. */
export const absoluteUrl = (path: string) => `${SITE_ORIGIN}${path}`;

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

/** Whitespace collapsed to single spaces, trimmed. */
export const plainText = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * Text for a meta description: whitespace collapsed, at most `max` characters. Longer
 * text is cut between words and ends with "…".
 */
export function metaDescription(text: string, max = 160): string {
  const flat = plainText(text);
  if (flat.length <= max) return flat;
  const room = flat.slice(0, max - 1);
  const space = room.lastIndexOf(" ");
  const words = space >= max / 2 ? room.slice(0, space) : room;
  return `${words.replace(/[\s.,;:!?—–-]+$/, "")}…`;
}

// ---- Home ------------------------------------------------------------------------

export const HOME_TITLE = "DIU CampusCart — The DIU Student Marketplace";
export const HOME_DESCRIPTION =
  "DIU CampusCart is the student marketplace of Daffodil International University, Bangladesh. Buy and sell textbooks, electronics and hostel essentials on campus.";
export { HOME_HEADING };

/**
 * The site's name and owner, on the home page: Google takes a site's name from the
 * home page it reaches from the domain's root (/ leads to /diu).
 */
export function homeJsonLd(): Record<string, unknown> {
  const site = `${SITE_ORIGIN}/`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${site}#website`,
        name: "DIU CampusCart",
        alternateName: ["CampusCart", "CampusCart DIU"],
        url: site,
        publisher: { "@id": `${site}#organization` },
      },
      {
        "@type": "Organization",
        "@id": `${site}#organization`,
        name: "CampusCart",
        url: site,
        logo: absoluteUrl(brandAssets.mainLogo),
      },
    ],
  };
}

export function homeHead(): PageHead {
  return {
    meta: [
      { title: HOME_TITLE },
      { name: "description", content: HOME_DESCRIPTION },
      { property: "og:title", content: HOME_TITLE },
      { property: "og:description", content: HOME_DESCRIPTION },
      { property: "og:url", content: absoluteUrl("/diu") },
      jsonLd(homeJsonLd()),
    ],
    links: [canonical("/diu")],
  };
}
