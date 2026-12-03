# CampusCart load test — results and reconciliation (2026-12-03)

Target: isolated staging preview (branch `claude/upbeat-darwin-2nfz42`, Vercel `bom1`)
backed by a separate Atlas M0 cluster (`campuscart-loadtest` project, database
`campuscart_loadtest`, synthetic data only). Production was not touched.

Load generator: one Vercel Sandbox in `bom1` (4 vCPU), so **all virtual users
shared one source IP**. Stages of 60 s at 100 / 250 / 500 / 750 / 1000 VUs; the
planned 300 s hold at 1000 VUs was cut after ~60 s by the safety guard (p95 at
the 15 s client timeout). Think time 2–8 s; 20 % of VUs sign in with one of 40
test accounts.

Scripts: `run.mjs` (generator), `report.mjs`, `analyze.mjs`, `reconcile.mjs`
(this reconciliation). Raw per-request rows (`requests.ndjson`, 55,886 rows)
are in Vercel Sandbox snapshot `snap_J1JVV8pA6ZVaK31mSX7tuLGwllrQ` under
`/vercel/lt/out-full` and `/vercel/lt/out-smoke` (expires 2026-12-10); they
could not be copied into git through the available tooling.

## How rows are counted

* A row's stage is the stage running when the response (or the 15 s client
  timeout) **completed**, so slow requests sent late in one stage are counted
  in the next.
* Outcome classes: `ok` = HTTP < 400; `429`; `5xx`; `timeout` (no response in
  15 s); `net` (connection error); other `4xx` (none occurred).
* Groups:
  * **A1** `auth:get-session` — Better Auth session check (rate-limited, 100 /
    60 s per IP; the limiter itself reads and writes MongoDB).
  * **A2** `auth:sign-in` — 60 / 60 s per IP configured.
  * **B** uncached API (hits MongoDB every time): search, follows, me,
    notifications, payment options.
  * **C** CDN-cacheable API (`s-maxage=30`): products, stores, featured
    stores, events, store page, reviews. Hits MongoDB only on a cache miss.
  * **D** HTML pages and static assets (CDN).

## Per stage, per group (denominator = n of that group in that stage)

| Stage | Group | n | ok | ok % | 429 | 5xx | timeout | latency all p50/p95/p99 ms | latency ok p50/p95/p99 ms |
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

Stage totals (all groups): 100 → 3,959 requests, 94.5 % ok; 250 → 8,032, 93.1 %;
500 → 12,483, 93.0 %; 750 → 13,259, 90.6 %; 1000 → 18,151, 84.1 %.

## Reconciliation of the first report

The first report's column "database-backed failing" (47 % / 53 % / 60 % at
100 / 250 / 500 VUs) and its statement that "database endpoints other than
login were 100 % successful up to 250 users" are both arithmetically correct,
but they use **different denominators**, and the first column was mislabelled:

| Stage | "DB-backed" n = A1 + A2 + B | failed | fail % | of which get-session | get-session share of n |
|---|---|---|---|---|---|
| 100 | 311 + 15 + 138 = 464 | 218 (all 429) | 47.0 | 211 | 67 % |
| 250 | 642 + 32 + 376 = 1050 | 553 (all 429) | 52.7 | 542 | 61 % |
| 500 | 930 + 47 + 473 = 1450 | 868 (837 × 429, 31 timeouts) | 59.9 | 830 | 64 % |

* At 100–250 VUs **every** failure in that column is an HTTP 429 from the auth
  rate limiter; none is a database or infrastructure failure. The "47 % failing"
  figure therefore measured the rate limiter, not MongoDB.
* The B group (the only group that is "database on every request" without the
  limiter) is 138/138 and 376/376 ok; at 500 VUs 470/473 ok but with p50 6.7 s.
* The first report's "DB-backed p50/p95/p99" column also mixed in the 429
  responses, which is why its p95 (4.5 s at 100 VUs) disagrees with group B's
  p95 (166 ms).
* `get-session` succeeded **exactly 100 times per 60 s** in each of the first
  three stages (100, 100, 100 — and 98 at 750). That is the configured
  100 / 60 s per-IP limit: with one source IP, session-check throughput was
  capped by policy, so these stages say nothing about the session endpoint's
  real capacity.
* Successful session checks were slow even at 100 VUs (p50 1.66 s vs 62 ms for
  group B). The limiter stores its counter in one MongoDB document per IP and
  path, so with one IP every check updates the same document.
* Unexplained: sign-in returned 429 for 7 of 15 attempts at 100 VUs although
  the configured limit is 60 / 60 s. Not investigated yet; it may be a
  built-in Better Auth sign-in rule applying in addition to the custom rule.
* The first report said reviews were "84 % successful at 1000 VUs"; the
  cacheable-API group as a whole was 95.9 % (8,865 / 9,240).

## What can and cannot be claimed

* **Not established:** a reliable stable capacity of 250 concurrent users.
  * Each stage lasted only 60 s.
  * Group B carried only 376 requests at 250 VUs (about 6/s), with p99 4.2 s.
  * Signed-in paths were too few to judge (single digits for me, notifications
    and payment options).
  * Session checks were capped by the per-IP limit from 100 VUs upward, so the
    signed-in experience was degraded at every stage of this test.
* **Supported by the data:**
  * Under this single-IP setup, anonymous browsing (CDN pages plus cacheable
    API) and uncached search showed no 5xx and no timeouts at 100 and 250 VUs
    for 60 s.
  * Uncached database requests slowed sharply at 500 VUs (p50 6.7 s).
  * Uncached database requests failed at 750 VUs and above (34 % then 6 % ok),
    with `MongoWaitQueueTimeoutError` and 30 s function timeouts in the
    Vercel logs.
* To measure real capacity, re-run after the fixes with the load spread over
  several source IPs, or with one IP per simulated campus network, and with
  at least a 5-minute hold per stage. Keep the rate limits enabled.
