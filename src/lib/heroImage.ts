/**
 * The DIU campus photo on the marketplace home, in the sizes the banner needs.
 *
 * Files live in public/brand/hero (made from public/brand/diu-campus-banner.jpg by
 * scripts/make-hero-images.sh) and are cached as immutable, so they are never
 * overwritten: a new photo gets a new HERO_VERSION.
 *
 * index.html preloads the AVIF set on the home page, with exactly this srcset and
 * sizes so the browser reuses the preloaded file (src/lib/heroImage.test.ts checks).
 */
export const HERO_VERSION = "v1";
const WIDTHS = [640, 828, 1080, 1280, 1600] as const;

const srcset = (ext: "avif" | "webp") =>
  WIDTHS.map((w) => `/brand/hero/diu-campus-${HERO_VERSION}-${w}.${ext} ${w}w`).join(", ");

export const HERO_AVIF_SRCSET = srcset("avif");
export const HERO_WEBP_SRCSET = srcset("webp");

/** The banner's width: the page container minus its padding (container-page in styles.css). */
export const HERO_SIZES =
  "(min-width: 1344px) 1280px, (min-width: 1280px) calc(100vw - 4rem), (min-width: 768px) calc(100vw - 3rem), calc(100vw - 2rem)";

/** For browsers without AVIF or WebP. */
export const HERO_FALLBACK = "/brand/diu-campus-banner.jpg";
export const HERO_WIDTH = 1600;
export const HERO_HEIGHT = 960;
export const HERO_ALT = "Daffodil International University campus";
/** hero-pan: the photo is taller than the banner and pans slowly (styles.css). */
export const HERO_PHOTO_CLASS = "hero-photo hero-pan size-full object-cover";
