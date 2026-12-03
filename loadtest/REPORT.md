# CampusCart load test — results and reconciliation (2026-12-03)

## Setup

* **Target:** isolated staging preview of branch `claude/upbeat-darwin-2nfz42`
  (Vercel, `bom1`).
* **Database:** a separate Atlas M0 cluster in project `campuscart-loadtest`,
  database `campuscart_loadtest`, synthetic data only. Production was not
  touched.
* **Load generator:** one Vercel Sandbox in `bom1` with 4 vCPU, so **every
  virtual user (VU) shared one source IP** (`13.233.77.197`).
* **Stages:** 60 s each at 100, 250, 500, 750 and 1000 VUs.
  * The planned 300 s hold at 1000 VUs stopped after about 60 s. The safety
    guard fired because p95 reached the 15 s client timeout.
* **User behaviour:** think time 2–8 s between steps. 20 % of VUs sign in with
  one of 40 test accounts.
* **Smoke run:** a 250-VU run of about 60 s, from the same Sandbox, ended
  32 s before the full run started. It matters for the sign-in analysis below.

## Files

| Path | What |
|---|---|
| `run.mjs` | Load generator |
| `report.mjs` | Per-stage and per-endpoint summary |
| `analyze.mjs` | First per-stage analysis |
| `reconcile.mjs` | Per-group breakdown with explicit denominators |
| `data/2026-12-03/out-full/` | Full run: `requests.ndjson` (raw rows), `meta.json`, `summary.json`, `analysis.json`, `reconcile.json` |
| `data/2026-12-03/out-smoke/` | Smoke run: `requests.ndjson`, `meta.json`, `summary.json` |
| `data/2026-12-03/SHA256SUMS` | Checksums of the files above |

The raw files were copied from Vercel Sandbox snapshot
`snap_J1JVV8pA6ZVaK31mSX7tuLGwllrQ` (expires 2026-12-10 08:47:57 UTC). They
were verified as follows:

| File | Rows | Bytes | SHA-256 |
|---|---|---|---|
| `out-full/requests.ndjson` | 55,886 (all parse as JSON) | 7,445,204 | `a4c6c5375fd35a0b51008e738dcbb00ef15614b7b2974d9bf2422442e9eafb36` |
| `out-smoke/requests.ndjson` | 6,589 (all parse as JSON) | 866,826 | `342213ae229d629c179554ec053e789ae8e99361b5d8e875cb0bf89e09db84b9` |

* All 8 files match the checksums computed inside the Sandbox.
* The 539,823-byte transfer bundle matched its in-Sandbox SHA-256
  (`163c2876…a76175`) before it was unpacked.
* Each row is one HTTP request with these fields:
  * `vu`: virtual user id
  * `name`: endpoint label
  * `kind`: page, static or api
  * `status`
  * `ms`: latency
  * `error`: `timeout` or a network error
  * `stage`
  * `t`: ms since start, at completion

## How rows are counted

* **Stage:** a row belongs to the stage that was running when its response
  (or the 15 s client timeout) **completed**. A slow request sent late in one
  stage is counted in the next.
* **Outcome:** each row has exactly one outcome.
  * `ok`: HTTP status below 400.
  * **429 rate-limit refusal:** the auth rate limiter refused the request on
    purpose. These are not database or infrastructure failures.
  * **Infrastructure failure:** a 5xx response, a timeout (no response in
    15 s) or a network error.
  * Other 4xx: none occurred.
* **Groups:**
  * **A1** `auth:get-session` — Better Auth session check. Limited to 100 per
    window per IP, and the limiter itself reads and writes MongoDB.
  * **A2** `auth:sign-in` — limited to 60 per window per IP. See the sign-in
    section for what "window" means here.
  * **B** uncached API, which queries MongoDB on every request: search,
    follows, me, notifications, payment options.
  * **C** CDN-cacheable API (`s-maxage=30`): products, stores, featured
    stores, events, store page, reviews. Queries MongoDB only on a cache miss.
  * **D** HTML pages and static assets, served by the CDN.

## 429 refusals versus real failures, per stage

The denominator is **all requests completed in that stage**.

