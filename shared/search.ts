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
  // Bangla <-> Banglish: words and adjacent pairs ("কোল বালিশ") by phonetic key.
  const plain = normalizeText(text).split(" ").filter(Boolean);
  const soundWords = [...words, ...plain.slice(1).map((w, i) => plain[i]! + w)];
  const sound = (q: string) => {
    let best = 0;
    for (const w of soundWords) best = Math.max(best, phoneticScore(q, w));
    return best;
  };
  const best = query.words.map((q) => {
    let b = 0;
    const qKey = soundKey(q);
    const syns = synonymsOf(q);
    for (const w of words) {
      b = Math.max(b, wordScore(q, w));
      if (b < SOUND_SCORE && qKey) b = Math.max(b, soundScore(q, qKey, w, soundKey(w)));
      for (const syn of syns) b = Math.max(b, closeWordScore(syn, w, false) * SYNONYM_SCORE);
    }
    return Math.max(b, hasDigit(q) ? 0 : sound(q));
  });
  // Two searched words written as one in the name ("kol balish" for "কোলবালিশ").
  for (let i = 0; i + 1 < query.words.length; i++) {
    const pair = query.words[i]! + query.words[i + 1]!;
    if (hasDigit(pair)) continue;
    let s = 0;
    for (const w of words) s = Math.max(s, closeWordScore(pair, w, false));
    s = Math.max(s, sound(pair));
    best[i] = Math.max(best[i]!, s);
    best[i + 1] = Math.max(best[i + 1]!, s);
  }
  let sum = 0;
  let matched = 0;
  for (const b of best) {
    if (b > 0) matched++;
    sum += b;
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

/*
 * Bangla, Banglish and Avro spellings of the same word: "কোলবালিশ", "kolbalish" and
 * "kulbalish" share one phonetic key ("klbls"), the word's consonants after folding
 * the ways Bangla sounds are written in English letters (kh/k, sh/s/ষ/শ, z/j/য,
 * ph/f, bh/v ...). Vowels are left out: Banglish writes them in many ways (o/u, i/ee).
 * Keys only match across scripts (or between Bangla spellings), never Latin to Latin,
 * where English words would collide ("cake"/"coke").
 */

const BN_CONSONANTS: Record<string, string> = {
  ক: "k",
  খ: "kh",
  গ: "g",
  ঘ: "gh",
  ঙ: "ng",
  চ: "ch",
  ছ: "chh",
  জ: "j",
  ঝ: "jh",
  ঞ: "n",
  ট: "t",
  ঠ: "th",
  ড: "d",
  ঢ: "dh",
  ণ: "n",
  ত: "t",
  থ: "th",
  দ: "d",
  ধ: "dh",
  ন: "n",
  প: "p",
  ফ: "ph",
  ব: "b",
  ভ: "bh",
  ম: "m",
  য: "j",
  র: "r",
  ল: "l",
  শ: "sh",
  ষ: "sh",
  স: "s",
  হ: "h",
  ৎ: "t",
  "ং": "ng",
  "ঃ": "h",
  ড়: "r",
  ঢ়: "r",
  য়: "y",
};
const BN_VOWELS: Record<string, string> = {
  অ: "o",
  আ: "a",
  ই: "i",
  ঈ: "i",
  উ: "u",
  ঊ: "u",
  ঋ: "ri",
  এ: "e",
  ঐ: "oi",
  ও: "o",
  ঔ: "ou",
  "া": "a",
  "ি": "i",
  "ী": "i",
  "ু": "u",
  "ূ": "u",
  "ৃ": "ri",
  "ে": "e",
  "ৈ": "oi",
  "ো": "o",
  "ৌ": "ou",
};
const NUKTA = "়";
const NUKTA_FORMS: Record<string, string> = { য: "y", ড: "r", ঢ: "r" };

export const hasBangla = (text: string) => /[ঀ-৿]/u.test(text);

/** Bangla letters in Latin letters (Avro-like); other characters are kept. */
export function romanizeBangla(text: string): string {
  const chars = [...text.normalize("NFC")];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]!;
    if (chars[i + 1] === NUKTA && NUKTA_FORMS[ch]) {
      out += NUKTA_FORMS[ch];
      i++;
      continue;
    }
    if (ch === NUKTA || ch === "্" || ch === "ঁ") continue;
    out += BN_CONSONANTS[ch] ?? BN_VOWELS[ch] ?? ch;
  }
  return out;
}

/** Shortest phonetic key that is matched (shorter keys collide too easily). */
export const PHONETIC_MIN = 3;

/**
 * A word's phonetic key: its folded consonants ("klbls"). Words with fewer than three
 * consonants ("কাঁথা", "katha") get their folded spelling with vowels instead, marked
 * with "~" and matched only exactly (a 2-consonant key would match far too much).
 * "" when the word has nothing to match on.
 */
export function phoneticKey(word: string): string {
  let s = romanizeBangla(word).toLowerCase();
  if (/[^a-z]/.test(s)) return "";
  s = s
    .replace(/chh|ch/g, "C")
    .replace(/ck|q/g, "k")
    .replace(/c/g, "k")
    .replace(/C/g, "c")
    .replace(/x/g, "ks")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/jh|z/g, "j")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/ph|f/g, "p")
    .replace(/bh|v/g, "b")
    .replace(/sh/g, "s")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/[hwy]/g, "")
    .replace(/(.)\1+/g, "$1");
  const consonants = s.replace(/[aeiou]/g, "");
  if (consonants.length >= PHONETIC_MIN) return consonants;
  return s.length >= 4 ? `~${s}` : "";
}

