import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dropReplacedDefaults, HEAD_DEFAULT_ATTR, watchHeadDefaults } from "./headDefaults";

const A = HEAD_DEFAULT_ATTR;

/** Just enough of <head> for the code under test: <title>, <meta> and <link> children. */
class FakeHead {
  children: FakeTag[] = [];
  add(localName: string, attrs: Record<string, string> = {}) {
    this.children.push(new FakeTag(this, localName, attrs));
    return this;
  }
  querySelectorAll(selector: string) {
    expect(selector).toContain("title, meta");
    return this.children.filter((t) => t.localName === "title" || t.localName === "meta");
  }
  /** What is left, as "name" for the page's own tags and "name*" for defaults. */
  labels() {
    return this.children.map((t) => {
      const name = t.attrs["name"] ?? t.attrs["property"] ?? t.localName;
      return A in t.attrs ? `${name}*` : name;
    });
  }
}

class FakeTag {
  constructor(
    private head: FakeHead,
    public localName: string,
    public attrs: Record<string, string>,
  ) {}
  getAttribute(name: string) {
    return this.attrs[name] ?? null;
  }
  hasAttribute(name: string) {
    return name in this.attrs;
  }
  remove() {
    this.head.children.splice(this.head.children.indexOf(this), 1);
  }
}

/** index.html's head as it ships: defaults, plus tags the app never replaces. */
const shippedHead = () =>
  new FakeHead()
    .add("meta", { charset: "utf-8" })
    .add("title", { [A]: "" })
    .add("meta", { name: "description", [A]: "" })
    .add("meta", { name: "theme-color" })
    .add("meta", { property: "og:title", [A]: "" })
    .add("meta", { property: "og:image", [A]: "" })
    .add("meta", { property: "og:image:width", [A]: "og:image" })
    .add("meta", { name: "twitter:image", [A]: "og:image" })
    .add("link", { rel: "icon" });

describe("index.html's head defaults", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("go as the page renders its own tags, and only then", () => {
    const head = shippedHead();
    expect(dropReplacedDefaults(head as unknown as ParentNode)).toBe(6);
    expect(head.children).toHaveLength(9);

    // Every page renders a title and a description (the root route's, at least).
    head.add("title").add("meta", { name: "description", content: "A page" });
    expect(dropReplacedDefaults(head as unknown as ParentNode)).toBe(4);
    expect(head.labels()).toEqual([
      "meta",
      "theme-color",
      "og:title*",
      "og:image*",
      "og:image:width*",
      "twitter:image*",
      "link",
      "title",
      "description",
    ]);

    // A listing's own photo: the default image's size and Twitter copy go with it.
    head.add("meta", { property: "og:image", content: "https://example.test/p.webp" });
    expect(dropReplacedDefaults(head as unknown as ParentNode)).toBe(1);
    head.add("meta", { property: "og:title", content: "A listing" });
    expect(dropReplacedDefaults(head as unknown as ParentNode)).toBe(0);
    expect(head.labels()).toEqual([
      "meta",
      "theme-color",
      "link",
      "title",
      "description",
      "og:image",
      "og:title",
    ]);
  });

  it("are watched from startup until none is left", () => {
    const observers: FakeObserver[] = [];
    class FakeObserver {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(public callback: () => void) {
        observers.push(this);
      }
    }
    vi.stubGlobal("MutationObserver", FakeObserver);

    const head = new FakeHead().add("title", { [A]: "" });
    watchHeadDefaults(head as unknown as HTMLHeadElement);
    expect(observers).toHaveLength(1);
    expect(observers[0]!.observe).toHaveBeenCalledWith(head, { childList: true });

    head.add("meta", { name: "description", content: "Not a title" });
    observers[0]!.callback();
    expect(observers[0]!.disconnect).not.toHaveBeenCalled();
    head.add("title");
    observers[0]!.callback();
    expect(observers[0]!.disconnect).toHaveBeenCalledOnce();
    expect(head.labels()).toEqual(["description", "title"]);

    // A head without defaults needs no watching.
    watchHeadDefaults(new FakeHead().add("title") as unknown as HTMLHeadElement);
    expect(observers).toHaveLength(1);
  });

  it("are index.html's title, description and social tags, and nothing else", () => {
    const html = readFileSync("index.html", "utf8");
    const head = html.slice(0, html.indexOf("</head>"));
    const tags = [...head.matchAll(/<(title|meta)\b([^>]*?)\/?>/g)].map((m) => {
      const attrs = Object.fromEntries(
        [...m[2]!.matchAll(/([a-z:-]+)(?:="([^"]*)")?/g)].map((a) => [a[1]!, a[2] ?? ""]),
      );
      return { name: m[1] === "title" ? "title" : (attrs["name"] ?? attrs["property"]), attrs };
    });
    const defaults = tags.filter((t) => A in t.attrs);
    expect(defaults.map((t) => t.name)).toEqual([
      "title",
      "description",
      "og:type",
      "og:title",
      "og:description",
      "og:image",
      "og:image:width",
      "og:image:height",
      "twitter:card",
      "twitter:image",
    ]);
    // The image's size and the Twitter copy of it go when a page brings its own image.
    expect(
      Object.fromEntries(defaults.filter((t) => t.attrs[A]).map((t) => [t.name, t.attrs[A]])),
    ).toEqual({
      "og:image:width": "og:image",
      "og:image:height": "og:image",
      "twitter:image": "og:image",
    });
    // Every other <meta> stays: the app never renders its own.
    expect(
      tags.filter((t) => !(A in t.attrs)).map((t) => t.name ?? Object.keys(t.attrs)[0]),
    ).toEqual(["charset", "viewport", "theme-color"]);
  });

  it("are watched before the app's first render, by a file that imports nothing", () => {
    const main = readFileSync("src/main.tsx", "utf8");
    expect(main).toMatch(
      /import \{[^}]*\bwatchHeadDefaults\b[^}]*\} from "\.\/lib\/headDefaults";/,
    );
    expect(main.indexOf("watchHeadDefaults();")).toBeGreaterThan(0);
    expect(main.indexOf("watchHeadDefaults();")).toBeLessThan(main.indexOf("createRoot("));
    expect(readFileSync("src/lib/headDefaults.ts", "utf8")).not.toMatch(/\bimport\b|\bfrom\s+["']/);
  });
});
