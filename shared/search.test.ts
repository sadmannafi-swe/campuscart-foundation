/**
 * Word matching shared by the API's listing search and the search bar's suggestions:
 * normalising text, reading a search, scoring one word against another.
 */
import { describe, expect, it } from "vitest";
import {
  closeWordScore,
  editDistance,
  normalizeText,
  parseSearch,
  rankTexts,
  scoreWords,
  SEARCH_MAX_LENGTH,
  SEARCH_MAX_WORDS,
  textScore,
  textWords,
  wordScore,
} from "./search";

describe("normalizing text", () => {
  it("lowercases, drops accents and apostrophes, and turns punctuation into spaces", () => {
    expect(normalizeText("  Café  Crème — Men's T-Shirt (XL)! ")).toBe(
      "cafe creme mens t shirt xl",
    );
    expect(normalizeText("USB-C/HDMI_cable")).toBe("usb c hdmi cable");
    expect(normalizeText("$where: {'$gt': ''}")).toBe("where gt");
    expect(normalizeText("((((")).toBe("");
  });

  it("reads Bangla digits as digits and keeps Bangla letters", () => {
    const bangla = normalizeText("আইফোন ১৫");
    expect(bangla).toMatch(/^\S+ 15$/);
    // Composed or decomposed vowel signs read the same.
    expect(bangla).toBe(normalizeText("আইফোন 15".normalize("NFD")));
    expect(parseSearch("আইফোন")?.words).toHaveLength(1);
  });

  it("splits words mixing letters and digits into their parts, never single letters", () => {
    expect(textWords("Apple iPhone15 Pro")).toEqual(["apple", "iphone15", "iphone", "15", "pro"]);
    expect(textWords("Galaxy S24")).toEqual(["galaxy", "s24", "24"]);
    expect(textWords("128GB")).toEqual(["128gb", "128", "gb"]);
    expect(textWords("x".repeat(100))).toEqual(["x".repeat(32)]);
  });
});

describe("reading a search", () => {
  it("keeps distinct words without filler words, unless only filler words were typed", () => {
    expect(parseSearch("The Samsung and the Galaxy")).toEqual({
      text: "the samsung and the galaxy",
      words: ["samsung", "galaxy"],
    });
    expect(parseSearch("the")).toEqual({ text: "the", words: ["the"] });
    expect(parseSearch("notes NOTES notes")?.words).toEqual(["notes"]);
  });

  it("is limited in length and words, and empty without letters or digits", () => {
    const long = parseSearch("ab ".repeat(200))!;
    expect(long.text.length).toBeLessThanOrEqual(SEARCH_MAX_LENGTH);
    const many = parseSearch("one two three four five six seven eight nine ten")!;
    expect(many.words).toHaveLength(SEARCH_MAX_WORDS);
    expect(parseSearch("")).toBeNull();
    expect(parseSearch("  .*+?^${}()|[]\\  ")).toBeNull();
  });
});

describe("edit distance", () => {
  it("counts insertions, deletions, substitutions and swapped neighbours as one edit", () => {
    expect(editDistance("galaxy", "galaxy", 2)).toBe(0);
    expect(editDistance("galxy", "galaxy", 2)).toBe(1);
    expect(editDistance("samsnug", "samsung", 2)).toBe(1);
    expect(editDistance("calculas", "calculus", 2)).toBe(1);
    expect(editDistance("kitten", "sitting", 3)).toBe(3);
  });

  it("stops once the distance is certain to be over the limit", () => {
    expect(editDistance("a", "abcdef", 2)).toBe(3);
    expect(editDistance("abcdef", "uvwxyz", 1)).toBe(2);
  });
});

describe("scoring a searched word against a listing word", () => {
  it("ranks the same word above its start, a plural, a word inside, and typos", () => {
    const scores = [
      wordScore("galaxy", "galaxy"),
      wordScore("gala", "galaxy"),
      wordScore("laptops", "laptop"),
      wordScore("phone", "iphone"),
      wordScore("calculas", "calculus"),
      wordScore("galxy", "galaxy"),
    ];
    expect(scores).toEqual([1, 0.85, 0.8, 0.6, 0.7, 0.55]);
  });

  it("allows two typos from 8 letters and a typo while a word is still being typed", () => {
    expect(wordScore("headfones", "headphones")).toBe(0.5);
    expect(wordScore("samsn", "samsung")).toBe(0.5);
    expect(wordScore("asmsung", "samsung")).toBe(0.7);
  });

  it("never lets a word with digits match with a typo: an S23 is not an S24", () => {
    expect(wordScore("s23", "s24")).toBe(0);
    expect(wordScore("m3", "m2")).toBe(0);
    expect(wordScore("128gb", "256gb")).toBe(0);
    expect(wordScore("s2", "s24")).toBe(0.85);
    expect(wordScore("s24", "s24")).toBe(1);
  });

  it("keeps short searches from matching loosely", () => {
    expect(wordScore("a", "apple")).toBe(0);
    expect(wordScore("ap", "apple")).toBe(0.85);
    expect(wordScore("pen", "open")).toBe(0);
    expect(wordScore("cat", "car")).toBe(0);
    expect(wordScore("case", "casio")).toBe(0);
    expect(wordScore("xyzzy", "galaxy")).toBe(0);
  });

  it("splits into close and typo tiers that agree with the whole score", () => {
    const pairs: Array<[string, string]> = [
      ["galaxy", "galaxy"],
      ["gal", "galaxy"],
      ["books", "book"],
      ["galxy", "galaxy"],
      ["s23", "s24"],
      ["phone", "iphone"],
      ["samsn", "samsung"],
      ["zzzz", "galaxy"],
    ];
    for (const [q, w] of pairs) {
      const digits = /\d/.test(q + w);
      expect(scoreWords(q, w, digits), `${q} ${w}`).toBe(wordScore(q, w));
      const close = closeWordScore(q, w, digits);
      expect(close === 0 || close === wordScore(q, w), `${q} ${w}`).toBe(true);
      expect(close === 0 || close >= 0.8, `${q} ${w}`).toBe(true);
    }
  });
});

describe("matching short texts (store and category suggestions)", () => {
  const categories = ["Textbooks & Notes", "Electronics", "Hostel Essentials", "Sports & Fitness"];

  it("finds a name by any of its words, partly typed or with a typo", () => {
    expect(rankTexts("hostl", categories, (c) => c)).toEqual(["Hostel Essentials"]);
    expect(rankTexts("note", categories, (c) => c)).toEqual(["Textbooks & Notes"]);
    expect(rankTexts("electornics", categories, (c) => c)).toEqual(["Electronics"]);
    expect(rankTexts("fitness sports", categories, (c) => c)).toEqual(["Sports & Fitness"]);
    expect(rankTexts("zzz", categories, (c) => c)).toEqual([]);
    expect(rankTexts("", categories, (c) => c)).toEqual([]);
  });

  it("puts the name that is the search, or starts with it, first", () => {
    const stores = ["Book Corner", "Alpha Books", "Books"];
    expect(rankTexts("books", stores, (s) => s)).toEqual(["Books", "Alpha Books", "Book Corner"]);
  });

  it("needs at least half of the searched words to match", () => {
    const q = parseSearch("gadget hub dhaka")!;
    expect(textScore(q, "Gadget Hub")).toBeGreaterThan(0);
    expect(textScore(q, "Gadget World")).toBe(0);
  });
});
