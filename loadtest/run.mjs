#!/usr/bin/env node
/**
 * CampusCart load test: ramps virtual users (VUs) 100 → 250 → 500 → 750 → 1000,
 * holds the peak, and records every request.
 *
 * Each VU behaves like one student on the site: it opens the page (HTML + JS/CSS
 * from the CDN, then the API calls the SPA makes), browses stores, products,
 * categories and search, adds to cart (client-side; checkout asks the API for
 * payment options), opens the login/registration pages, and — for the share of
 * VUs with a test account — signs in, follows/unfollows a store and reads
 * notifications. Think time between steps is random (2–8 s by default).
 *
 * NEVER point this at production. It refuses to run unless the target has been
 * named in LOADTEST_ALLOW_HOST and is not the production host.
 *
 * Env:
 *   BASE_URL              staging URL (required), e.g. https://campuscart-git-loadtest-….vercel.app
 *   LOADTEST_ALLOW_HOST   must equal BASE_URL's host (an explicit "yes, this one")
 *   STAGES                comma list of VU levels (default 100,250,500,750,1000)
 *   STAGE_SEC             seconds at each ramp level (default 60)
 *   HOLD_SEC              seconds to hold the last level (default 300)
 *   THINK_MIN / THINK_MAX think time between steps, seconds (default 2 / 8)
 *   ACCOUNTS_FILE         JSON [{email,password}] of synthetic test accounts (optional)
 *   LOGIN_SHARE           share of VUs that sign in (default 0.2)
 *   BYPASS_TOKEN          Vercel protection-bypass token for the staging deployment (optional)
 *   OUT                   results directory (default ./loadtest/results/<timestamp>)
 *   ABORT_ERROR_RATE      stop if the 30 s error rate exceeds this (default 0.5)
 *   ABORT_P95_MS          stop if the 30 s p95 exceeds this for 3 checks in a row (default 15000)
 *   TIMEOUT_MS            per-request timeout (default 15000)
 */
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join } from "node:path";

const PROD_HOSTS = ["campuscart-foundation.vercel.app"];
const env = (k, d) => process.env[k] ?? d;
const BASE = env("BASE_URL", "").replace(/\/$/, "");
if (!BASE) throw new Error("BASE_URL is required");
const host = new URL(BASE).host;
if (PROD_HOSTS.includes(host)) throw new Error(`Refusing to load-test production (${host}).`);
if (env("LOADTEST_ALLOW_HOST") !== host)
  throw new Error(`Set LOADTEST_ALLOW_HOST=${host} to confirm this is the staging target.`);

const STAGES = env("STAGES", "100,250,500,750,1000").split(",").map(Number);
const STAGE_SEC = Number(env("STAGE_SEC", 60));
const HOLD_SEC = Number(env("HOLD_SEC", 300));
const THINK_MIN = Number(env("THINK_MIN", 2)) * 1000;
const THINK_MAX = Number(env("THINK_MAX", 8)) * 1000;
const TIMEOUT = Number(env("TIMEOUT_MS", 15000));
const LOGIN_SHARE = Number(env("LOGIN_SHARE", 0.2));
const ABORT_ERR = Number(env("ABORT_ERROR_RATE", 0.5));
const ABORT_P95 = Number(env("ABORT_P95_MS", 15000));
const BYPASS = env("BYPASS_TOKEN", "");
const ACCOUNTS = process.env.ACCOUNTS_FILE
  ? JSON.parse(readFileSync(process.env.ACCOUNTS_FILE, "utf8"))
  : [];
const OUT = env("OUT", join("loadtest", "results", new Date().toISOString().replace(/[:.]/g, "-")));
mkdirSync(OUT, { recursive: true });
const RAW = join(OUT, "requests.ndjson");
writeFileSync(RAW, "");

const UNI = "diu";
const SEARCH_WORDS = [
  "book",
  "calculator",
  "shirt",
  "bag",
  "lamp",
  "notes",
  "pen",
  "headphone",
  "cable",
  "charger",
  "mouse",
  "keyboard",
  "bottle",
  "shoes",
  "watch",
  "tshirt",
  "food",
  "cake",
  "laptop",
  "phone",
  "fan",
  "pillow",
  "jacket",
  "mug",
  "sticker",
];

