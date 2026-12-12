/**
 * "Popular right now" search terms. Admins edit the list (stored in `site_config`);
 * until they do, these defaults are shown.
 */
export const DEFAULT_POPULAR_SEARCHES = [
  "Notes",
  "Jersey",
  "Backpack",
  "Textbook",
  "Water bottle",
  "Headphones",
];
export const POPULAR_SEARCH_MAX = 12;
export const POPULAR_TERM_MAX = 40;

/** Trim and collapse spaces. */
export const cleanTerm = (t: string) => t.replace(/\s+/g, " ").trim();

/**
 * Checks an edited list: no empty terms, no duplicates (case-insensitive), within the
 * limits. Returns the cleaned list, or an error message.
 */
export function validatePopularSearches(
  list: readonly string[],
): { ok: true; terms: string[] } | { ok: false; error: string } {
  const terms = list.map(cleanTerm);
  if (terms.some((t) => t.length === 0)) return { ok: false, error: "Remove the empty term" };
  const long = terms.find((t) => t.length > POPULAR_TERM_MAX);
  if (long) return { ok: false, error: `"${long.slice(0, 20)}…" is too long` };
  if (terms.length > POPULAR_SEARCH_MAX)
    return { ok: false, error: `At most ${POPULAR_SEARCH_MAX} popular searches` };
  const seen = new Set<string>();
  for (const t of terms) {
    const k = t.toLowerCase();
    if (seen.has(k)) return { ok: false, error: `"${t}" is listed twice` };
    seen.add(k);
  }
  return { ok: true, terms };
}
