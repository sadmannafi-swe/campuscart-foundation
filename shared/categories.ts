/**
 * "Others" categories: when none of the listed categories fits, the seller names their own.
 * One rule for the API and the forms: the name is tidied, checked, and must not repeat a
 * category that is already listed (in another word order, plural or with a small typo).
 */
import { editDistance, isStopWord, normalizeText } from "./search";

export const CUSTOM_CATEGORY_MIN = 2;
export const CUSTOM_CATEGORY_MAX = 40;

/** Letters (any script), digits, spaces and a little punctuation: & ' - / , ( ) + */
const ALLOWED = /^[\p{L}\p{M}\p{N} &'’\-/,()+]+$/u;

/** Names that say nothing about the item (compared after normalizeText). */
const VAGUE = new Set([
  "other",
  "others",
  "misc",
  "miscellaneous",
  "na",
  "n a",
  "none",
  "nothing",
  "unknown",
  "general",
  "etc",
  "various",
  "stuff",
  "thing",
  "things",
  "item",
  "items",
  "category",
  "uncategorized",
  "uncategorised",
]);

const singular = (w: string) =>
  w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;

/** The words two category names are compared by: lowercase, no "and"/"&", singular. */
function nameWords(name: string): string[] {
  return normalizeText(name)
    .split(" ")
    .filter((w) => w && !isStopWord(w))
    .map(singular);
}

/** Same word, or a one-letter slip in a long one ("stationary" for "stationery"). */
const sameWord = (a: string, b: string) =>
  a === b || (Math.min(a.length, b.length) >= 6 && editDistance(a, b, 1) <= 1);

const covers = (a: string[], b: string[]) => a.every((x) => b.some((y) => sameWord(x, y)));

/**
 * The listed category a custom name repeats, or null. A repeat has the same words in any
 * order ("Notes & Textbooks"), or is a single word of a listed name ("Notes", "Snacks").
 */
export function repeatedCategory(name: string, listed: readonly string[]): string | null {
  const words = nameWords(name);
  if (words.length === 0) return null;
  for (const option of listed) {
    const optionWords = nameWords(option);
    if (optionWords.length === 0) continue;
    const repeats =
      words.length === 1
        ? covers(words, optionWords)
        : covers(words, optionWords) && covers(optionWords, words);
    if (repeats) return option;
  }
  return null;
}

export type CustomCategoryCheck = { value: string } | { error: string };

/**
 * Checks the name a seller gives an "Others" category. `listed` are the category names
 * already offered (without "Others"). Returns the tidied name (spaces collapsed, first
 * letter capitalised) or a sentence saying what to change.
 */
export function checkCustomCategory(raw: unknown, listed: readonly string[]): CustomCategoryCheck {
  const text = typeof raw === "string" ? raw.normalize("NFC").replace(/\s+/g, " ").trim() : "";
  if (!text) return { error: "Name the category." };
  if (text.length < CUSTOM_CATEGORY_MIN)
    return { error: `Use at least ${CUSTOM_CATEGORY_MIN} characters for the category.` };
  if (text.length > CUSTOM_CATEGORY_MAX)
    return { error: `Use at most ${CUSTOM_CATEGORY_MAX} characters for the category.` };
  if (!ALLOWED.test(text) || !/\p{L}/u.test(text))
    return { error: "Use letters and numbers for the category (and & - / , ( ) + ' if needed)." };
  if (nameWords(text).length === 0 || VAGUE.has(normalizeText(text)))
    return { error: "Say what kind of item it is, e.g. Musical instruments." };
  const repeated = repeatedCategory(text, listed);
  if (repeated) return { error: `“${repeated}” is already a category. Choose it instead.` };
  const first = text.charAt(0);
  return { value: first.toUpperCase() + text.slice(1) };
}