// ───────────────────────── measurement ─────────────────────────
const t0 = Date.now();
let stageLabel = "warmup";
const recent = []; // {t, ms, ok} for the abort guard
let buffer = [];
function record(r) {
  r.stage = stageLabel;
  r.t = Date.now() - t0;
  buffer.push(JSON.stringify(r));
  recent.push({ t: Date.now(), ms: r.ms, ok: r.ok });
  if (buffer.length >= 500) flush();
}
function flush() {
  if (!buffer.length) return;
  appendFileSync(RAW, buffer.join("\n") + "\n");
  buffer = [];
}

const baseHeaders = {
  "user-agent": "CampusCart-loadtest/1.0 (staging; synthetic traffic)",
  "accept-language": "en",
  ...(BYPASS ? { "x-vercel-protection-bypass": BYPASS } : {}),
};

async function req(vu, name, path, { method = "GET", body, kind = "api", read = true } = {}) {
  const headers = { ...baseHeaders };
  if (vu.cookie) headers.cookie = vu.cookie;
  if (body !== undefined) {
    headers["content-type"] = "application/json";
    headers.origin = BASE;
  }
  const start = performance.now();
  let status = 0,
    error = null,
    data = null;
  try {
    const res = await fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT),
    });
    status = res.status;
    const set = res.headers.getSetCookie?.() ?? [];
    for (const c of set) {
      const [pair] = c.split(";");
      const [k] = pair.split("=");
      vu.jar[k] = pair;
    }
    if (set.length) vu.cookie = Object.values(vu.jar).join("; ");
    if (read) {
      const text = await res.text();
      if (kind === "api" && res.headers.get("content-type")?.includes("json")) {
        try {
          data = JSON.parse(text);
        } catch {
          /* counted by status */
        }
      }
    } else {
      await res.body?.cancel();
    }
  } catch (e) {
    error = e?.name === "TimeoutError" ? "timeout" : (e?.cause?.code ?? e?.name ?? "error");
  }
  const ms = performance.now() - start;
  const ok = !error && status > 0 && status < 400;
  record({ vu: vu.id, name, method, kind, status, ms: Math.round(ms), ok, error });
  return { status, data, ok };
}

// ───────────────────────── catalogue (learned at runtime) ─────────────────────────
const catalog = { products: [], stores: [], categories: [], assets: [] };
function pick(a) {
  return a[Math.floor(Math.random() * a.length)];
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const think = () => sleep(THINK_MIN + Math.random() * (THINK_MAX - THINK_MIN));

async function learnCatalog() {
  const probe = { id: 0, jar: {}, cookie: "" };
  const html = await fetch(BASE + "/diu", { headers: baseHeaders }).then((r) => r.text());
  catalog.assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g)].map(
    (m) => m[1],
  );
  const p = await req(probe, "learn:products", `/api/products?university=${UNI}`);
  const s = await req(probe, "learn:stores", `/api/stores?university=${UNI}`);
  catalog.products = Array.isArray(p.data) ? p.data : [];
  catalog.stores = Array.isArray(s.data) ? s.data : [];
  catalog.categories = [...new Set(catalog.products.map((x) => x.category).filter(Boolean))];
  console.log(
    `catalogue: ${catalog.products.length} products, ${catalog.stores.length} stores, ` +
      `${catalog.categories.length} categories, ${catalog.assets.length} static assets`,
  );
  if (!catalog.products.length || !catalog.stores.length)
    throw new Error("Staging has no synthetic products/stores — seed it first.");
}

// ───────────────────────── user journeys ─────────────────────────
/** A full page load: HTML + static assets (CDN) + the SPA's session check. */
async function openPage(vu, path) {
  await req(vu, "page:" + path.split("?")[0].replace(/\/[0-9a-f-]{8,}.*$/, "/:id"), path, {
    kind: "page",
    read: false,
  });
  if (!vu.assetsLoaded) {
    for (const a of catalog.assets)
      await req(vu, "static:asset", a, { kind: "static", read: false });
    vu.assetsLoaded = true;
  }
  await req(vu, "auth:get-session", "/api/auth/get-session");
}

