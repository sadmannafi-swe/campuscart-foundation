import { describe, expect, it } from "vitest";
import {
  categorySeo,
  categorySlugs,
  HOME_DESCRIPTION,
  HOME_TITLE,
  LIVE_UNIVERSITIES,
  STATIC_SEO,
  universitySeo,
  UNIVERSITIES_FOR_SEO,
  type PageSeo,
} from "./seo";

const pages: [string, PageSeo][] = [
  ["home", { title: HOME_TITLE, description: HOME_DESCRIPTION, path: "/diu" }],
  ...Object.entries(STATIC_SEO),
  ...categorySlugs().map((s) => [`category ${s}`, categorySeo(s)!] as [string, PageSeo]),
  ...UNIVERSITIES_FOR_SEO.map((s) => [`university ${s}`, universitySeo(s)!] as [string, PageSeo]),
];

describe("fixed pages' search details", () => {
  it("fit search results and name the brand once in the title", () => {
    for (const [name, seo] of pages) {
      expect(seo.title.length, name).toBeLessThanOrEqual(70);
      expect(seo.description.length, name).toBeLessThanOrEqual(160);
      expect(seo.description.length, name).toBeGreaterThanOrEqual(70);
      expect(seo.title.match(/CampusCart/g)?.length ?? 0, name).toBeLessThanOrEqual(1);
    }
  });

  it("are unique: no two pages share a title or a description", () => {
    const titles = pages.map(([, s]) => s.title);
    const descriptions = pages.map(([, s]) => s.description);
    expect(new Set(titles).size).toBe(titles.length);
    expect(new Set(descriptions).size).toBe(descriptions.length);
  });

  it("index only universities whose marketplace is open, and say the others are not", () => {
    for (const slug of UNIVERSITIES_FOR_SEO) {
      const seo = universitySeo(slug)!;
      expect(seo.noindex ?? false, slug).toBe(!LIVE_UNIVERSITIES.includes(slug));
      if (seo.noindex) expect(seo.title, slug).toContain("Coming Soon");
    }
    expect(universitySeo("nowhere")).toBeNull();
    expect(categorySeo("nowhere")).toBeNull();
  });

  it("make no claims the site can't back", () => {
    const text = pages
      .map(([, s]) => `${s.title} ${s.description}`)
      .join(" ")
      .toLowerCase();
    for (const claim of ["cheapest", "best price", "lowest price", "#1", "guaranteed", "24/7"])
      expect(text, claim).not.toContain(claim);
    // Blood donation: points to hospitals in an emergency, promises no donor.
    expect(STATIC_SEO["/blood"]!.description).toMatch(/emergency/i);
  });
});
