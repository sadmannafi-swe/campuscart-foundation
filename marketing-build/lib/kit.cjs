// CampusCart social design kit: tokens, components and page wrapper (rendered by render.cjs).
const C = {
  navy: "#14213D",
  navy2: "#1F2D52",
  ink: "#0E1730",
  cream: "#F7F4EC",
  paper: "#FFFDF8",
  gold: "#F4B400",
  gold2: "#B7790A",
  goldSoft: "#FFF1C2",
  green: "#2E8B57",
  greenSoft: "#E3F3EA",
  red: "#C8302C",
  redSoft: "#FBE7E5",
  blue: "#2F5FA8",
  blueSoft: "#E4ECF8",
  muted: "#5B6478",
  line: "#E6E0D2",
};

const petal = "M0 -4 C 6 -9, 7 -17, 0 -22 C -7 -17, -6 -9, 0 -4 Z";
/** The CampusCart daffodil mark (same geometry as public/favicon.svg). */
const mark = (s = 48, { petals = C.gold, ring = C.gold2, eye = C.navy } = {}) =>
  `<svg viewBox="0 0 48 48" width="${s}" height="${s}" style="display:block;flex:none"><g transform="translate(24 24)">${[
    0, 60, 120, 180, 240, 300,
  ]
    .map((r) => `<path transform="rotate(${r})" d="${petal}" fill="${petals}"/>`)
    .join("")}<circle r="7.5" fill="${ring}"/><circle r="4" fill="${eye}"/></g></svg>`;

const logo = (s = 44, { dark = false, sub = false, onGold = false } = {}) => `
  <div style="display:flex;align-items:center;gap:${s * 0.28}px">
    ${mark(s * 1.15, onGold ? { petals: "#FFFFFF", ring: C.navy, eye: C.gold } : {})}
    <div style="display:flex;flex-direction:column;line-height:1">
      <span style="font:800 ${s * 0.82}px/1 'Bricolage Grotesque';letter-spacing:-0.02em;color:${dark ? "#fff" : C.navy}">CampusCart</span>
      ${sub ? `<span style="font:500 ${s * 0.3}px/1.3 Inter;color:${dark ? "rgba(255,255,255,.7)" : C.muted};margin-top:${s * 0.12}px">Your campus. Your marketplace.</span>` : ""}
    </div>
  </div>`;