const steps = {
  async home(vu) {
    await openPage(vu, "/diu");
    await Promise.all([
      req(vu, "api:stores/featured", `/api/stores/featured?university=${UNI}`),
      req(vu, "api:products", `/api/products?university=${UNI}`),
      req(vu, "api:events/active", `/api/events/active?university=${UNI}`),
    ]);
  },
  async browseStores(vu) {
    await req(vu, "api:stores", `/api/stores?university=${UNI}`);
  },
  async store(vu) {
    const s = pick(catalog.stores);
    await Promise.all([
      req(vu, "api:stores/:id", `/api/stores/${s.id}?university=${UNI}`),
      req(vu, "api:products", `/api/products?university=${UNI}`),
      vu.signedIn ? req(vu, "api:follows/stores/:id", `/api/follows/stores/${s.id}`) : null,
    ]);
    vu.lastStore = s.id;
  },
  async product(vu) {
    const p = pick(catalog.products);
    await Promise.all([
      req(vu, "api:products", `/api/products?university=${UNI}`),
      req(vu, "api:products/:id/reviews", `/api/products/${p.id}/reviews?university=${UNI}`),
    ]);
    vu.lastProduct = p.id;
  },
  async search(vu) {
    const q = pick(SEARCH_WORDS) + (Math.random() < 0.3 ? " " + pick(SEARCH_WORDS) : "");
    await req(
      vu,
      "api:search",
      `/api/search?university=${UNI}&scope=marketplace&q=${encodeURIComponent(q)}`,
    );
  },
  async category(vu) {
    // Category pages filter the (CDN-cached) product list in the browser.
    await req(vu, "api:products", `/api/products?university=${UNI}`);
    vu.lastCategory = pick(catalog.categories);
  },
  async addToCart(vu) {
    // The cart lives in the browser; adding makes no request. Remember the item.
    vu.cart.add(vu.lastProduct ?? pick(catalog.products).id);
  },
  async viewCart(vu) {
    if (!vu.cart.size) vu.cart.add(pick(catalog.products).id);
    await req(vu, "api:products", `/api/products?university=${UNI}`);
    // Checkout (payment options) is for signed-in buyers only.
    if (!vu.signedIn) return;
    await req(vu, "api:orders/payment-options", "/api/orders/payment-options", {
      method: "POST",
      body: { product_ids: [...vu.cart].slice(0, 10) },
    });
  },
  async loginPage(vu) {
    await openPage(vu, "/auth");
  },
  async registerPage(vu) {
    await openPage(vu, "/sell/register");
  },
  async signIn(vu) {
    if (!vu.account || vu.signedIn) return;
    const r = await req(vu, "auth:sign-in", "/api/auth/sign-in/email", {
      method: "POST",
      body: { email: vu.account.email, password: vu.account.password },
    });
    vu.signedIn = r.ok;
    if (r.ok) await req(vu, "auth:get-session", "/api/auth/get-session");
  },
  async follow(vu) {
    if (!vu.signedIn) return;
    const id = vu.lastStore ?? pick(catalog.stores).id;
    const following = Math.random() < 0.5;
    await req(vu, following ? "api:follow" : "api:unfollow", `/api/follows/stores/${id}`, {
      method: following ? "POST" : "DELETE",
      body: following ? {} : undefined,
    });
  },
  async notifications(vu) {
    if (!vu.signedIn) return;
    const r = await req(vu, "api:notifications", "/api/notifications?audience=buyer");
    const unread = Array.isArray(r.data) ? r.data.filter((n) => !n.read_at).map((n) => n.id) : [];
    if (unread.length)
      await req(vu, "api:notifications/read", "/api/notifications/read", {
        method: "POST",
        body: { ids: unread.slice(0, 20) },
      });
  },
  async myAccount(vu) {
    if (!vu.signedIn) return;
    await Promise.all([req(vu, "api:me", "/api/me"), req(vu, "api:follows", "/api/follows")]);
  },
};

// Weighted next step: mostly browsing, a little auth and writing.
const WEIGHTS = [
  ["home", 10],
  ["browseStores", 10],
  ["store", 14],
  ["product", 20],
  ["search", 12],
  ["category", 10],
  ["addToCart", 8],
  ["viewCart", 6],
  ["loginPage", 3],
  ["registerPage", 2],
  ["follow", 3],
  ["notifications", 2],
  ["myAccount", 2],
];
const TOTAL_W = WEIGHTS.reduce((s, [, w]) => s + w, 0);
function nextStep() {
  let r = Math.random() * TOTAL_W;
  for (const [n, w] of WEIGHTS) if ((r -= w) < 0) return n;
  return "home";
}

