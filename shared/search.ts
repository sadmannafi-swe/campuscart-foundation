/**
 * Search matching shared by the API (ranking listings, server/lib/search.ts) and the web
 * app (store and category suggestions): words in any order, partial words and small
 * typos, scored so that exact matches come first.
 *
 * Words with digits ("s24", "m3", "128gb") only match exactly or as the start of a word:
 * allowing a typo there would turn an S24 into an S23.
 */

/** Longest search text read; the rest is ignored. */
export const SEARCH_MAX_LENGTH = 80;
/** Most words of one search that count. */
export const SEARCH_MAX_WORDS = 8;
const MAX_WORD_LENGTH = 32;
const STOP_WORDS = new Set(["a", "an", "and", "the", "for", "of", "with", "in", "on", "to", "or"]);
const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯";

/** Filler words ("the", "and"): searched for only when nothing else was typed. */
export const isStopWord = (word: string) => STOP_WORDS.has(word);

/** Lowercase and without accents; anything but letters and digits is a space. */
export function normalizeText(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[০-৯]/g, (d) => String(BANGLA_DIGITS.indexOf(d)))
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();
}

/**
 * The words of a listing's text. A word mixing letters and digits also counts as its
 * parts of two characters or more: "iphone15" as "iphone" and "15", "s24" as "24" (never
 * as "s").
 */
export function textWords(text: string): string[] {
  const out: string[] = [];
  for (const raw of normalizeText(text).split(" ")) {
    if (!raw) continue;
    const word = raw.slice(0, MAX_WORD_LENGTH);
    out.push(word);
    const parts = word.match(/[\p{L}\p{M}]+|\p{N}+/gu);
    if (parts && parts.length > 1) for (const p of parts) if (p.length >= 2) out.push(p);
  }
  return out;
}

export interface SearchQuery {
  /** The normalized search text. */
  text: string;
  /** Its distinct words, without filler words unless that would leave none. */
  words: string[];
}

/** The words of what someone typed, or null when nothing searchable is left. */
export function parseSearch(raw: string): SearchQuery | null {
  const text = normalizeText(raw.slice(0, SEARCH_MAX_LENGTH));
  if (!text) return null;
  const all = [...new Set(text.split(" ").map((w) => w.slice(0, MAX_WORD_LENGTH)))];
  const content = all.filter((w) => !isStopWord(w));
  return { text, words: (content.length ? content : all).slice(0, SEARCH_MAX_WORDS) };
}

/** Whether a word has a digit: such words never match with a typo. */
export const hasDigit = (word: string) => /\p{N}/u.test(word);

/**
 * Damerau-Levenshtein distance (with adjacent swaps), or max + 1 once it is certain to be
 * larger than `max`.
 */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prevPrev: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d = Math.min(d, prevPrev[j - 2]! + 1);
      row.push(d);
      rowMin = Math.min(rowMin, d);
    }
    if (rowMin > max) return max + 1;
    prevPrev = prev;
    prev = row;
  }
  return prev[b.length]!;
}

/**
 * How well a searched word matches one word of a listing, from 1 (the same word) to 0.
 * Partial words, plurals, words inside longer words and small typos score in between.
 */
export function wordScore(q: string, w: string): number {
  return scoreWords(q, w, hasDigit(q) || hasDigit(w));
}

/**
 * The close matches of wordScore only: the same word (1), its start (0.85), or a word
 * the search adds up to two letters to, like a plural (0.8). `digits`: either word has
 * a digit.
 */
export function closeWordScore(q: string, w: string, digits: boolean): number {
  if (q === w) return 1;
  if (w.startsWith(q)) return q.length >= 2 ? 0.85 : 0;
  if (!digits && w.length >= 4 && q.startsWith(w) && q.length - w.length <= 2) return 0.8;
  return 0;
}

/** wordScore, told whether either word has a digit (checked once per word in long lists). */
export function scoreWords(q: string, w: string, digits: boolean): number {
  const close = closeWordScore(q, w, digits);
  if (close || digits || q.length < 4) return close;
  if (w.includes(q)) return 0.6;
  // One typo per word, two from 8 letters. Short words have many one-letter neighbours
  // ("case": cake, cash, vase), so their typo matches score below the cut-off that
  // applies once anything matches closely (see the listing ranking).
  const max = q.length >= 8 ? 2 : 1;
  const d = editDistance(q, w, max);
  if (d === 1) return q.length >= 6 ? 0.7 : 0.55;
  if (d === 2 && d <= max) return 0.5;
  // A typo in a word still being typed: "samsn" for "samsung". The first letter is
  // rarely the mistake; requiring it keeps this check cheap on long word lists.
  if (
    q.length >= 5 &&
    w.length > q.length &&
    w[0] === q[0] &&
    editDistance(q, w.slice(0, q.length), 1) <= 1
  )
    return 0.5;
  return 0;
}

/**
 * How well a search matches one short text (a store or category name) from 0 to about 1.5:
 * the average of each searched word's best match, plus a bonus when the text is the
 * search or starts with it. 0 unless at least half of the searched words match.
 */
export function textScore(query: SearchQuery, text: string): number {
  const words = textWords(text);
  if (!words.length) return 0;
  let sum = 0;
  let matched = 0;
  for (const q of query.words) {
    let best = 0;
    for (const w of words) best = Math.max(best, wordScore(q, w));
    if (best > 0) matched++;
    sum += best;
  }
  if (matched * 2 < query.words.length) return 0;
  return sum / query.words.length + phraseBonus(query.text, normalizeText(text));
}

/** Extra score when a name is the search itself, starts with it or contains it whole. */
export function phraseBonus(queryText: string, name: string): number {
  if (name === queryText) return 0.5;
  if (name.startsWith(`${queryText} `)) return 0.2;
  if (` ${name} `.includes(` ${queryText} `)) return 0.1;
  return 0;
}

/** The textScore from which a short text counts as matching a search. */
export const TEXT_MATCH_MIN = 0.5;

/** A search's suggestions from short texts, best first: what textScore keeps. */
export function rankTexts<T>(query: string, items: T[], text: (item: T) => string): T[] {
  const parsed = parseSearch(query);
  if (!parsed) return [];
  return items
    .map((item) => ({ item, score: textScore(parsed, text(item)) }))
    .filter((x) => x.score >= TEXT_MATCH_MIN)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
}
