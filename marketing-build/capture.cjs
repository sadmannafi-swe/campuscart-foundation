// Captures the real CampusCart UI (local build + local demo DB) for mockups.
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const BASE = "http://localhost:4173";
const OUT = path.join(__dirname, "ui");
fs.mkdirSync(OUT, { recursive: true });
const PW = "Demo-Password-2026";
const only = process.argv.slice(2);

async function setup(ctx) {
  await ctx.route(/res\.cloudinary\.com\/mkcloud\//, (route) => {
    const name = route
      .request()
      .url()
      .split("/")
      .pop()
      .replace(/\.(png|jpg|webp|avif)$/, "");
    const f = path.join(__dirname, "products", `${name}.png`);
    if (fs.existsSync(f)) return route.fulfill({ path: f, contentType: "image/png" });
    return route.fulfill({ status: 404, body: "" });
  });
}
async function login(ctx, email) {
  const r = await ctx.request.post(`${BASE}/api/auth/sign-in/email`, {
    data: { email, password: PW },
    headers: { origin: BASE },
  });
  if (!r.ok()) throw new Error("login " + email + " " + r.status());
}
async function shot(page, name, url, opts = {}) {
  if (only.length && !only.some((o) => name.startsWith(o))) return;
  if (url) await page.goto(BASE + url, { waitUntil: "networkidle" });
  if (opts.before) await opts.before(page);
  await page.waitForTimeout(opts.wait ?? 900);
  await page.addStyleTag({
    content: "*{caret-color:transparent!important} [data-sonner-toaster]{display:none!important}",
  });
  await page.screenshot({ path: path.join(OUT, name + ".png"), fullPage: !!opts.full });
  console.log("ok", name);
}

(async () => {
  const b = await chromium.launch();
  const api = await (await fetch(`${BASE}/api/products?university=diu&limit=50`)).json();
  const list = api.items || api.products || api;
  const by = (n) => list.find((p) => p.name.includes(n));
  const ids = JSON.parse(fs.readFileSync(path.join(__dirname, "demo-ids.json"), "utf8"));
  fs.writeFileSync(path.join(OUT, "_products.json"), JSON.stringify(list.slice(0, 3), null, 1));

  // ---- phone, signed out
  const phone = {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
  };
  let ctx = await b.newContext(phone);
  await setup(ctx);
  let p = await ctx.newPage();
  await shot(p, "m-home", "/diu");
  await shot(p, "m-home-full", "/diu", { full: true });
  await shot(p, "m-products", "/products");
  const tee = by("হ্যান্ডপেইন্টেড"),
    hp = by("Headphones");
  const slug = (x) => x.slug || x.id;
  const hrefFor = async (pg, q) => {
    await pg.goto(`${BASE}/products?q=${encodeURIComponent(q)}`, { waitUntil: "networkidle" });
    await pg.waitForTimeout(500);
    const hs = await pg.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
    return hs.find((x) => /^\/products\/[^/?]+$/.test(x || ""));
  };
  const teeHref = await hrefFor(p, "টি-শার্ট"),
    hpHref = await hrefFor(p, "headphones");
  fs.writeFileSync(path.join(OUT, "_hrefs.json"), JSON.stringify({ teeHref, hpHref }));
  if (teeHref) await shot(p, "m-product-tee", teeHref);
  if (hpHref) await shot(p, "m-product-headphones", hpHref);
  await shot(p, "m-stores", "/stores");
  await shot(p, "m-preowned", "/preowned");
  await shot(p, "m-blood", "/blood");
  await shot(p, "m-basha", "/basha");
  await shot(p, "m-sell", "/sell");
  await shot(p, "m-search", "/products?q=headphone");
  // detail pages from list links
  for (const [name, listUrl, re] of [
    ["m-preowned-detail", "/preowned", /^\/preowned\/(?!new$)[^/]+$/],
    ["m-basha-detail", "/basha", /^\/basha\/(?!new$)[^/]+$/],
    ["m-store", "/stores", /^\/stores\/[^/]+$/],
  ]) {
    if (only.length && !only.some((o) => name.startsWith(o))) continue;
    await p.goto(BASE + listUrl, { waitUntil: "networkidle" });
    const hrefs = await p.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
    const h = hrefs.find((x) => re.test(x || ""));
    if (h) await shot(p, name, h);
  }
  await ctx.close();

  // ---- phone, buyer
  ctx = await b.newContext(phone);
  await setup(ctx);
  await login(ctx, "nadia@demo.invalid");
  p = await ctx.newPage();
  if (!only.length || only.some((o) => "m-cart".startsWith(o) || o === "m-cart")) {
    const hr = JSON.parse(fs.readFileSync(path.join(OUT, "_hrefs.json"), "utf8"));
    for (const x of [hr.teeHref, hr.hpHref]) {
      if (!x) continue;
      await p.goto(`${BASE}${x}`, { waitUntil: "networkidle" });
      const btn = p.getByRole("button", { name: /add to cart/i }).first();
      if (await btn.count()) {
        await btn.click();
        await p.waitForTimeout(600);
      }
    }
    await shot(p, "m-cart", "/cart");
    await shot(p, "m-checkout", "/checkout");
  }
  await shot(p, "m-orders", "/orders");
  await ctx.close();

  // ---- phone, seller
  ctx = await b.newContext(phone);
  await setup(ctx);
  await login(ctx, "canvas@demo.invalid");
  p = await ctx.newPage();
  await shot(p, "m-dash", "/sell/dashboard", { wait: 2200 });
  await shot(p, "m-dash-products", "/sell/dashboard/products");
  await shot(p, "m-dash-orders", "/sell/dashboard/orders");
  await shot(p, "m-dash-analytics", "/sell/dashboard/analytics", { wait: 2500 });
  await shot(p, "m-dash-earnings", "/sell/dashboard/earnings", { wait: 1500 });
  await shot(p, "m-dash-new", "/sell/dashboard/products/new");
  await shot(p, "m-dash-store", "/sell/dashboard/store");
  await ctx.close();

  // ---- desktop
  const desk = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
  ctx = await b.newContext(desk);
  await setup(ctx);
  p = await ctx.newPage();
  await shot(p, "d-home", "/diu");
  await shot(p, "d-products", "/products");
  await shot(p, "d-preowned", "/preowned");
  await shot(p, "d-basha", "/basha");
  await shot(p, "d-blood", "/blood");
  await ctx.close();
  ctx = await b.newContext(desk);
  await setup(ctx);
  await login(ctx, "canvas@demo.invalid");
  p = await ctx.newPage();
  await shot(p, "d-dash", "/sell/dashboard", { wait: 2200 });
  await shot(p, "d-dash-analytics", "/sell/dashboard/analytics", { wait: 2500 });
  await shot(p, "d-dash-products", "/sell/dashboard/products");
  await shot(p, "d-dash-orders", "/sell/dashboard/orders");
  await ctx.close();
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