let stopping = false;
let abortReason = null;
const vus = [];
let nextAccount = 0;

async function vuLoop(vu) {
  // A visit starts at the home page; some visitors then sign in.
  await sleep(Math.random() * 3000);
  while (vu.active && !stopping) {
    try {
      if (!vu.started) {
        await steps.home(vu);
        vu.started = true;
        if (vu.account && Math.random() < 0.8) {
          await think();
          await steps.signIn(vu);
        }
      } else {
        await steps[nextStep()](vu);
      }
    } catch (e) {
      record({
        vu: vu.id,
        name: "vu:exception",
        method: "-",
        kind: "vu",
        status: 0,
        ms: 0,
        ok: false,
        error: String(e?.message ?? e),
      });
    }
    await think();
    // About 1 in 25 steps a visitor leaves and a new one arrives (fresh page load).
    if (Math.random() < 0.04)
      Object.assign(vu, { started: false, cart: new Set(), assetsLoaded: false });
  }
}

function setVUs(n) {
  while (vus.filter((v) => v.active).length < n) {
    const id = vus.length + 1;
    const wantsAccount = ACCOUNTS.length && Math.random() < LOGIN_SHARE;
    const vu = {
      id,
      active: true,
      jar: {},
      cookie: "",
      cart: new Set(),
      started: false,
      account: wantsAccount ? ACCOUNTS[nextAccount++ % ACCOUNTS.length] : null,
    };
    vus.push(vu);
    vuLoop(vu);
  }
}

// ───────────────────────── safety guard ─────────────────────────
let slowStreak = 0;
const guard = setInterval(() => {
  const now = Date.now();
  while (recent.length && recent[0].t < now - 30000) recent.shift();
  const active = vus.filter((v) => v.active).length;
  if (recent.length < 50) return;
  const errRate = recent.filter((r) => !r.ok).length / recent.length;
  const sorted = recent.map((r) => r.ms).sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)];
  const rps = (recent.length / 30).toFixed(0);
  console.log(
    `[${((now - t0) / 1000).toFixed(0)}s] ${stageLabel} vus=${active} rps≈${rps} ` +
      `err=${(errRate * 100).toFixed(1)}% p95=${p95}ms`,
  );
  // Timed-out requests are recorded at the timeout, so p95 can equal but never exceed it.
  slowStreak = p95 >= Math.min(ABORT_P95, TIMEOUT) ? slowStreak + 1 : 0;
  if (errRate > ABORT_ERR) abortReason = `error rate ${(errRate * 100).toFixed(1)}% over 30 s`;
  else if (slowStreak >= 3) abortReason = `p95 above ${ABORT_P95} ms for 30 s`;
  if (abortReason && !stopping) {
    console.log(`AUTO-STOP: ${abortReason}`);
    stopping = true;
  }
}, 10000);

// ───────────────────────── run ─────────────────────────
async function main() {
  await learnCatalog();
  const plan = STAGES.map((n, i) => ({ n, sec: i === STAGES.length - 1 ? HOLD_SEC : STAGE_SEC }));
  const meta = {
    base: BASE,
    stages: plan,
    think: [THINK_MIN, THINK_MAX],
    started: new Date().toISOString(),
    loginShare: LOGIN_SHARE,
    accounts: ACCOUNTS.length,
  };
  writeFileSync(join(OUT, "meta.json"), JSON.stringify(meta, null, 2));
  for (const { n, sec } of plan) {
    if (stopping) break;
    stageLabel = `${n}`;
    console.log(`── stage ${n} VUs for ${sec}s`);
    setVUs(n);
    const end = Date.now() + sec * 1000;
    while (Date.now() < end && !stopping) await sleep(500);
  }
  stopping = true;
  vus.forEach((v) => (v.active = false));
  await sleep(TIMEOUT + 1000); // let in-flight requests finish
  clearInterval(guard);
  flush();
  meta.finished = new Date().toISOString();
  meta.abortReason = abortReason;
  writeFileSync(join(OUT, "meta.json"), JSON.stringify(meta, null, 2));
  console.log(`done → ${OUT}${abortReason ? ` (auto-stopped: ${abortReason})` : ""}`);
}
process.on("SIGINT", () => {
  console.log("stopping…");
  stopping = true;
});
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
