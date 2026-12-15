/**
 * Relevance search over listings: partial words, small typos and words in any order,
 * ranked so that exact matches come first (word matching: shared/search.ts).
 *
 * Runs inside the API on a word index of a marketplace's live listings, read from
 * MongoDB at most once a minute per marketplace and server instance. No search service
 * and no extra database index. The index only proposes listing ids: every read still
 * applies the live visibility rules (active, not hidden, approved store, this
 * university), so a listing hidden a moment ago never shows.
 */
import {
  closeWordScore,
  hasBangla,
  hasDigit,
  isStopWord,
  normalizeText,
  parseSearch,
  phoneticKey,
  phoneticKeyScore,
  phraseBonus,
  scoreWords,
  SOUND_SCORE,
  soundKey,
  soundScore,
  SYNONYM_SCORE,
  synonymsOf,
  textWords,
  type SearchQuery,
} from "../../shared/search";

export interface SearchListing {
  id: string;
  name: string;
  /** Category words: slug, display name, or a seller's own category. */
  category: string;
  description: string;
  storeName: string;
  createdAt: number;
}

export interface SearchHit {
  id: string;
  score: number;
}

/** How much a word counts by where it appears: the listing's name counts most. */
const WEIGHT = { name: 1, joined: 0.9, category: 0.6, store: 0.55, description: 0.35 } as const;
/** Only the start of a description is searched. */
export const DESCRIPTION_CHARS = 300;
/**
 * Description words match only whole or by their start (no typos inside long texts), and
 * only searched words of 3 letters or more that are not filler words: "a" or "the"
 * would match nearly every description.
 */
const DESCRIPTION_MIN_WORD_SCORE = 0.8;
const DESCRIPTION_MIN_QUERY_WORD = 3;
/** Below this average (weighted) word score a listing is not a match. */
const MIN_SCORE = 0.3;
/**
 * Once some listings match closely, those whose words match less than this share as
 * closely are dropped: with "Phone Case" listed, a search for "case" leaves out "Cake
 * Mould". Closeness ignores where a word was found, so a listing whose description has
 * the exact word stays (ranked lower).
 */
const RELATIVE_CUTOFF = 0.6;
/**
 * The cutoff once a listing has the searched words exactly: typo neighbours of a word
 * that was spelled right ("shorts" → "Sports") are left out. A misspelled search keeps
 * the wider cutoff, so "calculas" still finds both "Calculus" and "Calculator".
 */
const EXACT_RELATIVE_CUTOFF = 0.75;

/** Listings indexed per marketplace (the newest). */
export const SEARCH_INDEX_MAX = 5000;
/** Most matches one search returns. */
export const SEARCH_MAX_MATCHES = 500;
/** How long a marketplace's index is reused. Tests read the database every time. */
const INDEX_TTL_MS = process.env["NODE_ENV"] === "test" ? 0 : 60_000;
/** Searches remembered per index (the same words searched again cost nothing). */
const RESULTS_PER_INDEX = 200;

interface Posting {
  /** Listing position in the index. */
  li: number;
  weight: number;
  description: boolean;
}

export interface SearchIndex {
  listings: Array<{ id: string; createdAt: number; name: string }>;
  /**
   * Every distinct word, whether it has a digit, its English sound key (shared/search.ts
   * soundKey) and the listings it appears in.
   */
  words: Array<{ word: string; digits: boolean; sound: string; postings: Posting[] }>;
  /**
   * Phonetic keys of name, joined-name and store words (shared/search.ts), so a
   * Banglish search finds a Bangla title and the other way round.
   */
  phonetic: Array<{ key: string; bangla: boolean; postings: Posting[] }>;
}

