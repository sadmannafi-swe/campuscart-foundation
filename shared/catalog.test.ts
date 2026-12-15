import { describe, expect, it } from "vitest";
import { parseProductSlug, productSlug, slugify } from "./catalog";

describe("product links", () => {
  it("keeps English names as they were", () => {
    expect(productSlug("HP Laptop 15s (2023)", "1a2b3c4d-0000")).toBe(
      "hp-laptop-15s-2023-1a2b3c4d",
    );
  });

  it("spells Bangla names in Latin letters instead of falling back to 'listing'", () => {
    const slug = productSlug("রান্নার বই", "1a2b3c4d-0000");
    expect(slug).toMatch(/^[a-z0-9-]+-1a2b3c4d$/);
    expect(slug).not.toMatch(/^listing-/);
    expect(slug.startsWith("rannar-")).toBe(true);
    expect(parseProductSlug(slug)).toEqual({ name: slugify("রান্নার বই"), idPrefix: "1a2b3c4d" });
  });

  it("falls back to 'listing' only when nothing is left", () => {
    expect(productSlug("★★★", "1a2b3c4d-0000")).toBe("listing-1a2b3c4d");
  });
});
