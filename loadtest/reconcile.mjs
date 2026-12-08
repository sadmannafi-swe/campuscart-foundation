#!/usr/bin/env node
/**
 * Reconciles the percentages in a load-test report against the raw rows.
 * For every stage it prints each endpoint group with its own denominator
 * (number of requests completed in that stage for that group) and the exact
 * status breakdown, so every percentage in the report can be traced back.
 *
 *   node loadtest/reconcile.mjs <results dir>
 *
 * Notes on attribution: a row's `stage` is the stage that was running when the
 * response (or timeout) completed, not when the request was sent.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const rows = readFileSync(join(dir, "requests.ndjson"), "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l))
  .filter((r) => !r.name.startsWith("learn:") && r.kind !== "vu");

const CDN_CACHED = new Set([
  "api:products",
  "api:stores",
  "api:stores/featured",
  "api:events/active",
  "api:stores/:id",
  "api:products/:id/reviews",
]);
const group = (r) =>
  r.name === "auth:get-session"
    ? "A1 auth:get-session"
    : r.name.startsWith("auth:")
      ? "A2 auth:other (sign-in)"
      : r.kind === "api" && !CDN_CACHED.has(r.name)
        ? "B  api: uncached (DB every request)"
        : r.kind === "api"
          ? "C  api: CDN-cacheable (DB on cache miss)"
          : "D  page/static (CDN)";
const cls = (r) =>
  r.error === "timeout"
    ? "timeout"
    : r.error
      ? "net"
      : r.status >= 500
        ? "5xx"
        : r.status === 429
          ? "429"
          : r.status >= 400
            ? "4xx"
            : "ok";
const pct = (a, p) =>
  a.length ? a[Math.min(a.length - 1, Math.floor((a.length * p) / 100))] : "-";
const lat = (l) => {
  const s = l.map((r) => r.ms).sort((a, b) => a - b);
  return `${pct(s, 50)}/${pct(s, 95)}/${pct(s, 99)}`;
};

function summarize(list) {
  const c = { n: list.length, ok: 0, 429: 0, "5xx": 0, timeout: 0, net: 0, "4xx": 0 };
  const st4 = {};
  for (const r of list) {
    const k = cls(r);
    c[k]++;
    if (k === "4xx") st4[r.status] = (st4[r.status] ?? 0) + 1;
  }
  const p = (x) => (c.n ? ((x / c.n) * 100).toFixed(1) : "-");
  return {
    ...c,
    okPct: p(c.ok),
    failPct: p(c.n - c.ok),
    p429: p(c["429"]),
    other4xx: st4,
    latAll: lat(list),
    latOk: lat(list.filter((r) => cls(r) === "ok")),
  };
}

const out = {};
const stages = [...new Set(rows.map((r) => r.stage))];
for (const st of stages) {
  const list = rows.filter((r) => r.stage === st);
  const groups = {};
  for (const r of list) (groups[group(r)] ??= []).push(r);
  const byName = {};
  for (const r of list) (byName[r.name] ??= []).push(r);
  const dbLegacy = list.filter(
    (r) => (r.kind === "api" && !CDN_CACHED.has(r.name)) || r.name.startsWith("auth:"),
  );
  out[st] = {
    all: summarize(list),
    legacy_db_backed: summarize(dbLegacy),
    groups: Object.fromEntries(
      Object.entries(groups)
        .sort()
        .map(([k, v]) => [k, summarize(v)]),
    ),
    endpoints: Object.fromEntries(
      Object.entries(byName)
        .sort()
        .map(([k, v]) => [k, summarize(v)]),
    ),
  };
}
writeFileSync(join(dir, "reconcile.json"), JSON.stringify(out, null, 2));

const line = (label, s) =>
  `${label.padEnd(44)} n=${String(s.n).padStart(5)} ok=${String(s.ok).padStart(5)} (${s.okPct}%) 429=${s["429"]} 5xx=${s["5xx"]} to=${s.timeout} net=${s.net} 4xx=${s["4xx"]}${Object.keys(s.other4xx).length ? JSON.stringify(s.other4xx) : ""} lat(all)=${s.latAll} lat(ok)=${s.latOk}`;
for (const [st, o] of Object.entries(out)) {
  console.log(`\n=== stage ${st}`);
  console.log(line("ALL", o.all));
  console.log(line("legacy 'DB-backed' (A1+A2+B)", o.legacy_db_backed));
  for (const [g, s] of Object.entries(o.groups)) console.log(line(g, s));
  if (process.env.ENDPOINTS)
    for (const [g, s] of Object.entries(o.endpoints)) console.log(line("  " + g, s));
}
