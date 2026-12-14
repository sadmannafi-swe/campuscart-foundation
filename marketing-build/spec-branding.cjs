const K = require("./lib/kit.cjs");
const { C, mark, logo, phone, pill, bn, en, enh, bloom, dots, icon, tile, page } = K;
const B = "Branding/";
const out = [];
const add = (file, w, h, body, o = {}) =>
  out.push({ file: B + file, w, h, html: page(w, h, body, o), ...o });

// ---------- Logo ----------
const wordmark = (s, color) =>
  `<div style="display:flex;align-items:center;gap:${s * 0.3}px">${mark(s * 1.2)}<span style="font:800 ${s}px/1 'Bricolage Grotesque';letter-spacing:-0.025em;color:${color}">CampusCart</span></div>`;
const center = (inner) =>
  `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">${inner}</div>`;

add("Logo/CampusCart-Logo-Horizontal-Transparent.png", 2400, 640, center(wordmark(300, C.navy)), {
  bg: "transparent",
  transparent: true,
});
add(
  "Logo/CampusCart-Logo-Horizontal-White-Transparent.png",
  2400,
  640,
  center(wordmark(300, "#fff")),
  { bg: "transparent", transparent: true },
);
add("Logo/CampusCart-Logo-Horizontal-OnCream.png", 2400, 800, center(wordmark(300, C.navy)), {
  bg: C.cream,
});
add("Logo/CampusCart-Logo-Horizontal-OnNavy.png", 2400, 800, center(wordmark(300, "#fff")), {
  bg: C.navy,
});
add(
  "Logo/CampusCart-Logo-Main-Stacked.png",
  2000,
  2000,
  center(`<div class="col" style="align-items:center">${mark(760)}
    <div style="font:800 270px/1 'Bricolage Grotesque';letter-spacing:-0.03em;color:${C.navy};margin-top:70px">CampusCart</div>
    <div style="font:500 92px/1 Inter;color:${C.muted};margin-top:60px">Your campus. Your marketplace.</div></div>`),
  { bg: "#ffffff" },
);
add(
  "Logo/CampusCart-Logo-Main-Stacked-Transparent.png",
  2000,
  2000,
  center(`<div class="col" style="align-items:center">${mark(760)}
    <div style="font:800 270px/1 'Bricolage Grotesque';letter-spacing:-0.03em;color:${C.navy};margin-top:70px">CampusCart</div>
    <div style="font:500 92px/1 Inter;color:${C.muted};margin-top:60px">Your campus. Your marketplace.</div></div>`),
  { bg: "transparent", transparent: true },
);
add("Logo/CampusCart-Icon-Transparent-1024.png", 1024, 1024, center(mark(940)), {
  bg: "transparent",
  transparent: true,
});
add("Logo/CampusCart-Icon-OnNavy-1024.png", 1024, 1024, center(mark(780, { eye: C.navy })), {
  bg: C.navy,
});

// ---------- Profile pictures (shown as a circle: keep the mark inside the central 70%) ----------
const profile = (size, bg, ring) =>
  center(
    `<div style="width:${size * 0.86}px;height:${size * 0.86}px;border-radius:50%;background:${bg};display:flex;align-items:center;justify-content:center;${ring ? `box-shadow:0 0 0 ${size * 0.012}px ${ring} inset` : ""}">${mark(size * 0.6)}</div>`,
  );
add(
  "Profile-Assets/Profile-Picture-Facebook-Instagram-1080.png",
  1080,
  1080,
  profile(1080, "#fff"),
  { bg: C.cream },
);
add("Profile-Assets/Profile-Picture-Navy-Alternative-1080.png", 1080, 1080, profile(1080, C.navy), {
  bg: C.navy,
});
add("Profile-Assets/LinkedIn-Company-Logo-400.png", 400, 400, center(mark(300)), { bg: "#ffffff" });
add("Profile-Assets/LinkedIn-Company-Logo-1080.png", 1080, 1080, center(mark(800)), {
  bg: "#ffffff",
});