export function buildSearchIndex(listings: SearchListing[]): SearchIndex {
  const words = new Map<string, Posting[]>();
  const phonetic = new Map<string, { key: string; bangla: boolean; postings: Posting[] }>();
  const addTo = (list: Posting[], li: number, weight: number, description: boolean) => {
    const last = list[list.length - 1];
    if (last?.li === li) {
      if (weight > last.weight) Object.assign(last, { weight, description });
      return;
    }
    list.push({ li, weight, description });
  };
  const addSound = (word: string, li: number, weight: number) => {
    if (hasDigit(word)) return;
    const key = phoneticKey(word);
    if (!key) return;
    const bangla = hasBangla(word);
    const id = `${bangla ? 1 : 0}${key}`;
    let entry = phonetic.get(id);
    if (!entry) phonetic.set(id, (entry = { key, bangla, postings: [] }));
    addTo(entry.postings, li, weight, false);
  };
  const add = (word: string, li: number, weight: number, description = false) => {
    if (!description && weight !== WEIGHT.category) addSound(word, li, weight);
    let list = words.get(word);
    if (!list) words.set(word, (list = []));
    const last = list[list.length - 1];
    // A listing's words are added together, so a repeat is always the last posting.
    if (last?.li === li) {
      if (weight > last.weight) Object.assign(last, { weight, description });
      return;
    }
    list.push({ li, weight, description });
  };
  listings.forEach((l, li) => {
    for (const w of textWords(l.name)) add(w, li, WEIGHT.name);
    // "mac book" in a name also matches a search for "macbook".
    const plain = normalizeText(l.name).split(" ").filter(Boolean);
    for (let i = 0; i + 1 < plain.length; i++) add(plain[i]! + plain[i + 1]!, li, WEIGHT.joined);
    for (const w of textWords(l.category)) add(w, li, WEIGHT.category);
    for (const w of textWords(l.storeName)) add(w, li, WEIGHT.store);
    for (const w of textWords(l.description.slice(0, DESCRIPTION_CHARS)))
      add(w, li, WEIGHT.description, true);
  });
  return {
    listings: listings.map((l) => ({
      id: l.id,
      createdAt: l.createdAt,
      name: normalizeText(l.name),
    })),
    words: [...words].map(([word, postings]) => ({
      word,
      digits: hasDigit(word),
      sound: soundKey(word),
      postings,
    })),
    phonetic: [...phonetic.values()],
  };
}

/**
 * The listings matching a search, best first (ties: newest first), at most `max`.
 *
 * A listing matches when at least half of the searched words match it. Once some
 * listings match every word, those missing more than a third of the words are left
 * out ("Samsung S24" shows the S24s, not every Samsung), and so are those matching far
 * less closely than the closest (RELATIVE_CUTOFF).
 */
export function rankListings(
  index: SearchIndex,
  query: SearchQuery,
  max = SEARCH_MAX_MATCHES,
): SearchHit[] {
  const n = query.words.length;
  const qDigits = query.words.map(hasDigit);
  const inDescriptions = query.words.map(
    (w) => w.length >= DESCRIPTION_MIN_QUERY_WORD && !isStopWord(w),
  );
  // "mac book" searched for a "MacBook": two searched words written as one.
  const pairs = query.words.slice(1).map((w, i) => query.words[i]! + w);
  const pairDigits = pairs.map(hasDigit);
  // Sound-alike keys ("snikaras" ~ "sneakers") and other names ("keds" ~ "sneakers").
  const qKeys = query.words.map((w, i) => (qDigits[i] ? "" : soundKey(w)));
  const qSyns = query.words.map(synonymsOf);
  // Per searched word and listing: the best weighted score, and the closest match
  // wherever it was found.
  const best = query.words.map(() => new Map<number, number>());
  const closest = query.words.map(() => new Map<number, number>());
  const credit = (qi: number, li: number, score: number, weight: number) => {
    const m = best[qi]!;
    if ((m.get(li) ?? 0) < score * weight) m.set(li, score * weight);
    const c = closest[qi]!;
    if ((c.get(li) ?? 0) < score) c.set(li, score);
  };
  for (const { word, digits, sound, postings } of index.words) {
    for (let qi = 0; qi < n; qi++) {
      const q = query.words[qi]!;
      let s = scoreWords(q, word, digits || qDigits[qi]!);
      if (s < SOUND_SCORE && sound && qKeys[qi] === sound)
        s = Math.max(s, soundScore(q, qKeys[qi]!, word, sound));
      for (const syn of qSyns[qi]!)
        if (!digits) s = Math.max(s, closeWordScore(syn, word, false) * SYNONYM_SCORE);
      if (!s) continue;
      for (const p of postings) {
        if (p.description && (s < DESCRIPTION_MIN_WORD_SCORE || !inDescriptions[qi])) continue;
        credit(qi, p.li, s, p.weight);
      }
    }
    for (let pi = 0; pi < pairs.length; pi++) {
      const s = closeWordScore(pairs[pi]!, word, digits || pairDigits[pi]!);
      if (!s) continue;
      for (const p of postings) {
        if (p.description) continue;
        credit(pi, p.li, s, p.weight);
        credit(pi + 1, p.li, s, p.weight);
      }
    }
  }

  // Bangla <-> Banglish/Avro: the same phonetic key (scored below an exact match).
  const sounds = (text: string) => ({
    key: hasDigit(text) ? "" : phoneticKey(text),
    bangla: hasBangla(text),
  });
  const qSounds = query.words.map(sounds);
  const pairSounds = pairs.map(sounds);
  for (const { key, bangla, postings } of index.phonetic) {
    for (let qi = 0; qi < n; qi++) {
      const q = qSounds[qi]!;
      if (!q.bangla && !bangla) continue;
      const s = phoneticKeyScore(q.key, key);
      if (s) for (const p of postings) credit(qi, p.li, s, p.weight);
    }
    for (let pi = 0; pi < pairs.length; pi++) {
      const q = pairSounds[pi]!;
      if (!q.bangla && !bangla) continue;
      const s = phoneticKeyScore(q.key, key);
      if (!s) continue;
      for (const p of postings) {
        credit(pi, p.li, s, p.weight);
        credit(pi + 1, p.li, s, p.weight);
      }
    }
  }

  const totals = new Map<number, { sum: number; close: number; matched: number }>();
  best.forEach((m, qi) => {
    for (const [li, v] of m) {
      const t = totals.get(li) ?? { sum: 0, close: 0, matched: 0 };
      t.sum += v;
      t.close += closest[qi]!.get(li)!;
      t.matched++;
      totals.set(li, t);
    }
  });
  const scored: Array<{ li: number; base: number; closeness: number; coverage: number }> = [];
  let maxCloseness = 0;
  let maxCoverage = 0;
  for (const [li, t] of totals) {
    const coverage = t.matched / n;
    const base = t.sum / n;
    if (coverage * 2 < 1 || base < MIN_SCORE) continue;
    const closeness = t.close / n;
    scored.push({ li, base, closeness, coverage });
    maxCloseness = Math.max(maxCloseness, closeness);
    maxCoverage = Math.max(maxCoverage, coverage);
  }
  return scored
    .filter(
      (s) =>
        s.closeness >=
          (maxCloseness >= 1 ? EXACT_RELATIVE_CUTOFF : RELATIVE_CUTOFF) * maxCloseness &&
        s.coverage >= maxCoverage - 0.34,
    )
    .map((s) => {
      const l = index.listings[s.li]!;
      return { id: l.id, createdAt: l.createdAt, score: s.base + phraseBonus(query.text, l.name) };
    })
    .sort((a, b) => b.score - a.score || b.createdAt - a.createdAt)
    .slice(0, max)
    .map(({ id, score }) => ({ id, score: Math.round(score * 1000) / 1000 }));
}

