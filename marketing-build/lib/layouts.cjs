// Reusable post layouts. Every function returns body HTML for kit.page(w, h, body, {bg}).
const K = require("./kit.cjs");
const {
  C,
  mark,
  logo,
  phone,
  laptop,
  pill,
  demoTag,
  bn,
  bnb,
  en,
  enh,
  eyebrow,
  bloom,
  dots,
  counter,
  swipe,
  productCard,
  icon,
  tile,
} = K;

const THEMES = {
  cream: { bg: C.cream, fg: C.navy, sub: C.muted, dark: false, accent: C.gold2 },
  paper: { bg: "#FFFFFF", fg: C.navy, sub: C.muted, dark: false, accent: C.gold2 },
  navy: { bg: C.navy, fg: "#FFFFFF", sub: "rgba(255,255,255,.75)", dark: true, accent: C.gold },
  gold: { bg: C.gold, fg: C.navy, sub: "rgba(20,33,61,.78)", dark: false, accent: C.navy },
  green: {
    bg: "#1F6B45",
    fg: "#FFFFFF",
    sub: "rgba(255,255,255,.8)",
    dark: true,
    accent: "#BFE8CF",
  },
  red: {
    bg: "#B5281F",
    fg: "#FFFFFF",
    sub: "rgba(255,255,255,.82)",
    dark: true,
    accent: "#FFD0CA",
  },
  blue: {
    bg: "#24497F",
    fg: "#FFFFFF",
    sub: "rgba(255,255,255,.8)",
    dark: true,
    accent: "#BFD5F5",
  },
  softgreen: { bg: C.greenSoft, fg: C.navy, sub: C.muted, dark: false, accent: C.green },
  softred: { bg: C.redSoft, fg: C.navy, sub: C.muted, dark: false, accent: C.red },
  softblue: { bg: C.blueSoft, fg: C.navy, sub: C.muted, dark: false, accent: C.blue },
  softgold: { bg: C.goldSoft, fg: C.navy, sub: C.muted, dark: false, accent: C.gold2 },
};
const T = (name) => THEMES[name] || THEMES.cream;

/** Shared background + decorations + footer + optional slide counter and demo tag. */
function frame(w, h, theme, inner, o = {}) {
  const t = T(theme);
  const pad = o.pad ?? Math.round(w * 0.06);
  return {
    bg: t.bg,
    body: `
    ${o.noDots ? "" : dots({ x: w - 300, y: 0, w: 300, h: 260, color: t.dark ? "rgba(255,255,255,.08)" : "rgba(20,33,61,.07)" })}
    ${o.bloom === false ? "" : bloom({ x: o.bloomX ?? -w * 0.18, y: o.bloomY ?? h * 0.62, s: w * 0.55, o: t.dark ? 0.08 : 0.1, rot: 14, color: t.dark ? C.gold : C.gold })}
    ${inner}
    ${o.counter ? counter(o.counter[0], o.counter[1], { dark: t.dark }) : ""}
    ${o.footer === false ? "" : K.footer({ dark: t.dark, pad, url: o.url !== false, onGold: theme === "gold" })}
    ${o.demo ? `<div style="position:absolute;${o.demoPos && (!/bottom/.test(o.demoPos) || o.demoKeep || w > h) ? o.demoPos : `top:${pad * 0.75}px;left:${pad}px`}">${demoTag({ dark: t.dark })}</div>` : ""}`,
  };
}

