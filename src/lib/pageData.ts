import { PAGE_DATA_ID, type PageData } from "@shared/pageData";

/**
 * The data the server put in this page's HTML (shared/pageData.ts), read once: the
 * element is removed, so later in-app navigation always asks the API.
 */
export function takePageData(): PageData | null {
  if (typeof document === "undefined") return null;
  const el = document.getElementById(PAGE_DATA_ID);
  if (!el) return null;
  el.remove();
  try {
    const page = JSON.parse(el.textContent ?? "") as PageData;
    return page && typeof page === "object" && typeof page.at === "number" ? page : null;
  } catch {
    return null;
  }
}