/**
 * How well two words sound alike across scripts: 0.75 for the same phonetic key, 0.5
 * for one letter off in a key of 5+ letters, otherwise 0. Latin-to-Latin is never
 * scored here (ordinary typo matching covers it).
 */
export function phoneticScore(q: string, w: string): number {
  const qb = hasBangla(q);
  const wb = hasBangla(w);
  if (!qb && !wb) return 0;
  return phoneticKeyScore(phoneticKey(q), phoneticKey(w));
}

/** phoneticScore on keys already computed. */
export function phoneticKeyScore(qk: string, wk: string): number {
  if (!qk || !wk) return 0;
  if (qk === wk) return PHONETIC_EXACT;
  if (qk[0] === "~" || wk[0] === "~") return 0;
  if (qk.length >= 5 && editDistance(qk, wk, 1) === 1) return PHONETIC_TYPO;
  return 0;
}
export const PHONETIC_EXACT = 0.75;
export const PHONETIC_TYPO = 0.5;

/*
 * English sound-alike matching: "snikaras", "snekars" and "snikers" for "sneakers",
 * "headfone" for "headphones", "bagpack" for "backpack". Typo matching above allows one
 * or two letters off; people who spell by ear are often further off than that, but the
 * word still sounds the same. The key keeps a word's first letter and the order of its
 * consonant sounds (vowels dropped, letters that sound alike grouped, as in Soundex),
 * so it works for any listing a seller adds: nothing is listed per product.
 *
 * Sound-alike matches score below every typo match, and only count when the words also
 * look close enough (at most half their letters differ), so a search with an exact or
 * typo match listed never brings in sound-alikes too (see the listing ranking cut-off).
 */

/** Consonant groups that sound alike (Soundex classes); vowels, h, w and y have none. */
const SOUND_CLASS: Record<string, string> = {
  b: "1",
  f: "1",
  p: "1",
  v: "1",
  c: "2",
  g: "2",
  j: "2",
  k: "2",
  q: "2",
  s: "2",
  x: "2",
  z: "2",
  d: "3",
  t: "3",
  l: "4",
  m: "5",
  n: "5",
  r: "6",
};

/** Shortest word searched by sound, and the fewest consonant sounds a key needs. */
export const SOUND_MIN_WORD = 5;
const SOUND_MIN_CODES = 3;

/**
 * A Latin word's sound key: first letter + consonant sound classes ("sneakers" and
 * "snikaras" are both "s526"). A plural "s" is dropped first. "" for words too short,
 * with digits, or not in Latin letters.
 */
export function soundKey(word: string): string {
  if (word.length < SOUND_MIN_WORD - 1 || !/^[a-z]+$/.test(word)) return "";
  let w = word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;
  w = w.replace(/ph/g, "f").replace(/ck/g, "k").replace(/gh/g, "g");
  let codes = "";
  let last = SOUND_CLASS[w[0]!] ?? "";
  for (let i = 1; i < w.length; i++) {
    const ch = w[i]!;
    const code = SOUND_CLASS[ch];
    if (!code) {
      // A vowel separates two sounds of a class; h, w and y do not.
      if (!"hwy".includes(ch)) last = "";
      continue;
    }
    if (code !== last) codes += code;
    last = code;
  }
  return codes.length >= SOUND_MIN_CODES ? w[0]! + codes : "";
}

/** Score of a sound-alike match (below every typo match). */
export const SOUND_SCORE = 0.45;

/**
 * How well a searched word sounds like a listing word: SOUND_SCORE when their keys are
 * the same and the words are within half their length of each other, otherwise 0.
 * `qKey` / `wKey`: their soundKey, computed once.
 */
export function soundScore(q: string, qKey: string, w: string, wKey: string): number {
  if (!qKey || qKey !== wKey || q.length < SOUND_MIN_WORD) return 0;
  const max = Math.ceil(Math.max(q.length, w.length) / 2);
  return editDistance(q, w, max) <= max ? SOUND_SCORE : 0;
}

/*
 * Words shoppers use for the same thing. Generic shopping vocabulary, not spellings of
 * any listing: a search for "keds" also finds "Sneakers", "earbud" finds "Earphones".
 * Each group lists one thing's names; a word may sit in only one group.
 */
const SYNONYM_GROUPS: readonly string[][] = [
  ["sneaker", "sneakers", "keds", "trainer", "trainers", "kicks"],
  ["phone", "mobile", "smartphone", "cellphone"],
  ["headphone", "headphones", "headset", "headsets"],
  ["earphone", "earphones", "earbud", "earbuds", "handsfree"],
  ["backpack", "backpacks", "rucksack", "schoolbag"],
  ["tshirt", "tshirts", "tee", "tees"],
  ["hoodie", "hoodies", "sweatshirt", "sweatshirts"],
  ["calculator", "calculators", "calc"],
  ["charger", "chargers", "adapter", "adaptor"],
  ["powerbank", "powerbanks"],
  ["bottle", "bottles", "flask", "tumbler"],
  ["lamp", "lamps", "light"],
  ["textbook", "textbooks", "book", "books"],
  ["laptop", "laptops"],
  ["watch", "watches", "smartwatch"],
  ["specs", "spectacles", "eyeglasses", "glasses"],
  ["cosmetics", "makeup"],
  ["bedsheet", "bedsheets", "bedcover"],
];
const SYNONYMS = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS)
  for (const word of group)
    SYNONYMS.set(
      word,
      group.filter((w) => w !== word),
    );

/** Other words for what a searched word names ([] when none). */
export const synonymsOf = (word: string): readonly string[] => SYNONYMS.get(word) ?? [];

/** Score of a listing word that is another name for the searched word. */
export const SYNONYM_SCORE = 0.65;