/** Text block (eyebrow, Bengali headline, English headline, body). */
function textBlock(t, o, scale = 1) {
  return `
    ${o.eyebrow ? `<div style="margin-bottom:${22 * scale}px">${eyebrow(o.eyebrow, { color: t.accent, size: 22 * scale })}</div>` : ""}
    ${o.bn ? bn(o.bn, { size: (o.bnSize || 76) * scale, color: t.fg, lh: 1.16 }) : ""}
    ${o.en ? enh(o.en, { size: (o.enSize || 40) * scale, color: o.bn ? t.sub : t.fg, w: o.bn ? 600 : 800, lh: 1.15, extra: `margin-top:${(o.bn ? 18 : 0) * scale}px${o.bn ? ";letter-spacing:-0.01em" : ""}` }) : ""}
    ${o.body ? bnb(o.body, { size: (o.bodySize || 30) * scale, color: t.sub, extra: `margin-top:${22 * scale}px` }) : ""}
    ${o.bodyEn ? en(o.bodyEn, { size: (o.bodyEnSize || 26) * scale, color: t.sub, extra: `margin-top:${12 * scale}px` }) : ""}
    ${o.pills ? `<div style="display:flex;flex-wrap:wrap;gap:${10 * scale}px;margin-top:${28 * scale}px">${o.pills.map((p) => pill(p, { bg: t.dark ? "rgba(255,255,255,.12)" : "#fff", fg: t.fg, size: 22 * scale, bold: 600, border: t.dark ? "" : `box-shadow:0 0 0 1.5px ${C.line} inset` })).join("")}</div>` : ""}
    ${o.cta ? `<div style="margin-top:${32 * scale}px">${pill(o.cta, { bg: t.dark ? C.gold : C.navy, fg: t.dark ? C.navy : "#fff", size: 26 * scale, bold: 700 })}</div>` : ""}
    ${o.swipe ? `<div style="margin-top:${36 * scale}px">${swipe({ dark: t.dark })}</div>` : ""}`;
}

/** Portrait: text on top, one to three phones rising from the bottom edge. */
function textPhones(w, h, o) {
  const t = T(o.theme);
  const pad = Math.round(w * 0.075);
  const phones = o.phones || [];
  const pw = o.phoneW
    ? Math.max(o.phoneW, phones.length === 1 ? 520 : 420)
    : phones.length === 1
      ? 520
      : phones.length === 2
        ? 420
        : 340;
  const top = Math.min(o.phoneTop ?? 1e9, Math.round(h * 0.43));
  const gap = o.gap ?? 34;
  const layout = phones
    .map((p, i) => {
      const n = phones.length;
      const offset = n === 1 ? 0 : (i - (n - 1) / 2) * (pw * 0.72 + gap);
      const lift = n === 3 && i === 1 ? -60 : 0;
      const tilt = p.tilt ?? (n === 1 ? 0 : (i - (n - 1) / 2) * 6);
      return `<div style="position:absolute;left:${w / 2 + offset - pw / 2}px;top:${top + lift + (p.dy || 0)}px;z-index:${n === 3 && i === 1 ? 2 : 1}">${phone(p.src, { w: pw, tilt, shift: p.shift || 0 })}</div>`;
    })
    .join("");
  const inner = `
    <div style="position:absolute;left:${pad}px;right:${pad}px;top:${o.textTop ?? pad * 1.55}px;text-align:${o.align || "left"}">${textBlock(t, o)}</div>
    ${layout}`;
  return frame(w, h, o.theme, inner, { ...o, footer: o.footer ?? false });
}

/** Text left, phone(s) right — for squares and landscapes. */
function sideBySide(w, h, o) {
  const t = T(o.theme);
  const pad = Math.round(w * 0.065);
  const pw = o.phoneW || Math.round(h * 0.38);
  const textW = o.textW || Math.round(w * 0.52);
  const phones = (o.phones || [])
    .map(
      (p, i) =>
        `<div style="position:absolute;left:${(o.phoneX ?? w * 0.6) + i * pw * 0.72}px;top:${(o.phoneY ?? h * 0.12) + (i % 2) * pw * 0.32 + (p.dy || 0)}px;z-index:${10 - i}">${phone(p.src, { w: pw, tilt: p.tilt ?? (i ? 5 : -4), shift: p.shift || 0 })}</div>`,
    )
    .join("");
  const inner = `
    <div style="position:absolute;left:${pad}px;top:0;bottom:${o.bottomPad ?? 90}px;width:${textW}px;display:flex;flex-direction:column;justify-content:center">${textBlock(t, o, o.scale || 1)}</div>
    ${o.laptop ? `<div style="position:absolute;left:${o.laptopX ?? w * 0.5}px;top:${o.laptopY ?? h * 0.18}px">${laptop(o.laptop, { w: o.laptopW || w * 0.6 })}</div>` : ""}
    ${phones}`;
  return frame(w, h, o.theme, inner, o);
}

