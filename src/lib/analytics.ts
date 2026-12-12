/**
 * Google Analytics 4. Runs only on the public site (www.campuscart.com.bd), so Previews,
 * local runs and tests send nothing. Page views are sent by the app (not by GA's
 * history listener) so that the URL GA records is cleaned first: query strings can carry
 * one-time tokens (password reset links) or what someone typed into search, and neither
 * belongs in analytics. Only the keys in KEPT_QUERY_KEYS survive.
 *
 * The script and its endpoints are allowed by the Content-Security-Policy
 * (scripts/csp.mjs). The Measurement ID is public: it appears in every page that uses GA.
 */
import { SITE_ORIGIN } from "../../shared/site";

export const GA_MEASUREMENT_ID = "G-21JXSM1S0Y";
export const GA_SCRIPT_ORIGIN = "https://www.googletagmanager.com";

const KEPT_QUERY_KEYS = ["category"];

export function shouldTrack(origin: string): boolean {
  return origin === SITE_ORIGIN;
}

/** The page address GA records: our origin, the path, and only harmless query keys. */
export function analyticsPageLocation(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const key of KEPT_QUERY_KEYS) {
    const value = params.get(key);
    if (value) kept.set(key, value);
  }
  const query = kept.toString();
  return `${SITE_ORIGIN}${pathname}${query ? `?${query}` : ""}`;
}

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

interface RouterLike {
  subscribe(
    event: "onRendered",
    fn: (e: { toLocation: { pathname: string; searchStr: string } }) => void,
  ): () => void;
}

/** Load GA after the page has settled and report each page the visitor sees. */
export function startAnalytics(router: RouterLike): void {
  if (!shouldTrack(window.location.origin)) return;

  window.dataLayer = window.dataLayer ?? [];
  const gtag: Gtag = function gtag() {
    // gtag.js reads the `arguments` object itself, so push it unchanged.
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag = gtag;
  gtag("js", new Date());
  gtag("config", GA_MEASUREMENT_ID, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  let last = "";
  const report = (pathname: string, search: string) => {
    const location = analyticsPageLocation(pathname, search);
    if (location === last) return;
    last = location;
    gtag("event", "page_view", { page_location: location, page_title: document.title });
  };
  report(window.location.pathname, window.location.search);
  router.subscribe("onRendered", ({ toLocation }) =>
    report(toLocation.pathname, toLocation.searchStr),
  );

  // The script itself waits until the page has loaded: it must not compete with the
  // page's own images and code. Events queued before then are sent once it runs.
  const load = () => {
    const s = document.createElement("script");
    s.async = true;
    s.src = `${GA_SCRIPT_ORIGIN}/gtag/js?id=${GA_MEASUREMENT_ID}`;
    document.head.appendChild(s);
  };
  if (document.readyState === "complete") setTimeout(load, 0);
  else window.addEventListener("load", () => setTimeout(load, 0), { once: true });
}