interface CachedIndex {
  builtAt: number;
  index: SearchIndex;
  results: Map<string, SearchHit[]>;
}

const cache = new Map<string, CachedIndex>();
const building = new Map<string, Promise<CachedIndex>>();
/** Bumped when an index is forgotten, so a build that was already running isn't kept. */
const generation = new Map<string, number>();

/**
 * Ranked listing ids for a search in one marketplace, or null when the text has nothing
 * searchable in it. `load` reads the marketplace's live listings (newest first, at most
 * SEARCH_INDEX_MAX) when the cached index is missing or older than a minute.
 */
export async function searchListings(
  key: string,
  raw: string,
  load: () => Promise<SearchListing[]>,
  { now = Date.now(), ttlMs = INDEX_TTL_MS }: { now?: number; ttlMs?: number } = {},
): Promise<SearchHit[] | null> {
  const query = parseSearch(raw);
  if (!query) return null;
  let cached = cache.get(key);
  if (!cached || now - cached.builtAt >= ttlMs) {
    let pending = building.get(key);
    if (!pending) {
      const gen = generation.get(key) ?? 0;
      const started: Promise<CachedIndex> = load()
        .then((listings) => {
          const built = { builtAt: now, index: buildSearchIndex(listings), results: new Map() };
          if ((generation.get(key) ?? 0) === gen) cache.set(key, built);
          return built;
        })
        .finally(() => {
          if (building.get(key) === started) building.delete(key);
        });
      pending = started;
      building.set(key, pending);
    }
    cached = await pending;
  }
  const resultKey = `${query.text}|${query.words.join(" ")}`;
  let hits = cached.results.get(resultKey);
  if (!hits) {
    hits = rankListings(cached.index, query);
    if (cached.results.size >= RESULTS_PER_INDEX)
      cached.results.delete(cached.results.keys().next().value!);
    cached.results.set(resultKey, hits);
  }
  return hits;
}

/** Forgets every cached index (tests). */
export function clearSearchIndexes(): void {
  cache.clear();
  building.clear();
  generation.clear();
}

/**
 * Forgets one cached index on this instance, so its next search reads the listings again:
 * after a seller adds, renames or removes a listing they can find it at once. Other
 * instances pick the change up within a minute; visibility never waits (every hit is
 * re-checked against the live listings).
 */
export function forgetSearchIndex(key: string): void {
  cache.delete(key);
  building.delete(key);
  generation.set(key, (generation.get(key) ?? 0) + 1);
}