/** Big statement / question card. */
function statement(w, h, o) {
  const t = T(o.theme);
  const pad = Math.round(w * 0.085);
  const inner = `
    <div style="position:absolute;left:${pad}px;right:${pad}px;top:0;bottom:${o.bottomPad ?? 120}px;display:flex;flex-direction:column;justify-content:center;text-align:${o.align || "left"};align-items:${o.align === "center" ? "center" : "flex-start"}">
      ${o.top || ""}
      ${textBlock(t, o)}
      ${o.extra || ""}
    </div>`;
  return frame(w, h, o.theme, inner, o);
}

/** Checklist card: title + rows of [iconSvg, bengali, english]. */
function checklist(w, h, o) {
  const t = T(o.theme);
  const pad = Math.round(w * 0.075);
  const rows = o.items
    .map(
      ([ic, b, e]) => `
      <div style="display:flex;gap:28px;align-items:center;background:${t.dark ? "rgba(255,255,255,.08)" : "#fff"};border-radius:30px;padding:${o.rowPad ?? 30}px 32px;${t.dark ? "" : `box-shadow:0 10px 30px -20px rgba(14,23,48,.35)`}">
        ${tile(ic, t.dark ? "rgba(255,255,255,.1)" : C.cream, o.tile || 92)}
        <div>${bnb(b, { size: (o.rowSize || 31) * 1.12, color: t.fg, w: 600, lh: 1.3 })}${e ? en(e, { size: (o.rowSize || 31) * 0.8, color: t.sub, extra: "margin-top:4px" }) : ""}</div>
      </div>`,
    )
    .join("");
  const inner = `
    <div style="position:absolute;left:${pad}px;right:${pad}px;top:${pad * 0.9}px;bottom:${pad * 1.6}px;display:flex;flex-direction:column;justify-content:center">
      ${textBlock(t, o)}
      <div style="display:flex;flex-direction:column;gap:${(o.rowGap ?? 18) + 4}px;margin-top:${o.listTop ?? 44}px">${rows}</div>
    </div>`;
  return frame(w, h, o.theme, inner, { ...o, bloom: o.bloom ?? false });
}

/** Numbered step with a phone. */
function step(w, h, o) {
  const t = T(o.theme);
  const pad = Math.round(w * 0.075);
  const square = h <= w * 1.05;
  const pw = o.phoneW || (square ? 370 : 560);
  const inner = square
    ? `<div style="position:absolute;left:${pad}px;top:${pad * 1.4}px;width:${w * 0.5}px">
         <div style="font:800 150px/1 'Bricolage Grotesque';color:${t.accent};opacity:.9">${o.n}</div>
         ${textBlock(t, { ...o, bnSize: o.bnSize || 58, enSize: o.enSize || 30 })}
       </div>
       <div style="position:absolute;right:${pad * 0.8}px;top:${h * 0.12}px">${phone(o.src, { w: pw, tilt: o.tilt ?? 4, shift: o.shift || 0 })}</div>`
    : `<div style="position:absolute;left:${pad}px;right:${pad}px;top:${pad * 1.45}px;display:flex;gap:28px;align-items:flex-start">
         <div style="font:800 130px/0.85 'Bricolage Grotesque';color:${t.accent}">${o.n}</div>
         <div style="flex:1">${textBlock(t, { ...o, bnSize: o.bnSize || 60, enSize: o.enSize || 32 })}</div>
       </div>
       <div style="position:absolute;left:${w / 2 - pw / 2}px;top:${o.phoneTop ?? h * 0.34}px">${phone(o.src, { w: pw, tilt: o.tilt ?? 0, shift: o.shift || 0 })}</div>`;
  return frame(w, h, o.theme, inner, { ...o, footer: o.footer ?? square });
}