| Stage | Requests | ok | 429 rate-limited | Real failures (5xx + timeout + network) | 5xx | Timeouts |
|---|---|---|---|---|---|---|
| 100 | 3,959 | 3,741 (94.49 %) | 218 (5.51 %) | 0 (0 %) | 0 | 0 |
| 250 | 8,032 | 7,479 (93.12 %) | 553 (6.88 %) | 0 (0 %) | 0 | 0 |
| 500 | 12,483 | 11,615 (93.05 %) | 837 (6.71 %) | 31 (0.25 %) | 0 | 31 |
| 750 | 13,259 | 12,007 (90.56 %) | 562 (4.24 %) | 690 (5.20 %) | 0 | 690 |
| 1000 | 18,151 | 15,261 (84.08 %) | 250 (1.38 %) | 2,640 (14.54 %) | 144 | 2,496 |

* Every 429 came from the auth endpoints:
  * session check: 211 / 542 / 829 / 556 / 250 per stage;
  * sign-in: 7 / 11 / 8 / 6 / 0 per stage.
* No database-backed or cacheable API endpoint returned 429.

## Per stage, per group

The denominator for `ok %` is n, the number of requests in that group in that
stage. Latency columns are p50/p95/p99 in ms.

| Stage | Group | n | ok | ok % | 429 | 5xx | timeout | latency, all requests | latency, ok requests |
|---|---|---|---|---|---|---|---|---|---|
| 100 | A1 get-session | 311 | 100 | 32.2 | 211 | 0 | 0 | 66/4687/4980 | 1660/4979/5090 |
| 100 | A2 sign-in | 15 | 8 | 53.3 | 7 | 0 | 0 | 214/2924/2924 | 1296/2924/2924 |
| 100 | B uncached API | 138 | 138 | 100.0 | 0 | 0 | 0 | 62/166/907 | 62/166/907 |
| 100 | C cacheable API | 1681 | 1681 | 100.0 | 0 | 0 | 0 | 26/74/150 | 26/74/150 |
| 100 | D pages/static | 1814 | 1814 | 100.0 | 0 | 0 | 0 | 23/55/121 | 23/55/121 |
| 250 | A1 get-session | 642 | 100 | 15.6 | 542 | 0 | 0 | 68/4396/5198 | 117/646/1754 |
| 250 | A2 sign-in | 32 | 21 | 65.6 | 11 | 0 | 0 | 224/1094/2039 | 251/563/994 |
| 250 | B uncached API | 376 | 376 | 100.0 | 0 | 0 | 0 | 63/762/4191 | 63/762/4191 |
| 250 | C cacheable API | 3890 | 3890 | 100.0 | 0 | 0 | 0 | 24/67/275 | 24/67/275 |
| 250 | D pages/static | 3092 | 3092 | 100.0 | 0 | 0 | 0 | 23/51/89 | 23/51/89 |
| 500 | A1 get-session | 930 | 100 | 10.8 | 829 | 0 | 1 | 5190/9605/11018 | 5964/7699/14475 |
| 500 | A2 sign-in | 47 | 12 | 25.5 | 8 | 0 | 27 | 15000/15001/15001 | 4019/7083/7083 |
| 500 | B uncached API | 473 | 470 | 99.4 | 0 | 0 | 3 | 6686/14306/14840 | 6679/14255/14755 |
| 500 | C cacheable API | 5824 | 5824 | 100.0 | 0 | 0 | 0 | 24/220/2263 | 24/220/2263 |
| 500 | D pages/static | 5209 | 5209 | 100.0 | 0 | 0 | 0 | 40/166/310 | 40/166/310 |
| 750 | A1 get-session | 927 | 98 | 10.6 | 556 | 0 | 273 | 12230/15001/15001 | 9908/11050/11817 |
| 750 | A2 sign-in | 51 | 4 | 7.8 | 6 | 0 | 41 | 15000/15001/15002 | 12373/14489/14489 |
| 750 | B uncached API | 520 | 179 | 34.4 | 0 | 0 | 341 | 15000/15001/15002 | 8555/14002/14802 |
| 750 | C cacheable API | 6338 | 6303 | 99.4 | 0 | 0 | 35 | 24/130/4702 | 24/110/1394 |
| 750 | D pages/static | 5423 | 5423 | 100.0 | 0 | 0 | 0 | 39/211/290 | 39/211/290 |
| 1000 | A1 get-session | 1598 | 38 | 2.4 | 250 | 67 | 1243 | 15000/15001/15059 | 10734/14523/14665 |
| 1000 | A2 sign-in | 69 | 9 | 13.0 | 0 | 8 | 52 | 15000/15004/15130 | 9723/14799/14799 |
| 1000 | B uncached API | 952 | 57 | 6.0 | 0 | 47 | 848 | 15000/15005/15075 | 8186/14728/14889 |
| 1000 | C cacheable API | 9240 | 8865 | 95.9 | 0 | 22 | 353 | 25/4152/15001 | 24/165/3070 |
| 1000 | D pages/static | 6292 | 6292 | 100.0 | 0 | 0 | 0 | 31/253/412 | 31/253/412 |

