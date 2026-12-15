/**
 * Public data the server already loaded for a page (a listing), handed to the app inside
 * the page's HTML so it can draw the page without asking the API again first. Only data
 * the public API returns to anyone goes in; the app still refreshes it in the background.
 */
export const PAGE_DATA_ID = "cc-page-data";

export type PageData = {
  /** What the data is: the listing page for this slug in this marketplace. */
  kind: "product";
  university: string;
  slug: string;
  /** When the server read it (ms), so the app knows how old a cached page's copy is. */
  at: number;
  data: unknown;
};

/** A <script> element holding the data as JSON; "<" is escaped so it cannot end the tag. */
export function pageDataScript(page: PageData): string {
  const json = JSON.stringify(page)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return `<script type="application/json" id="${PAGE_DATA_ID}">${json}</script>`;
}

/** The page with the data added just before </body> (or at the end). */
export function withPageData(html: string, page: PageData): string {
  const tag = pageDataScript(page);
  return html.includes("</body>") ? html.replace("</body>", () => `${tag}</body>`) : html + tag;
}