/** Product grid using studio renders. items: [art, name, price, was, store, tag] */
function productGrid(w, h, o) {
  const t = T(o.theme);
  const pad = Math.round(w * 0.07);
  const cols = o.cols || 2;
  const cw = o.cardW || Math.floor((w - pad * 2 - (cols - 1) * 26) / cols);
  const cards = o.items
    .map(([a, n, p, was, store, tag]) => productCard(a, n, p, { was, store, w: cw, tag }))
    .join("");
  const inner = `
    <div style="position:absolute;left:${pad}px;right:${pad}px;top:${pad * 1.2}px;bottom:${pad * 1.5}px;display:flex;flex-direction:column;justify-content:center">
      ${textBlock(t, o)}
      <div style="display:flex;flex-wrap:wrap;gap:26px;margin-top:${o.gridTop ?? 40}px">${cards}</div>
    </div>`;
  return frame(w, h, o.theme, inner, { ...o, demo: o.demo ?? true, bloom: false });
}

/** One product as a hero shot. */
function productHero(w, h, o) {
  const t = T(o.theme);
  const pad = Math.round(w * 0.07);
  const size = o.imgSize || Math.round(w * 0.74);
  const inner = `
    <div style="position:absolute;left:${(w - size) / 2}px;top:${o.imgTop ?? h * 0.11}px;width:${size}px;height:${size}px;border-radius:44px;overflow:hidden;box-shadow:0 40px 70px -40px rgba(14,23,48,.5)"><img src="products/${o.art}.png" style="width:100%;height:100%;display:block"></div>
    <div style="position:absolute;left:${pad}px;right:${pad}px;top:${(o.imgTop ?? h * 0.11) + size + 36}px;display:flex;justify-content:space-between;align-items:flex-end;gap:24px">
      <div style="flex:1">
        ${o.store ? en(o.store, { size: 24, color: t.sub, w: 600, extra: "margin-bottom:8px" }) : ""}
        <div style="font:700 ${o.nameSize || 44}px/1.2 'Hind Siliguri',Inter;color:${t.fg}">${o.name}</div>
      </div>
      <div style="text-align:right;flex:none">
        ${o.was ? `<div style="font:500 26px/1 Inter;color:${t.sub};text-decoration:line-through;margin-bottom:6px">৳${o.was.toLocaleString("en-IN")}</div>` : ""}
        <div style="font:800 64px/1 'Bricolage Grotesque';color:${t.fg}">৳${o.price.toLocaleString("en-IN")}</div>
      </div>
    </div>
    ${o.badge ? `<div style="position:absolute;right:${(w - size) / 2 + 26}px;top:${(o.imgTop ?? h * 0.11) + 26}px">${pill(o.badge, { bg: C.navy, fg: "#fff", size: 22 })}</div>` : ""}`;
  return frame(w, h, o.theme, inner, { ...o, demo: true, bloom: false });
}

