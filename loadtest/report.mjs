#!/usr/bin/env node
/** Summarise a load-test run: node loadtest/report.mjs <results dir> */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: report.mjs <results dir>");
const meta = JSON.parse(readFileSync(join(dir, "meta.json"), "utf8"));
const rows = readFileSync(join(dir, "requests.ndjson"), "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l))
  .filter((r) => !r.name.startsWith("learn:"));

const pct = (s, p) => (s.length ? s[Math.min(s.length - 1, Math.floor((s.length * p) / 100))] : 0);
function stats(list) {
  const ms = list.map((r) => r.ms).sort((a, b) => a - b);
  const span = list.length
    ? (Math.max(...list.map((r) => r.t)) - Math.min(...list.map((r) => r.t))) / 1000 || 1
    : 1;
  const fail = list.filter((r) => !r.ok);
  const byStatus = {};
  for (const r of fail) {
    const k = r.error ?? String(r.status);
    byStatus[k] = (byStatus[k] ?? 0) + 1;
  }
  return {
    requests: list.length,
    ok: list.length - fail.length,
    failed: fail.length,
    error_rate: list.length ? +((fail.length / list.length) * 100).toFixed(2) : 0,
    rps: +(list.length / span).toFixed(1),
    avg_ms: ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : 0,
    p50_ms: pct(ms, 50),
    p95_ms: pct(ms, 95),
    p99_ms: pct(ms, 99),
    max_ms: ms.at(-1) ?? 0,
    timeouts: fail.filter((r) => r.error === "timeout").length,
    rate_limited_429: list.filter((r) => r.status === 429).length,
    failures: byStatus,
  };
}

const stages = [...new Set(rows.map((r) => r.stage))];
const out = { meta, overall: stats(rows), stages: {}, endpoints: {} };
for (const s of stages) {
  const list = rows.filter((r) => r.stage === s);
  out.stages[s] = {
    all: stats(list),
    excluding_auth_429: stats(
      list.filter((r) => !(r.status === 429 && r.name.startsWith("auth:"))),
    ),
  };
}
for (const n of [...new Set(rows.map((r) => r.name))].sort()) {
  out.endpoints[n] = {};
  for (const s of stages) {
    const list = rows.filter((r) => r.name === n && r.stage === s);
    if (list.length) out.endpoints[n][s] = stats(list);
  }
}
// Per-second throughput and p95 time series.
const series = {};
for (const r of rows) {
  const sec = Math.floor(r.t / 1000);
  (series[sec] ??= []).push(r);
}
out.timeline = Object.entries(series).map(([sec, l]) => {
  const ms = l.map((r) => r.ms).sort((a, b) => a - b);
  return {
    sec: +sec,
    stage: l[0].stage,
    rps: l.length,
    err: l.filter((r) => !r.ok).length,
    p95: pct(ms, 95),
  };
});
writeFileSync(join(dir, "summary.json"), JSON.stringify(out, null, 2));

const line = (k, s) =>
  `| ${k} | ${s.requests} | ${s.ok} | ${s.failed} (${s.error_rate}%) | ${s.rps} | ${s.avg_ms} | ${s.p50_ms} | ${s.p95_ms} | ${s.p99_ms} | ${s.timeouts} | ${s.rate_limited_429} |`;
console.log("| VUs | requests | ok | failed | RPS | avg ms | p50 | p95 | p99 | timeouts | 429 |");
console.log("|---|---|---|---|---|---|---|---|---|---|---|");
for (const s of stages) console.log(line(s, out.stages[s].all));
console.log(line("overall", out.overall));
console.log(
  "\nfailures by stage:",
  JSON.stringify(Object.fromEntries(stages.map((s) => [s, out.stages[s].all.failures]))),
);
if (meta.abortReason) console.log("AUTO-STOPPED:", meta.abortReason);
