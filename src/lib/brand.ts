/**
 * Brand and campus logos are static files in /public/brand.
 * Missing files fall back to a text badge (see BrandImage).
 */
export const LOGO_ALT = "DIU CampusCart — Your Campus. Your Marketplace.";

/**
 * The home page's heading, for screen readers and search engines: the page opens with a
 * photo banner, so it is visually hidden. Here (no imports) so the prerendered first
 * paint (homeFirstPaint.ts) shows the same text.
 */
export const HOME_HEADING =
  "CampusCart — the DIU marketplace to buy, sell and shop at Daffodil International University";

export const brandAssets = {
  logo: "/brand/campuscart-logo.png",
  /** Same logo with cream lettering, for dark mode. */
  logoDark: "/brand/campuscart-logo-dark.png",
  mainLogo: "/brand/campuscart-main-logo.png",
  diu: "/brand/diu.png",
  nsu: "/brand/nsu.png",
  brac: "/brand/brac.png",
  du: "/brand/du.jpg",
  ewu: "/brand/ewu.jpg",
} as const;
