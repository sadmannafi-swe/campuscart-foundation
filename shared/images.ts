/**
 * Cloudinary renditions: the browser picks the smallest copy that is still sharp on its
 * screen (srcset + sizes), in the best format it supports (f_auto: AVIF/WebP). Shared, so
 * the product page's server-rendered preload names exactly the file the <img> will use.
 */

const UPLOAD = "/image/upload/";

/** A resized, compressed copy of a Cloudinary upload; other addresses come back as is. */
export function cloudThumb(url: string, width: number): string {
  return url.includes(UPLOAD)
    ? url.replace(UPLOAD, `${UPLOAD}c_limit,w_${width},q_auto,f_auto/`)
    : url;
}

/** srcset of Cloudinary copies at these widths, or undefined for any other address. */
export function cloudSrcSet(url: string | null | undefined, widths: readonly number[]) {
  if (!url || !url.includes(UPLOAD)) return undefined;
  return widths.map((w) => `${cloudThumb(url, w)} ${w}w`).join(", ");
}

/** Listing cards: two columns on phones up to six on wide screens. */
export const CARD_WIDTHS = [320, 480, 640, 800] as const;
export const CARD_SIZES =
  "(min-width: 1536px) 16vw, (min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw";

/** Wider cards (BashaLagbe: one, two or three columns). */
export const WIDE_CARD_SIZES = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw";

/** The product page's main photo: full width on phones, half the page from lg. */
export const PRODUCT_PHOTO_WIDTHS = [480, 640, 828, 1080, 1280] as const;
export const PRODUCT_PHOTO_SIZES = "(min-width: 1024px) 600px, 100vw";
export const PRODUCT_PHOTO_FALLBACK = 800;

/** Full-screen photo viewer: up to a large copy for zooming in. */
export const VIEWER_WIDTHS = [640, 1080, 1600, 2400] as const;
/** Thumbnail buttons under the product photo and in the viewer. */
export const THUMB_WIDTH = 160;
