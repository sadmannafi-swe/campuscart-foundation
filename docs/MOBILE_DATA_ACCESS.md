# Mobile data access from Bangladesh

**Symptom:** the site works on Wi-Fi but often doesn't open on mobile data.

**Status:**

- **Root cause found** from measurements and independent reports.
- **Lasting fix not applied.** It needs the site's own domain, which costs money and needs the owner's approval (see "The fix" below).
- **App-side mitigation shipped.** See "What changed in the app".

## What was measured (8 Dec 2026)

Measurements came from every [Globalping](https://globalping.io) probe in Bangladesh: 25 probes across 16 networks.

The probes ran three kinds of test:

- **DNS lookup:** for `campuscart-foundation.vercel.app`.
- **HTTPS GET:** of `/diu`.
- **TCP connect on port 443:** to each Vercel edge address that the hostname can resolve to.

Vercel's DNS answers `*.vercel.app` with one of four address pairs: `.3`, `.67`, `.131` and `.195`, in 64.29.17.0/24 and 216.198.79.0/24. Which pair a phone gets depends on the resolver its network uses.

| Time (UTC)                | Result                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 00:24–00:25               | DNS answered on all 25 probes. HTTPS returned 200 on 24 of 25, in 108–832 ms. This includes home broadband ISPs such as Dot Internet, Asian Net, HPLink, SPEED ONE, Inspire Broadband, Grameen Cybernet and Exim Synergy. **Kaopu Cloud (AS138915)** had 100 % TCP loss to 216.198.79.3 and 64.29.17.3, which is exactly the pair its resolver handed out, so the page never loaded there. It also got no answer from 216.198.79.195. |
| 01:31                     | **SPEED ONE (AS133766)**, a home broadband ISP that loaded the site an hour earlier, could not connect to 216.198.79.3, 64.29.17.3 or 216.198.79.195. Kaopu Cloud had the same failures. **Hoststall (AS154434)** could not connect to either `.131` address. **Tenbyte (AS153610)** could not connect to 216.198.79.131. The `.67` pair and 64.29.17.195 answered on every probe.                                                    |
| 00:25 and 01:32 (control) | Vercel's fixed custom-domain addresses, **216.198.79.1 and 76.76.21.21**, answered on **all 25 probes both times**, including every network that failed above.                                                                                                                                                                                                                                                                        |

Globalping measurement IDs, for anyone who wants to re-check them:

- **00:24:** `2HBYLYGT0nhMvgpQw00021e12`, `2V9Vp0X1QRPKitvCc00021e12`, `2jOYxJz7RpxHJqdqC00021e12`, `2kPN5o6zTeRZn7aQA00021e12`.
- **00:25:** `2u3IVdKYmWNO5MJTw00021e13` (DNS), `26IpguPL3CMtnfk7100021e13` (HTTP), `2Cb4dWU9tfxojYh2100021e13` (216.198.79.1), `2RGm6nxg7CK0ZSYiO00021e13` (76.76.21.21).
- **01:31:** `2Z6GQf1naWQO57jqN00021e27` (216.198.79.3), `2LfJqFEsljbcS3ccr00021e27` (64.29.17.3), `2xtNf6291KINidzR800021e27` (216.198.79.131), `2LdL3lcojMIAKZcNs00021e27` (64.29.17.131), `2gHXgqpLm58v6FQem00021e27` (216.198.79.195).
- **01:32 (control):** `2aPH7NN5PIGItKN5Z00021e28` (216.198.79.1), `2iY24OzniW5HDu2PY00021e28` (76.76.21.21).

Developers of other Vercel sites have posted the same failure from Bangladesh in November 2026. Robi and Airtel mobile data are named. In each case the TCP connection times out to specific Vercel edge addresses before TLS starts, and the problem comes and goes. None of the threads has an answer from Vercel yet:

- [ClassOrbit](https://community.vercel.com/t/intermittent-err-connection-timed-out-on-bangladesh-mobile-networks-classorbit/1000000091)
- [karukidz](https://community.vercel.com/t/intermittent-karukidz-vercel-app-timeout-from-bangladesh-two-ingress-ips-fail-before-tcp/51800)
- [Specific edge IPs](https://community.vercel.com/t/intermittent-tcp-443-timeouts-to-specific-vercel-edge-ips-from-bangladesh/51924)

## Root cause

Some Bangladeshi networks intermittently cannot reach specific Vercel edge addresses: the TCP connection is never answered.

How that becomes "works on Wi-Fi, fails on mobile data":

1. A `*.vercel.app` name resolves to one of several address pairs.
2. The pair depends on the network's DNS resolver.
3. When a network gets a pair its route can't reach, every page and API call on that network times out.
4. The same phone on another network (home Wi-Fi) gets a different pair, or a working route, and the site loads.

The failure happens before TLS and before any request reaches CampusCart. It is not caused by our code, DNS records, certificate, CORS, API or database. The page also loads nothing from other hosts at startup:

- **Fonts and scripts:** self-hosted.
- **Images:** Cloudinary, which is separate and not needed to render the page.
- **Maps:** load only after a tap.

So the Vercel address is the only path that matters.

**What is not proven:** no Globalping probe sits on Grameenphone, Robi, Banglalink or Teletalk, so those carriers could not be measured directly. This is the best-supported explanation: the failures we could measure, the control addresses that always worked, and the Robi/Airtel reports all fit it.

## The fix: the site's own domain (needs approval, paid)

An apex domain, such as `campuscart.example`, uses an **A record to one fixed Vercel address**, the one Vercel's Domains page shows. Vercel's apex addresses 216.198.79.1 and the older 76.76.21.21 both answered from every Bangladeshi probe in both measurements. That avoids the rotating `*.vercel.app` pairs.

Use the apex domain itself as the address people visit. A `www` name points via CNAME back to Vercel's rotating addresses, so treat `www` only as a redirect.

Cost: a `.com` domain is roughly US$10–20 a year. Nothing else here is paid.

1. Buy the domain at any registrar.
2. In Vercel, open **Project → Settings → Domains → Add**. Enter the apex domain and add the **A record** Vercel shows at the registrar. Make it the **Production** domain. Optionally add `www` as a redirect to the apex.
3. In **Vercel → Settings → Environment Variables (Production only)**:
   - set `SITE_URL=https://<domain>`;
   - add `https://campuscart-foundation.vercel.app` to `TRUSTED_ORIGINS`, so sign-in on the old address keeps working.
4. In **Google Cloud Console → Credentials → OAuth client**, add:
   - `https://<domain>` under Authorized JavaScript origins;
   - `https://<domain>/api/auth/callback/google` under Authorized redirect URIs.
5. In code, change the address in all four places together; the tests check that they agree:
   - `SITE_ORIGIN` in `shared/site.ts`;
   - the og/twitter image URLs in `index.html`;
   - the `Sitemap:` line in `public/robots.txt`;
   - redeploy.
6. Share the new address. Don't rely on a redirect from the old one: a phone that can't reach `*.vercel.app` never sees the redirect.
7. Verify on mobile data from Grameenphone, Robi, Banglalink and Teletalk, with Private DNS off.

## Until then: what an affected user can try

- **Android:** open **Settings → Network & internet → Private DNS**, choose **Private DNS provider hostname** and enter `dns.google`. This changes which address pair the phone receives. One report says it helped; it isn't guaranteed.
- **Quick check for support:** on mobile data, open `https://campuscart-foundation.vercel.app/api/health`. If it never loads, the network can't reach Vercel (this problem). If it shows `{"ok":true,…}`, the connection is fine and the cause is something else.

## What changed in the app

The app can't open a connection the network drops, so nothing in it can fix the first page load. It now handles a bad or flaky connection instead of hanging:

- **API reads give up after 15 seconds** (`READ_TIMEOUT_MS` in `src/lib/api.ts`). A stalled connection ends in an error the page can retry, instead of a skeleton that loads forever.
  - Writes have no deadline: a write that timed out may still have been applied, and sending it again could duplicate it.
- **Requests that got no answer are retried twice more**, after 1 s and 2 s. Other failures are still retried once.
- **A notice says so** ("Can't reach CampusCart", or "You're offline") when requests keep failing for more than 2.5 s.
  - It has a **Retry** button and clears itself as soon as a request gets through.
  - It is drawn as a toast, so the layout doesn't shift.
- **A page whose code didn't download:**
  1. The page reloads once automatically (TanStack Router).
  2. If that also fails, it says "Can't reach CampusCart" instead of "Something went wrong on our end".
  3. Its Try again button reloads the page, because browsers remember a failed code download.
- **The search page no longer says "0 listings found"** when the listings failed to load.

Tests:

- `src/lib/api.test.ts`: deadline, error type, write behaviour, retry policy, chunk errors.
- Browser check: API down → notice and Retry; offline and back online; stalled read cut off at 15 s; failed code chunk → reload, then message, then working Try again.