// Instagram story-highlight covers (1080x1920; Instagram shows the centre as a circle)
const hl = [
  ["Highlight-01-Shop", icon.bag("#fff", 300), C.navy, "Shop"],
  ["Highlight-02-Sell", icon.store(C.navy, 300), C.gold, "Sell"],
  ["Highlight-03-PreOwned", icon.recycle("#fff", 300), C.green, "Pre-Owned"],
  ["Highlight-04-Blood", icon.drop("#fff", 300), C.red, "Blood"],
  ["Highlight-05-BashaLagbe", icon.home("#fff", 300), C.blue, "BashaLagbe"],
  ["Highlight-06-Help", icon.chat("#fff", 300), C.navy2, "Help"],
];
for (const [f, svg, bg] of hl)
  add(`Profile-Assets/Instagram-Highlights/${f}.png`, 1080, 1920, center(svg), { bg });

// ---------- Facebook Page cover: 1640x624 (2x of 820x312). Mobile crops the sides. ----------
add(
  "Facebook-Cover/Facebook-Page-Cover-1640x624.png",
  1640,
  624,
  `${dots({ x: 0, y: 0, w: 1640, h: 624, color: "rgba(20,33,61,.06)", gap: 30 })}
   ${bloom({ x: -120, y: 300, s: 520, o: 0.13, rot: 12 })}
   <div style="position:absolute;left:250px;top:92px;width:760px">
     <div style="display:flex;gap:10px;margin-bottom:26px">${pill("এখন DIU শিক্ষার্থীদের জন্য লাইভ", { bg: C.navy, fg: "#fff", size: 22, bold: 600 })}</div>
     ${bn("তোমার ক্যাম্পাস,<br>তোমার মার্কেটপ্লেস", { size: 82, lh: 1.12 })}
     ${en("Your campus. Your marketplace.", { size: 32, color: C.muted, extra: "margin-top:16px" })}
     <div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:30px;width:760px">
       ${["Marketplace", "Student Stores", "Pre-Owned", "Blood Donation", "BashaLagbe"].map((t) => pill(t, { bg: "#fff", size: 19, bold: 600, border: `box-shadow:0 0 0 1.5px ${C.line} inset` })).join("")}
     </div>
   </div>
   <div style="position:absolute;left:1040px;top:70px;display:flex;gap:26px;align-items:flex-start">
     ${phone("ui/m-home.png", { w: 236, tilt: -5 })}
     <div style="margin-top:70px">${phone("ui/m-product-headphones.png", { w: 236, tilt: 5 })}</div>
   </div>`,
  { bg: C.cream },
);

// ---------- LinkedIn Company Page banner: 1512x256 (LinkedIn's recommended size) and a 2x master ----------
const liBanner = (s) => `
  <div style="position:absolute;inset:0;background:linear-gradient(100deg,${C.navy} 0%,${C.navy2} 70%,#26365f 100%)"></div>
  ${dots({ x: 0, y: 0, w: 1512 * s, h: 256 * s, color: "rgba(255,255,255,.07)", gap: 22 * s })}
  <div style="position:absolute;left:470px;top:0;bottom:0;width:${760 * s}px;display:flex;flex-direction:column;justify-content:center;transform-origin:left;left:${470 * s}px">
    <div style="font:700 ${14 * s}px/1 Inter;letter-spacing:.16em;color:${C.gold};text-transform:uppercase">Student commerce · Bangladesh</div>
    <div style="font:800 ${40 * s}px/1.08 'Bricolage Grotesque';color:#fff;letter-spacing:-0.02em;margin-top:${12 * s}px">The marketplace built for<br>university students.</div>
    <div style="font:500 ${16 * s}px/1.3 Inter;color:rgba(255,255,255,.75);margin-top:${12 * s}px">Marketplace · Student stores · Pre-Owned · Blood Donation · BashaLagbe — live at DIU</div>
  </div>
  <div style="position:absolute;left:${1240 * s}px;top:${34 * s}px;display:flex;gap:${14 * s}px">
    ${phone("ui/m-home.png", { w: 104 * s, tilt: -6, shadow: true })}
    <div style="margin-top:${30 * s}px">${phone("ui/m-dash.png", { w: 104 * s, tilt: 6 })}</div>
  </div>`;
add("LinkedIn-Banner/LinkedIn-Company-Banner-1512x256.png", 1512, 256, liBanner(1), { bg: C.navy });
add("LinkedIn-Banner/LinkedIn-Company-Banner-3024x512-HiRes.jpg", 3024, 512, liBanner(2), {
  bg: C.navy,
});

module.exports = out;