/** Smartphone mockup. src = screenshot path relative to marketing-build. */
function phone(
  src,
  { w = 360, tilt = 0, shift = 0, shadow = true, frame = "#0f1220", z = 0 } = {},
) {
  const h = Math.round(w * 2.165);
  const r = w * 0.15;
  const b = Math.max(8, w * 0.032);
  return `<div style="width:${w}px;height:${h}px;flex:none;position:relative;transform:rotate(${tilt}deg);z-index:${z};
      border-radius:${r}px;background:${frame};padding:${b}px;box-sizing:border-box;
      ${shadow ? `box-shadow:0 ${w * 0.12}px ${w * 0.22}px -${w * 0.06}px rgba(14,23,48,.45),0 0 0 ${Math.max(1.5, w * 0.006)}px #3a3f52 inset` : ""}">
    <div style="width:100%;height:100%;border-radius:${r - b}px;overflow:hidden;position:relative;background:#fff">
      <img src="${src}" style="width:100%;display:block;position:absolute;left:0;top:${-shift}px">
      <div style="position:absolute;top:${w * 0.03}px;left:50%;transform:translateX(-50%);width:${w * 0.3}px;height:${w * 0.085}px;border-radius:99px;background:${frame}"></div>
    </div>
  </div>`;
}

/** Laptop mockup with a 16:10 screen. */
function laptop(src, { w = 900, shift = 0 } = {}) {
  const sw = w * 0.82,
    sh = sw * 0.625;
  return `<div style="width:${w}px;flex:none;position:relative">
    <div style="margin:0 auto;width:${sw + 28}px;height:${sh + 30}px;background:#1b1f2a;border-radius:22px 22px 6px 6px;padding:15px 14px;box-sizing:border-box;box-shadow:0 40px 80px -30px rgba(14,23,48,.5)">
      <div style="width:100%;height:100%;overflow:hidden;position:relative;border-radius:4px;background:#fff">
        <img src="${src}" style="width:100%;display:block;position:absolute;top:${-shift}px;left:0"></div></div>
    <div style="width:${w}px;height:${w * 0.03}px;background:linear-gradient(#e3e6ec,#b9bfcb);border-radius:0 0 ${w * 0.05}px ${w * 0.05}px;position:relative">
      <div style="position:absolute;left:50%;top:0;transform:translateX(-50%);width:${w * 0.14}px;height:${w * 0.011}px;background:#a9b0bd;border-radius:0 0 10px 10px"></div></div>
  </div>`;
}

const pill = (t, { bg = C.goldSoft, fg = C.navy, size = 22, bold = 700, border = "" } = {}) =>
  `<span style="display:inline-flex;align-items:center;gap:8px;background:${bg};color:${fg};border-radius:999px;padding:${size * 0.42}px ${size * 0.85}px;font:${bold} ${size}px/1 Inter, 'Hind Siliguri';white-space:nowrap;${border}">${t}</span>`;

/** Honesty label for any visual that shows fictional sample data. */
const demoTag = ({ dark = false, size = 17 } = {}) =>
  `<span style="display:inline-flex;align-items:center;gap:7px;border-radius:999px;padding:7px 14px;font:600 ${size}px/1 Inter;
    background:${dark ? "rgba(255,255,255,.12)" : "rgba(20,33,61,.07)"};color:${dark ? "rgba(255,255,255,.8)" : C.muted}">
    <span style="width:7px;height:7px;border-radius:9px;background:${C.gold}"></span>Illustrative demo · Sample stores</span>`;

const footer = ({ dark = false, url = true, pad = 64, onGold = false } = {}) => `
  <div style="position:absolute;left:${pad}px;right:${pad}px;bottom:${pad * 0.7}px;display:flex;align-items:center;justify-content:space-between">
    ${logo(30, { dark, onGold })}
    ${url ? `<span style="font:600 22px/1 Inter;color:${dark ? "rgba(255,255,255,.85)" : C.navy}">campuscart.com.bd</span>` : ""}
  </div>`;

/** Bengali headline + English line. */
const bn = (t, { size = 84, color = C.navy, w = 800, lh = 1.18, extra = "" } = {}) =>
  `<div style="font:${w} ${size}px/${lh} 'Anek Bangla';color:${color};letter-spacing:-0.005em;${extra}">${t}</div>`;
const bnb = (t, { size = 34, color = C.muted, w = 500, lh = 1.5, extra = "" } = {}) =>
  `<div style="font:${w} ${size}px/${lh} 'Hind Siliguri';color:${color};${extra}">${t}</div>`;
const en = (t, { size = 34, color = C.muted, w = 500, lh = 1.35, extra = "" } = {}) =>
  `<div style="font:${w} ${size}px/${lh} Inter;color:${color};${extra}">${t}</div>`;
const enh = (t, { size = 72, color = C.navy, w = 800, lh = 1.05, extra = "" } = {}) =>
  `<div style="font:${w} ${size}px/${lh} 'Bricolage Grotesque';color:${color};letter-spacing:-0.025em;${extra}">${t}</div>`;
const eyebrow = (t, { color = C.gold2, size = 22 } = {}) =>
  `<div style="font:700 ${size}px/1.2 Inter,'Hind Siliguri';letter-spacing:.14em;text-transform:uppercase;color:${color}">${t}</div>`;

/** Soft daffodil petals drifting in a corner, for texture. */
const bloom = ({ x = 0, y = 0, s = 400, o = 0.12, rot = 0, color = C.gold } = {}) =>
  `<div style="position:absolute;left:${x}px;top:${y}px;opacity:${o};transform:rotate(${rot}deg);pointer-events:none">${mark(s, { petals: color, ring: color, eye: color })}</div>`;

const dots = ({ x, y, w, h, color = "rgba(20,33,61,.09)", gap = 26 }) =>
  `<div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;background-image:radial-gradient(${color} 2.2px,transparent 2.4px);background-size:${gap}px ${gap}px"></div>`;

/** Slide counter for carousels. */
const counter = (i, n, { dark = false } = {}) =>
  `<div style="position:absolute;top:56px;right:64px;font:700 20px/1 Inter;color:${dark ? "rgba(255,255,255,.75)" : C.muted};letter-spacing:.08em">${String(i).padStart(2, "0")} / ${String(n).padStart(2, "0")}</div>`;
const swipe = ({ dark = false, text = "সোয়াইপ করুন" } = {}) =>
  `<div style="display:inline-flex;align-items:center;gap:12px;font:600 24px/1 'Hind Siliguri';color:${dark ? "#fff" : C.navy}">${text}
    <svg width="44" height="20" viewBox="0 0 44 20"><path d="M2 10 H40 M32 2 L41 10 L32 18" stroke="${dark ? "#fff" : C.navy}" stroke-width="3" fill="none" stroke-linecap="round"/></svg></div>`;

/** Product card with a studio render. */
const productCard = (art, name, price, { was = null, store = "", w = 300, tag = "" } = {}) => `
  <div style="width:${w}px;background:#fff;border-radius:${w * 0.09}px;overflow:hidden;box-shadow:0 18px 40px -22px rgba(14,23,48,.35);flex:none">
    <div style="position:relative"><img src="products/${art}.png" style="width:100%;display:block">
      ${tag ? `<span style="position:absolute;left:14px;top:14px">${pill(tag, { bg: C.gold, size: 16 })}</span>` : ""}</div>
    <div style="padding:${w * 0.06}px ${w * 0.07}px ${w * 0.07}px">
      <div style="font:600 ${w * 0.068}px/1.3 'Hind Siliguri',Inter;color:${C.navy};height:${w * 0.18}px;overflow:hidden">${name}</div>
      <div style="display:flex;align-items:baseline;gap:10px;margin-top:6px">
        <span style="font:800 ${w * 0.085}px/1 'Bricolage Grotesque';color:${C.navy}">৳${price.toLocaleString("en-IN")}</span>
        ${was ? `<span style="font:500 ${w * 0.055}px/1 Inter;color:#9aa1b0;text-decoration:line-through">৳${was.toLocaleString("en-IN")}</span>` : ""}
      </div>
      ${store ? `<div style="font:500 ${w * 0.048}px/1.2 Inter;color:${C.muted};margin-top:8px">${store}</div>` : ""}
    </div>
  </div>`;

const icon = {
  check: (c = C.green, s = 30) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none"><circle cx="12" cy="12" r="12" fill="${c}"/><path d="M7 12.5 L10.5 16 L17 8.5" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  cross: (c = C.red, s = 30) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none"><circle cx="12" cy="12" r="12" fill="${c}"/><path d="M8 8 L16 16 M16 8 L8 16" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  drop: (c = C.red, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none"><path d="M12 2 C 12 2, 4 11, 4 15.5 A 8 8 0 0 0 20 15.5 C 20 11, 12 2, 12 2 Z" fill="${c}"/></svg>`,
  home: (c = C.blue, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"><path d="M3 11 L12 3 L21 11 V21 H14 V15 H10 V21 H3 Z"/></svg>`,
  bag: (c = C.navy, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"><path d="M5 8 H19 L18 21 H6 Z"/><path d="M9 8 V6 A3 3 0 0 1 15 6 V8"/></svg>`,
  store: (c = C.navy, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"><path d="M4 9 L5 4 H19 L20 9 Z"/><path d="M5 9 V20 H19 V9"/><path d="M10 20 V14 H14 V20"/></svg>`,
  recycle: (c = C.green, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 19 H4 L7.5 13"/><path d="M12 4 L14 7.5 L10 7.5"/><path d="M20 15 L17 20 L15 17"/><path d="M9 6 L12 4 L15 9"/><path d="M19 13 L20 15 H14"/><path d="M7.5 13 L5 9 L9 6"/></svg>`,
  shield: (c = C.green, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"><path d="M12 3 L20 6 V12 C20 17 16 20 12 21 C8 20 4 17 4 12 V6 Z"/><path d="M8.5 12 L11 14.5 L15.5 9.5" stroke-linecap="round"/></svg>`,
  chat: (c = C.navy, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"><path d="M4 5 H20 V16 H10 L6 20 V16 H4 Z"/></svg>`,
  cash: (c = C.navy, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2"><rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="3"/></svg>`,
  flag: (c = C.navy, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round"><path d="M5 21 V4 H17 L15 8 L17 12 H5"/></svg>`,
  pin: (c = C.navy, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2"><path d="M12 21 C 12 21, 5 14, 5 9.5 A7 7 0 0 1 19 9.5 C 19 14, 12 21, 12 21 Z"/><circle cx="12" cy="9.5" r="2.5"/></svg>`,
  chart: (c = C.navy, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"><path d="M4 20 V4"/><path d="M4 20 H20"/><path d="M7 15 L11 11 L14 13 L19 7"/></svg>`,
  star: (c = C.gold, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none"><path d="M12 3 L14.6 9 L21 9.5 L16 13.6 L17.6 20 L12 16.6 L6.4 20 L8 13.6 L3 9.5 L9.4 9 Z" fill="${c}"/></svg>`,
  phone: (c = C.navy, s = 40) =>
    `<svg width="${s}" height="${s}" viewBox="0 0 24 24" style="flex:none" fill="none" stroke="${c}" stroke-width="2"><rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5 H13" stroke-linecap="round"/></svg>`,
};

/** Rounded icon tile. */
const tile = (svg, bg = C.goldSoft, s = 76) =>
  `<div style="width:${s}px;height:${s}px;border-radius:${s * 0.3}px;background:${bg};display:flex;align-items:center;justify-content:center;flex:none">${svg}</div>`;

function page(w, h, body, { bg = C.cream } = {}) {
  return `<!doctype html><html><head><meta charset="utf-8"><link rel="stylesheet" href="fonts.css">
  <style>*{box-sizing:border-box}html,body{margin:0}body{width:${w}px;height:${h}px;overflow:hidden;-webkit-font-smoothing:antialiased}
  .pg{position:relative;width:${w}px;height:${h}px;overflow:hidden;background:${bg}}
  .row{display:flex}.col{display:flex;flex-direction:column}</style></head>
  <body><div class="pg">${body}</div></body></html>`;
}

module.exports = {
  C,
  mark,
  logo,
  phone,
  laptop,
  pill,
  demoTag,
  footer,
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
  page,
};
