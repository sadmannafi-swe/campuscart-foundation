/**
 * Google Analytics 4. Runs only on the public site (www.campuscart.com.bd), so Previews,
 * local runs and tests send nothing. GA counts page views itself: on load, and on every
 * in-app navigation (the stream's "page changes based on browser history events").
 *
 * GA records addresses as they appear in the address bar, so nothing secret may live
 * there: the password-reset token is removed at startup (src/lib/resetToken.ts). Search
 * words do appear (?q=); they are not tied to a person (Google signals are off).
 *
 * The script and its endpoints are allowed by the Content-Security-Policy
 * (scripts/csp.mjs). The Measurement ID is public: it appears in every page that uses GA.
 */
import { SITE_ORIGIN } from "../../shared/site";

export const GA_MEASUREMENT_ID = "G-21JXSM1S0Y";
export const GA_SCRIPT_ORIGIN = "https://www.googletagmanager.com";

export function shouldTrack(origin: string): boolean {
  return origin === SITE_ORIGIN;
}

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

/** Load GA after the page has settled. */
export function startAnalytics(): void {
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
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  });

  // The script itself waits until the page has loaded: it must not compete with the
  // page's own images and code. Commands queued before then run once it loads.
  const load = () => {
    const s = document.createElement("script");
    s.async = true;
    s.src = `${GA_SCRIPT_ORIGIN}/gtag/js?id=${GA_MEASUREMENT_ID}`;
    document.head.appendChild(s);
  };
  if (document.readyState === "complete") setTimeout(load, 0);
  else window.addEventListener("load", () => setTimeout(load, 0), { once: true });
}
