import { describe, expect, it } from "vitest";
import { checkCustomCategory, repeatedCategory } from "./categories";
import {
  LISTED_PRODUCT_CATEGORIES,
  productCategoryLabel,
  productCategoryName,
  toProductCategory,
} from "./catalog";
import { STORE_CATEGORIES, storeCategoryLabel } from "./universities";
import { PREOWNED_CATEGORIES, preownedCategoryLabel } from "./types";

const listed = LISTED_PRODUCT_CATEGORIES;
const value = (raw: unknown) => {
  const r = checkCustomCategory(raw, listed);
  return "value" in r ? r.value : null;
};
const error = (raw: unknown) => {
  const r = checkCustomCategory(raw, listed);
  return "error" in r ? r.error : null;
};

describe("custom (Others) category names", () => {
  it("accepts and tidies a real category name", () => {
    expect(value("Musical instruments")).toBe("Musical instruments");
    expect(value("  musical   instruments ")).toBe("Musical instruments");
    expect(value("Arts & crafts")).toBe("Arts & crafts");
    expect(value("3D printing")).toBe("3D printing");
    expect(value("Kids' toys (0-5)")).toBe("Kids' toys (0-5)");
    expect(value("বাদ্যযন্ত্র")).toBe("বাদ্যযন্ত্র");
  });

  it("needs a name of 2 to 40 characters with a letter in it", () => {
    expect(error("")).toBe("Name the category.");
    expect(error("   ")).toBe("Name the category.");
    expect(error(null)).toBe("Name the category.");
    expect(error(42)).toBe("Name the category.");
    expect(error("a")).toMatch(/at least 2/);
    expect(error("x".repeat(41))).toMatch(/at most 40/);
    expect(error("1234")).toMatch(/letters/);
    expect(error("01712345678")).toMatch(/letters/);
  });

  it("refuses links, markup and symbols", () => {
    for (const bad of [
      "<script>",
      "https://x.io",
      "a@b.com",
      "www.shop.com",
      "Books; drop",
      "Café ☕",
      "a\u0000b",
    ])
      expect(error(bad), bad).toMatch(/letters and numbers/);
  });

  it("refuses names that say nothing", () => {
    for (const vague of ["Other", "others", "OTHERS", "Misc", "N/A", "none", "Items", "and"])
      expect(error(vague), vague).toMatch(/what kind of item/);
  });

  it("refuses a listed category in any form", () => {
    expect(error("Electronics")).toBe("“Electronics” is already a category. Choose it instead.");
    for (const [name, category] of [
      ["electronic", "Electronics"],
      ["ELECTRONICS", "Electronics"],
      ["Elecronics", "Electronics"],
      ["Stationary", "Stationery"],
      ["Notes & Textbooks", "Textbooks & Notes"],
      ["textbooks and notes", "Textbooks & Notes"],
      ["Notes", "Textbooks & Notes"],
      ["Snacks", "Food & Snacks"],
      ["Fitness", "Sports & Fitness"],
      ["Student services", "Student Services"],
    ])
      expect(repeatedCategory(name!, listed), name).toBe(category);
  });

  it("allows names that only share a word with a listed category", () => {
    for (const name of ["Musical instruments", "Electronic repair", "Board games", "Food delivery"])
      expect(repeatedCategory(name, listed), name).toBeNull();
    // a short word is never matched by a typo
    expect(repeatedCategory("Foot", listed)).toBeNull();
  });
});

describe("product categories", () => {
  it("knows every listed slug and Others", () => {
    expect(productCategoryName("electronics")).toBe("Electronics");
    expect(productCategoryName("others")).toBe("Others");
    expect(productCategoryName("constructor")).toBeUndefined();
    expect(productCategoryName("__proto__")).toBeUndefined();
    expect(listed).not.toContain("Others");
    expect(listed).toHaveLength(9);
    expect(listed).toContain("Home & Living");
  });

  it("reads a slug or a display name in any case", () => {
    expect(toProductCategory("electronics")).toBe("electronics");
    expect(toProductCategory(" Textbooks & Notes ")).toBe("textbooks");
    expect(toProductCategory("OTHERS")).toBe("others");
    expect(toProductCategory("gadgets")).toBeNull();
    expect(toProductCategory("toString")).toBeNull();
  });

  it("labels a listing by the seller's own name only for Others", () => {
    expect(productCategoryLabel("others", "Musical instruments")).toBe("Musical instruments");
    expect(productCategoryLabel("others", null)).toBe("Others");
    expect(productCategoryLabel("electronics", "ignored")).toBe("Electronics");
    // older listings with a category that isn't listed keep showing it
    expect(productCategoryLabel("Gadgets")).toBe("Gadgets");
  });
});

describe("store and Pre-Owned categories", () => {
  it("offer Others / Other once and label custom names", () => {
    expect(STORE_CATEGORIES.filter((c) => c === "Others")).toHaveLength(1);
    expect(PREOWNED_CATEGORIES.filter((c) => c === "Other")).toHaveLength(1);
    expect(storeCategoryLabel({ category: "Others", category_other: "Handmade" })).toBe("Handmade");
    expect(storeCategoryLabel({ category: "Others" })).toBe("Others");
    expect(storeCategoryLabel({ category: "Electronics", category_other: "x" })).toBe(
      "Electronics",
    );
    expect(preownedCategoryLabel({ category: "Other", category_other: "Board games" })).toBe(
      "Board games",
    );
    expect(preownedCategoryLabel({ category: "Other", category_other: null })).toBe("Other");
  });
});
