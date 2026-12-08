#!/usr/bin/env node
/**
 * Per-stage breakdown of a load-test run, separating:
 *   - successful requests (2xx/3xx)
 *   - authentication rate-limit failures (HTTP 429)
 *   - infrastructure failures (5xx, timeouts, network errors)
 *   - other client errors (4xx except 429)
 * and latency for requests that need the database (function + MongoDB) versus
 * requests the CDN can answer from cache.
 *
 *   node loadtest/analyze.mjs <results dir>
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
const rows = readFileSync(join(dir, "requests.ndjson"), "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l))
  .filter((r) => !r.name.startsWith("learn:") && r.kind !== "vu");

// Responses the CDN caches for 30 s (s-maxage); everything else under /api runs a
// function and talks to MongoDB on every request.
const CDN_CACHED = new Set([
  "api:products",
  "api:stores",
  "api:stores/featured",
  "api:events/active",
  "api:stores/:id",
  "api:products/:id/reviews",
]);
const isDb = (r) => (r.kind === "api" && !CDN_CACHED.has(r.name)) || r.name.startsWith("auth:");
const isCdn = (r) => r.kind === "page" || r.kind === "static" || CDN_CACHED.has(r.name);

const pct = (a, p) =>
  a.length ? a[Math.min(a.length - 1, Math.floor((a.length * p) / 100))] : null;
const lat = (list) => {
  const ms = list.map((r) => r.ms).sort((a, b) => a - b);
  return { n: ms.length, p50: pct(ms, 50), p95: pct(ms, 95), p99: pct(ms, 99) };
};
const classify = (r) =>
  r.error
    ? "infra"
    : r.status >= 500
      ? "infra"
      : r.status === 429
        ? "rate429"
        : r.status >= 400
          ? "client4xx"
          : "ok";

const out = [];
const stages = meta.stages.map((s) => String(s.n));
for (const st of stages) {
  const list = rows.filter((r) => r.stage === st);
  if (!list.length) continue;
  const t0 = Math.min(...list.map((r) => r.t)),
    t1 = Math.max(...list.map((r) => r.t));
  const secs = Math.max(1, (t1 - t0) / 1000);
  const c = { ok: 0, rate429: 0, infra: 0, client4xx: 0 };
  for (const r of list) c[classify(r)]++;
  const infra = list.filter((r) => classify(r) === "infra");
  const n = list.length;
  const pc = (x) => +((x / n) * 100).toFixed(2);
  const db = list.filter(isDb),
    cdn = list.filter(isCdn);
  const by429 = {};
  for (const r of list.filter((r) => r.status === 429)) by429[r.name] = (by429[r.name] ?? 0) + 1;
  out.push({
    stage_vus: +st,
    active_vus: new Set(list.map((r) => r.vu)).size,
    seconds: Math.round(secs),
    requests: n,
    rps: +(n / secs).toFixed(1),
    success_pct: pc(c.ok),
    rate_limited_429: c.rate429,
    rate_limited_pct: pc(c.rate429),
    rate_limited_by_endpoint: by429,
    infra_failures: c.infra,
    infra_pct: pc(c.infra),
    http_5xx: infra.filter((r) => !r.error).length,
    timeouts: infra.filter((r) => r.error === "timeout").length,
    network_errors: infra.filter((r) => r.error && r.error !== "timeout").length,
    other_4xx: c.client4xx,
    all: lat(list),
    successful: lat(list.filter((r) => classify(r) === "ok")),
    db_backed_all: {
      ...lat(db),
      fail_pct: db.length
        ? +((db.filter((r) => classify(r) !== "ok").length / db.length) * 100).toFixed(1)
        : 0,
    },
    db_backed_ok: lat(db.filter((r) => classify(r) === "ok")),
    cdn_cached_ok: lat(cdn.filter((r) => classify(r) === "ok")),
    db_rps: +(db.length / secs).toFixed(1),
  });
}
writeFileSync(join(dir, "analysis.json"), JSON.stringify({ meta, stages: out }, null, 2));
const f = (x) => (x == null ? "-" : x);
console.log(
  "VUs|active|RPS|ok%|429|429%|5xx|timeouts|net|4xx|p50|p95|p99|DB p50|DB p95|DB p99|DB fail%|DB rps|CDN p50|CDN p95",
);
for (const s of out)
  console.log(
    [
      s.stage_vus,
      s.active_vus,
      s.rps,
      s.success_pct,
      s.rate_limited_429,
      s.rate_limited_pct,
      s.http_5xx,
      s.timeouts,
      s.network_errors,
      s.other_4xx,
      s.all.p50,
      s.all.p95,
      s.all.p99,
      s.db_backed_all.p50,
      s.db_backed_all.p95,
      s.db_backed_all.p99,
      s.db_backed_all.fail_pct,
      s.db_rps,
      f(s.cdn_cached_ok.p50),
      f(s.cdn_cached_ok.p95),
    ].join("|"),
  );
for (const s of out)
  console.log(s.stage_vus, "429 by endpoint:", JSON.stringify(s.rate_limited_by_endpoint));
if (meta.abortReason) console.log("AUTO-STOPPED:", meta.abortReason);