### Database endpoints, excluding 429 refusals

**Real failure rate** for the database-backed groups (A1 + A2 + B). The
denominator is the requests that the rate limiter let through, i.e. n minus
the 429s:

| Stage | Requests not rate-limited | Real failures | Real failure % |
|---|---|---|---|
| 100 | 464 − 218 = 246 | 0 | 0 % |
| 250 | 1050 − 553 = 497 | 0 | 0 % |
| 500 | 1450 − 837 = 613 | 31 | 5.1 % |
| 750 | 1498 − 562 = 936 | 655 | 70.0 % |
| 1000 | 2619 − 250 = 2369 | 2265 | 95.6 % |

## Reconciliation of the first report

The first report contained two figures that look contradictory:

* a column "database-backed failing": 47 % / 53 % / 60 % at 100 / 250 / 500
  VUs;
* the statement that "database endpoints other than login were 100 %
  successful up to 250 users".

Both are arithmetically correct. They use **different denominators**, and the
first column was mislabelled:

| Stage | "DB-backed" n = A1 + A2 + B | Failed | Fail % | 429 among failures | Session checks in n |
|---|---|---|---|---|---|
| 100 | 311 + 15 + 138 = 464 | 218 | 47.0 | 218 (all) | 311 (67 %) |
| 250 | 642 + 32 + 376 = 1,050 | 553 | 52.7 | 553 (all) | 642 (61 %) |
| 500 | 930 + 47 + 473 = 1,450 | 868 | 59.9 | 837 (+ 31 timeouts) | 930 (64 %) |

* **At 100 and 250 VUs every failure in that column was a 429 refusal.** The
  column measured the rate limiter, not MongoDB.
* **Group B** is the only group that hits the database on every request
  without the limiter in front.
  * It was 138 / 138 and 376 / 376 ok at 100 and 250 VUs.
  * At 500 VUs it was 470 / 473 ok, with p50 6.7 s.
* **The first report's database-backed latency column included the 429
  responses.** That is why its p95 (4.5 s at 100 VUs) disagreed with group
  B's p95 (166 ms).
* **Session-check successes hit the cap exactly.** `get-session` succeeded
  exactly 100 times in each of the 100, 250 and 500 stages, and 98 times at
  750. Session-check throughput was capped by policy for this single IP, so
  these stages do not measure the session endpoint's capacity.
* **Successful session checks were slow even at 100 VUs:** p50 1.66 s, against
  62 ms for group B. The limiter keeps one MongoDB document per IP and path,
  so every check from the single test IP updated the same document.
* **One figure in the first report was wrong.** It said reviews were "84 %
  successful at 1000 VUs". The cacheable-API group as a whole was 95.9 %
  (8,865 / 9,240).

## Why 7 of 15 sign-ins got 429 at 100 VUs

**Finding:** the 429s came from Better Auth's per-IP sign-in limit of 60. That
limit was already almost used up by the smoke run from the same IP. The
setting was not misconfigured; the result is a test artifact combined with how
the limiter's window works. No security limits were changed.

**Evidence**

