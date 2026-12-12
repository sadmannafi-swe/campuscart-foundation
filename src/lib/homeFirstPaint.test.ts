import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { vercelRoutes } from "../../scripts/routes.mjs";
import { brandAssets, HOME_HEADING, LOGO_ALT } from "./brand";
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
import { HEAD_DEFAULT_ATTR } from "./headDefaults";
import {
  FIRST_PAINT_ATTR,
  HOME_HEAD_DEFAULTS,
  homeFirstPaintMarkup,
  PRERENDERED_ATTR,
  withHomeFirstPaint,
} from "./homeFirstPaint";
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
import { homeHead } from "./seo";

const markup = homeFirstPaintMarkup();
const indexHtml = readFileSync("index.html", "utf8");

/** Attributes of every opening tag, in document order. */
function tags(html: string) {
  return [...html.matchAll(/<([a-z]+)((?:\s+[a-z-]+(?:="[^"]*")?)*)\s*>/g)].map((m) => ({
    name: m[1]!,
    attrs: Object.fromEntries(
      [...m[2]!.matchAll(/([a-z-]+)(?:="([^"]*)")?/g)].map((a) => [a[1]!, a[2] ?? ""]),
    ),
  }));
}

/** The head's default tags (src/lib/headDefaults.ts): name → title text or content. */
function headDefaults(html: string) {
  const head = html.slice(0, html.indexOf("</head>"));
  return Object.fromEntries(
    [...head.matchAll(/<title [^>]*>([^<]*)<\/title>|<meta\s([^>]*)>/g)]
      .filter((m) => m[0].includes(HEAD_DEFAULT_ATTR))
      .map((m) =>
        m[1] !== undefined
          ? ["title", m[1]]
          : [/(?:name|property)="([^"]*)"/.exec(m[2]!)![1], /content="([^"]*)"/.exec(m[2]!)![1]],
      ),
  );
}

/** The document with its default tags' values left out. */
const withoutDefaultValues = (html: string) =>
  html
    .replace(/(<title [^>]*>)[^<]*/, "$1")
    .replace(/<meta\s[^>]*>/g, (tag) =>
      tag.includes(HEAD_DEFAULT_ATTR) ? tag.replace(/(\scontent=")[^"]*/, "$1") : tag,
    );

const inlineScripts = (html: string) =>
  [...html.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .filter((m) => !/\ssrc=/.test(m[1] ?? ""))
    .map((m) => m[2]);

describe("home page first paint", () => {
  it("places the header and banner with the classes the app uses", () => {
    const classes = tags(markup)
      .map((t) => t.attrs["class"])
      .filter((c) => c !== undefined);
    // The elements that decide the banner's place, in order. Below lg the header has a
    // second row with the search bar, so it must be there for the banner to sit right.
    const path = [
      SITE_LAYOUT_CLASS,
      HEADER_CLASS,
      "container-page",
      HEADER_ROW_CLASS,
      HEADER_SEARCH_ROW_CLASS,
      SITE_MAIN_CLASS,
      HOME_PAGE_CLASS,
      HOME_BANNER_CLASS,
    ];
    expect(classes.filter((c) => path.includes(c))).toEqual(path);
    expect(tags(markup)[0]!.attrs).toHaveProperty(PRERENDERED_ATTR);
  });

  it("shows the search bar's frame in its own row only, with nothing to type into", () => {
    const classes = tags(markup).map((t) => t.attrs["class"]);
    const row = classes.indexOf(HEADER_SEARCH_ROW_CLASS);
    expect(classes.slice(row + 1, row + 4)).toEqual([
      SEARCH_BAR_CLASS,
      SEARCH_FIELD_CLASS,
      SEARCH_INPUT_CLASS,
    ]);
    // Not in the top row: from lg the app may leave the search bar little room there.
    expect(classes.filter((c) => c === SEARCH_FIELD_CLASS)).toHaveLength(1);
    expect(markup).not.toMatch(/<(input|form|button|textarea|select)\b/i);
  });

  it("shows exactly the banner image the app shows", () => {
    const all = tags(markup);
    const sources = all.filter((t) => t.name === "source").map((t) => t.attrs);
    expect(sources).toEqual([
      { type: "image/avif", srcset: HERO_AVIF_SRCSET, sizes: HERO_SIZES },
      { type: "image/webp", srcset: HERO_WEBP_SRCSET, sizes: HERO_SIZES },
    ]);
    const photo = all.find((t) => t.attrs["class"] === HERO_PHOTO_CLASS)!.attrs;
    expect(photo).toEqual({
      src: HERO_FALLBACK,
      width: String(HERO_WIDTH),
      height: String(HERO_HEIGHT),
      alt: HERO_ALT,
      class: HERO_PHOTO_CLASS,
      fetchpriority: "high",
    });
  });

  it("has the page's hidden heading before the banner, as the app renders it", () => {
    // Search engines and screen readers get the same <h1> before and after React starts.
    expect(markup).toContain(
      `<div class="${HOME_PAGE_CLASS}"><h1 class="sr-only">${HOME_HEADING}</h1>` +
        `<div class="${HOME_BANNER_CLASS}">`,
    );
    expect(readFileSync("src/routes/diu.tsx", "utf8")).toMatch(
      /<div className=\{HOME_PAGE_CLASS\}>\s*\{\/\*[^*]*\*\/\}\s*<h1 className="sr-only">\{HOME_HEADING\}<\/h1>\s*<HomeBanner /,
    );
  });

  it("shows the logo in both themes, from files that exist", () => {
    const logos = tags(markup).filter((t) => t.name === "img" && t.attrs["alt"] === LOGO_ALT);
    expect(logos.map((t) => t.attrs["src"])).toEqual([brandAssets.logo, brandAssets.logoDark]);
    for (const l of logos) expect(existsSync("public" + l.attrs["src"])).toBe(true);
  });

  it("is plain markup: no script, no handlers, no whitespace between tags", () => {
    expect(markup).not.toMatch(/<script/i);
    expect(markup).not.toMatch(/\son[a-z]+=/i);
    expect(markup).not.toMatch(/>\s+</);
  });

  it("diu.html is index.html plus the flag, the markup and the home page's title", () => {
    const diu = withHomeFirstPaint(indexHtml);
    expect(diu).toContain(`<html lang="en" ${FIRST_PAINT_ATTR}>`);
    expect(diu).toContain(`<div id="root">${markup}</div>`);
    expect(inlineScripts(diu)).toEqual(inlineScripts(indexHtml));
    expect(inlineScripts(indexHtml).length).toBeGreaterThan(0);
    // Link previews of / and /diu show the home page's own title and description.
    expect(headDefaults(diu)).toEqual({
      ...headDefaults(indexHtml),
      ...Object.fromEntries(HOME_HEAD_DEFAULTS),
    });
    expect(headDefaults(indexHtml)["title"]).not.toBe(headDefaults(diu)["title"]);
    // Nothing else changes.
    expect(withoutDefaultValues(diu.replace(` ${FIRST_PAINT_ATTR}`, "").replace(markup, ""))).toBe(
      withoutDefaultValues(indexHtml),
    );
  });

  it("gives diu.html the title and description the app's home page renders", () => {
    const live = new Map(
      homeHead().meta.map((m) => [
        m.title ? "title" : (m.name ?? m.property),
        m.title ?? m.content,
      ]),
    );
    expect(HOME_HEAD_DEFAULTS.length).toBe(4);
    for (const [name, value] of HOME_HEAD_DEFAULTS) expect(live.get(name), name).toBe(value);
  });

  it("refuses an index.html without exactly one default title or description", () => {
    const untagged = indexHtml.replace(`<title ${HEAD_DEFAULT_ATTR}>`, "<title>");
    expect(() => withHomeFirstPaint(untagged)).toThrow(/default title/);
    const twice = indexHtml.replace("</head>", '<meta name="description" content="x" /></head>');
    expect(() => withHomeFirstPaint(twice)).toThrow(/default description/);
  });

  it("the app's entry reads the flag from a file that imports nothing", () => {
    // main.tsx waits for the page's code only when the flag is set. Whatever the flag's
    // module imported would join the entry chunk: importing homeFirstPaint.ts there
    // split shared code into 13 more chunks.
    expect(readFileSync("src/main.tsx", "utf8")).toMatch(
      /import \{ FIRST_PAINT_ATTR \} from "\.\/lib\/firstPaintFlag";/,
    );
    expect(readFileSync("src/lib/firstPaintFlag.ts", "utf8")).not.toMatch(
      /\bimport\b|\bfrom\s+["']/,
    );
  });

  it("refuses an index.html without exactly one empty #root", () => {
    expect(() => withHomeFirstPaint(indexHtml.replace('<div id="root"></div>', ""))).toThrow();
    expect(() =>
      withHomeFirstPaint(indexHtml.replace("</body>", '<div id="root"></div></body>')),
    ).toThrow();
  });

  it("is served for /diu, where / and /diu/ redirect, like the banner preload in index.html", () => {
    const routes = vercelRoutes("");
    const at = routes.findIndex((r) => r.dest === "/diu.html");
    expect(routes[at]).toEqual({ src: "^/diu$", dest: "/diu.html" });
    const toHome = routes.findIndex((r) => r.headers?.["Location"] === "/diu" && r.status === 308);
    expect(toHome).toBeGreaterThan(-1);
    expect(toHome).toBeLessThan(at);
    for (const p of ["/", "/diu/", "/index.html", "/diu.html"])
      expect(new RegExp(routes[toHome]!.src!).test(p), p).toBe(true);
    // Before the filesystem and the index.html fallback, after the API.
    expect(at).toBeGreaterThan(routes.findIndex((r) => r.src === "^/api(/.*)?$"));
    expect(at).toBeLessThan(routes.findIndex((r) => r.handle === "filesystem"));
    const home = /^\/(diu\/?)?$/;
    for (const p of ["/", "/diu", "/diu/"]) expect(home.test(p), p).toBe(true);
    for (const p of ["/diu-x", "/diux", "/diu/x", "/products", "/diu.html", ""])
      expect(home.test(p), p).toBe(false);
  });
});
