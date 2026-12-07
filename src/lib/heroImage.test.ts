import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HERO_AVIF_SRCSET, HERO_FALLBACK, HERO_SIZES, HERO_WEBP_SRCSET } from "./heroImage";

const html = readFileSync("index.html", "utf8");
const inlineScript = /<script>([\s\S]*?)<\/script>/.exec(html)![1]!;

/** Runs index.html's inline script for a path; returns the links it added to <head>. */
function runHeadScript(pathname: string) {
  const added: Array<Record<string, string>> = [];
  const makeLink = () => {
    const link: Record<string, string> & { setAttribute?: (k: string, v: string) => void } = {};
    link.setAttribute = (k: string, v: string) => {
      link[k] = v;
    };
    return link;
  };
  const document = {
    createElement: () => makeLink(),
    head: { appendChild: (l: Record<string, string>) => added.push(l) },
    documentElement: { classList: { add() {} }, style: {} },
    querySelector: () => ({ setAttribute() {} }),
  };
  const localStorage = { getItem: () => null };
  new Function("document", "location", "localStorage", inlineScript)(
    document,
    { pathname },
    localStorage,
  );
  return added;
}

describe("home banner images", () => {
  it("every size in the srcsets exists in public/", () => {
    const urls = [HERO_AVIF_SRCSET, HERO_WEBP_SRCSET]
      .flatMap((s) => s.split(", "))
      .map((c) => c.split(" ")[0]!);
    expect(urls).toHaveLength(10);
    for (const url of [...urls, HERO_FALLBACK]) expect(existsSync("public" + url), url).toBe(true);
  });

  it("index.html preloads exactly the AVIF set the page uses, on the home page only", () => {
    for (const path of ["/", "/diu", "/diu/"]) {
      const [link, ...rest] = runHeadScript(path);
      expect(rest).toHaveLength(0);
      expect(link).toMatchObject({
        rel: "preload",
        as: "image",
        type: "image/avif",
        fetchpriority: "high",
        imagesrcset: HERO_AVIF_SRCSET,
        imagesizes: HERO_SIZES,
      });
    }
    for (const path of ["/products", "/stores/abc", "/diu-x", "/admin"]) {
      expect(runHeadScript(path)).toHaveLength(0);
    }
  });
});