1. **The account lockout did not fire.** The `auth_attempts` collection in the
   test database is empty. The lockout in `server/lib/loginGuard.ts` writes
   there and only locks an account after 8 failed passwords.
2. **The limiter's own record matches.** The test database's `rateLimit`
   collection holds exactly two rows, both for the Sandbox IP:
   * `13.233.77.197|/get-session`: count 100
   * `13.233.77.197|/sign-in/email`: count 10, last updated at the end of the
     run
3. **The window is not a fixed clock minute.** Better Auth 1.7.27 uses
   database storage (`dist/api/rate-limiter/index.mjs`, `consume`).
   * Its counter resets **only when 60 s have passed since the last allowed
     request**.
   * Each allowed request updates that timestamp; refused requests do not.
   * The custom rule (`"/sign-in/email": { window: 60, max: 60 }`) is applied
     correctly. It replaces the built-in 3 per 10 s sign-in rule.
   * The effective limit is therefore "60 sign-ins per IP in any run of
     activity without a 60-second pause". It is not "60 per calendar minute".
4. **The smoke run's sign-ins were still counted.** The smoke run made 52
   successful sign-ins from the same IP. Its last one was at 08:29:37.7. The
   full run's first sign-in completed at 08:30:30.2, 52.5 s later. That is
   less than 60 s, so the counter had not reset.
   * 52 + 8 = 60, so the 9th sign-in of the full run was refused.
5. **A replay of that logic reproduces the stage exactly.** Replaying all 266
   sign-ins from both runs in completion order through the limiter logic
   predicts all 15 outcomes of the 100-VU stage exactly: 8 allowed, then 7
   refused.
   * Across the whole run it matches 202 of 266.
   * Later stages diverge because timeouts and slow responses make completion
     order differ from the order the server processed requests in.

**What this means for launch**

On campus Wi-Fi, where many students share one public IP, a steady flow of
sign-ins never gets a 60-second pause. After 60 sign-ins, further sign-ins
from that IP are refused until 60 s pass with no successful sign-in. The same
applies to session checks after 100. This is the expected behaviour of the
configured limits, not a bug.

## Atlas test-project network access entry to remove manually

| Field | Value |
|---|---|
| Atlas organization | `6b034c224ddc20cbdf06c5eb` |
| Project | **campuscart-loadtest** (`6b1123ade01a8b803c21767e`), created 2026-12-03 |
| Entry | CIDR **`0.0.0.0/0`** |
| Comment | "Load-test staging only (Vercel functions have dynamic IPs)" |
| Other entries in this project | none |

**Steps:** Atlas → project **campuscart-loadtest** → Security → Network Access
→ the `0.0.0.0/0` row → Delete.

**Do not touch** project **Project 0** (`6b034c224ddc20cbdf06c61a`). That is
production, and it has its own entries:

* `0.0.0.0/0`, "Vercel serverless functions (no fixed IPs)", which the live
  site needs;
* `103.150.68.35/32`.

After the test entry is removed, the staging preview can no longer reach its
test database. Add the entry back (and create a new Vercel bypass token)
before any retest.

## What can and cannot be claimed

* **Not established:** a reliable stable capacity of 250 concurrent users.
  * Each stage lasted only 60 s.
  * Group B carried only 376 requests at 250 VUs, with p99 4.2 s.
  * Signed-in endpoints had single-digit request counts.
  * From 100 VUs upward, all traffic came from one IP, so session checks were
    capped by policy.
* **Supported by the data**, for this single-IP setup:
  * At 100 and 250 VUs, for 60 s each, there were no 5xx responses and no
    timeouts on any endpoint.
  * Every failure at those levels was a 429 from the auth limiter.
  * Uncached database requests slowed sharply at 500 VUs (p50 6.7 s).
  * At 750 VUs and above, most requests that got past the limiter failed
    (70 % and 96 %). The Vercel logs show `MongoWaitQueueTimeoutError` and
    30 s function timeouts.
* **A retest should:**
  * spread the load over several source IPs, or use one IP per simulated
    campus network;
  * hold each stage for at least 5 minutes;
  * leave at least 60 s with no auth traffic between runs, so rate-limit
    counters start fresh;
  * keep all rate limits enabled.