/** Poll / question with lettered options. */
function poll(w, h, o) {
  const t = T(o.theme);
  const pad = Math.round(w * 0.08);
  const opts = o.options
    .map(
      ([emo, b, e], i) => `
      <div style="display:flex;align-items:center;gap:26px;background:${t.dark ? "rgba(255,255,255,.1)" : "#fff"};border-radius:30px;padding:30px 30px;${t.dark ? "" : "box-shadow:0 10px 28px -20px rgba(14,23,48,.35)"}">
        <div style="width:76px;height:76px;border-radius:22px;background:${C.gold};display:flex;align-items:center;justify-content:center;font:800 36px/1 'Bricolage Grotesque';color:${C.navy};flex:none">${"ABCD"[i]}</div>
        <div style="font-size:54px;flex:none">${emo}</div>
        <div>${bnb(b, { size: 38, color: t.fg, w: 600, lh: 1.25 })}${e ? en(e, { size: 26, color: t.sub }) : ""}</div>
      </div>`,
    )
    .join("");
  const inner = `
    <div style="position:absolute;left:${pad}px;right:${pad}px;top:${pad}px;bottom:${pad * 1.5}px;display:flex;flex-direction:column;justify-content:center">
      ${textBlock(t, o)}
      <div style="display:flex;flex-direction:column;gap:20px;margin-top:44px">${opts}</div>
      ${o.note ? bnb(o.note, { size: 27, color: t.sub, extra: "margin-top:28px", w: 600 }) : ""}
    </div>`;
  return frame(w, h, o.theme, inner, { ...o, bloom: false });
}

/** Two-column before/after comparison. */
function compare(w, h, o) {
  const z = o.z || 1;
  const pad = Math.round(w * 0.07);
  const t = T(o.theme);
  const colW = (w - pad * 2 - 24) / 2;
  const col = (title, items, good) => `
    <div style="width:${colW}px;background:${good ? C.navy : "#fff"};border-radius:32px;padding:34px 30px;${good ? "" : "box-shadow:0 12px 30px -22px rgba(14,23,48,.4)"}">
      ${bnb(title, { size: 32 * z, color: good ? C.gold : C.red, w: 700 })}
      <div style="display:flex;flex-direction:column;gap:${26 * z}px;margin-top:${26 * z}px">
        ${items.map(([b, e]) => `<div style="display:flex;gap:14px;align-items:flex-start">${good ? icon.check(C.gold, 30 * z) : icon.cross(C.red, 30 * z)}<div>${bnb(b, { size: 27 * z, color: good ? "#fff" : C.navy, w: 600, lh: 1.3 })}${en(e, { size: 19 * z, color: good ? "rgba(255,255,255,.7)" : C.muted, extra: "margin-top:3px" })}</div></div>`).join("")}
      </div>
    </div>`;
  const inner = `
    <div style="position:absolute;left:${pad}px;right:${pad}px;top:${pad}px;bottom:${pad * 1.6}px;display:flex;flex-direction:column;justify-content:center">
      ${textBlock(t, o)}
      <div style="display:flex;gap:24px;margin-top:40px">${col(o.leftTitle, o.left, false)}${col(o.rightTitle, o.right, true)}</div>
    </div>`;
  return frame(w, h, o.theme, inner, { ...o, bloom: false });
}

/** Full-bleed photo with gradient and text. */
function photoHero(w, h, o) {
  const pad = Math.round(w * 0.075);
  const inner = `
    <img src="${o.img}" style="position:absolute;inset:0;width:100%;height:${o.imgH || h * 0.62}px;object-fit:cover;object-position:${o.pos || "center"}">
    <div style="position:absolute;left:0;right:0;top:${(o.imgH || h * 0.62) - 260}px;height:262px;background:linear-gradient(rgba(20,33,61,0),${C.navy})"></div>
    <div style="position:absolute;left:0;right:0;top:${o.imgH || h * 0.62}px;bottom:0;background:${C.navy}"></div>
    <div style="position:absolute;left:${pad}px;right:${o.phone ? w * 0.42 : pad}px;top:${(o.imgH || h * 0.62) - 60}px">${textBlock(T("navy"), o)}</div>
    ${o.phone ? `<div style="position:absolute;right:${pad * 0.7}px;top:${o.phoneTop ?? h * 0.4}px">${phone(o.phone, { w: o.phoneW || 330, tilt: 4 })}</div>` : ""}`;
  return frame(w, h, "navy", inner, { ...o, bloom: false, noDots: true });
}

module.exports = {
  THEMES,
  T,
  frame,
  textBlock,
  textPhones,
  sideBySide,
  statement,
  checklist,
  step,
  productGrid,
  productHero,
  poll,
  compare,
  photoHero,
};
