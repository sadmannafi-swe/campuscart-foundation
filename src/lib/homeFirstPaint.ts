// Relative imports only: vite.config.ts loads this file, without the app's "@/" alias.
import { brandAssets, HOME_HEADING, LOGO_ALT } from "./brand";
import { FIRST_PAINT_ATTR } from "./firstPaintFlag";
import { HEAD_DEFAULT_ATTR } from "./headDefaults";
import {
  HERO_ALT,
  HERO_AVIF_SRCSET,
  HERO_FALLBACK,
  HERO_HEIGHT,
  HERO_PHOTO_CLASS,
  HERO_SIZES,
  HERO_WEBP_SRCSET,
  HERO_WIDTH,
} from "./heroImage";
import {
  HEADER_CLASS,
  HEADER_ROW_CLASS,
  HEADER_SEARCH_ROW_CLASS,
  HOME_BANNER_CLASS,
  HOME_PAGE_CLASS,
  SEARCH_BAR_CLASS,
  SEARCH_FIELD_CLASS,
  SEARCH_INPUT_CLASS,
  SITE_LAYOUT_CLASS,
  SITE_MAIN_CLASS,
} from "./layoutClasses";
import { HOME_DESCRIPTION, HOME_TITLE } from "./seo";

/**
 * The home page's first paint, before any JavaScript has run.
 *
 * On a phone the app's code takes seconds to download and start, and the page stays
 * blank until it has. So the build also writes dist/diu.html (vite.config.ts):
 * index.html with this markup inside #root, served for / and /diu
 * (scripts/build-vercel.mjs). The markup is the header bar with the logo and the campus
 * banner, placed exactly where the app puts them (src/lib/layoutClasses.ts). The banner,
 * the page's largest image, paints as soon as the HTML, CSS and photo arrive.
 *
 * React replaces the markup on its first render. When FIRST_PAINT_ATTR is on <html>,
 * src/main.tsx renders only once the page's code has loaded, so the banner never blinks
 * out in between. The attribute also tells styles.css that the banner and logo are
 * already on screen: this copy holds still, and the app's copies skip their entrance
 * animations.
 */
export { FIRST_PAINT_ATTR };

/** Marks the static markup, whose animations styles.css switches off. */
export const PRERENDERED_ATTR = "data-prerendered";

const attr = (value: string | number) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/** The logo as Logo.tsx renders it in the header, without the animated flower layer. */
function logo() {
  const img = (src: string, cls: string) =>
    `<img src="${attr(src)}" width="512" height="512" alt="${attr(LOGO_ALT)}" class="${cls}">`;
  return (
    `<a href="/diu" class="inline-flex shrink-0 items-center" aria-label="DIU CampusCart home">` +
    `<span class="cc-logo relative inline-flex">` +
    img(brandAssets.logo, "cc-logo-base w-auto object-contain dark:hidden h-9 lg:h-10") +
    img(brandAssets.logoDark, "cc-logo-base hidden w-auto object-contain dark:block h-9 lg:h-10") +
    `</span></a>`
  );
}

/**
 * The search bar's empty frame, the same size as SearchBar.tsx. It is not a working
 * field: anything typed before the app starts would be lost when React replaces it.
 */
function searchFrame() {
  return (
    `<div class="${SEARCH_BAR_CLASS}"><div class="${SEARCH_FIELD_CLASS}">` +
    `<div class="${SEARCH_INPUT_CLASS}"></div></div></div>`
  );
}

/** The campus banner as HomeBanner (src/routes/diu.tsx) renders it with no event. */
function banner() {
  return (
    `<div class="${HOME_BANNER_CLASS}"><picture class="block size-full">` +
    `<source type="image/avif" srcset="${attr(HERO_AVIF_SRCSET)}" sizes="${attr(HERO_SIZES)}">` +
    `<source type="image/webp" srcset="${attr(HERO_WEBP_SRCSET)}" sizes="${attr(HERO_SIZES)}">` +
    `<img src="${attr(HERO_FALLBACK)}" width="${HERO_WIDTH}" height="${HERO_HEIGHT}" alt="${attr(HERO_ALT)}"` +
    ` class="${HERO_PHOTO_CLASS}" fetchpriority="high">` +
    `</picture></div>`
  );
}

/**
 * Static markup for #root, with no whitespace between tags: the header, the page's
 * visually hidden heading (as src/routes/diu.tsx renders it) and the banner.
 * The header shows the logo and, below lg, the search bar's row, whose height moves the
 * banner down. From lg the search bar shares the logo's row, which has a fixed height,
 * so it is left out: the app may give it little room there.
 */
export function homeFirstPaintMarkup(): string {
  return (
    `<div class="${SITE_LAYOUT_CLASS}" ${PRERENDERED_ATTR}>` +
    `<header class="${HEADER_CLASS}"><div class="container-page">` +
    `<div class="${HEADER_ROW_CLASS}">${logo()}</div>` +
    `<div class="${HEADER_SEARCH_ROW_CLASS}">${searchFrame()}</div>` +
    `</div></header>` +
    `<main class="${SITE_MAIN_CLASS}"><div class="${HOME_PAGE_CLASS}">` +
    `<h1 class="sr-only">${attr(HOME_HEADING)}</h1>` +
    banner() +
    `</div></main></div>`
  );
}

const EMPTY_ROOT = '<div id="root"></div>';

/** What link previews of / and /diu show: the home page's own title and description. */
export const HOME_HEAD_DEFAULTS: ReadonlyArray<readonly [name: string, value: string]> = [
  ["title", HOME_TITLE],
  ["description", HOME_DESCRIPTION],
  ["og:title", HOME_TITLE],
  ["og:description", HOME_DESCRIPTION],
];

/** The page with index.html's default tag of this name (src/lib/headDefaults.ts) set to value. */
function withHeadDefault(html: string, name: string, value: string): string {
  const tag =
    name === "title"
      ? /<title\b[^>]*>[^<]*<\/title>/g
      : new RegExp(`<meta\\s[^>]*\\b(?:name|property)="${name}"[^>]*>`, "g");
  const found = html.match(tag) ?? [];
  if (found.length !== 1 || !found[0]!.includes(HEAD_DEFAULT_ATTR))
    throw new Error(`index.html must have exactly one default ${name}`);
  return html.replace(tag, (t) =>
    name === "title"
      ? t.replace(/>[^<]*</, () => `>${attr(value)}<`)
      : t.replace(/(\scontent=")[^"]*"/, (_m, start: string) => `${start}${attr(value)}"`),
  );
}

/**
 * diu.html from the built index.html: the same document with the home page's title and
 * description, plus the first paint.
 */
export function withHomeFirstPaint(indexHtml: string): string {
  if (indexHtml.split(EMPTY_ROOT).length !== 2)
    throw new Error(`index.html must contain ${EMPTY_ROOT} exactly once`);
  const htmlTag = /<html(\s[^>]*)?>/;
  if (!htmlTag.test(indexHtml)) throw new Error("index.html has no <html> tag");
  return HOME_HEAD_DEFAULTS.reduce(
    (html, [name, value]) => withHeadDefault(html, name, value),
    indexHtml,
  )
    .replace(htmlTag, (_tag, attrs?: string) => `<html${attrs ?? ""} ${FIRST_PAINT_ATTR}>`)
    .replace(EMPTY_ROOT, () => `<div id="root">${homeFirstPaintMarkup()}</div>`);
}
