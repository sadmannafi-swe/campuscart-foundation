const K = require("./lib/kit.cjs");
const L = require("./lib/layouts.cjs");
const { C, phone, laptop, pill, bn, bnb, en, enh, icon, tile, mark, logo, productCard, demoTag } =
  K;

const out = [];
const PF = { FB: "Facebook", IG: "Instagram", LI: "LinkedIn" };
/** Adds one image: day, platform, order, slug, size, layout result {bg, body}. */
function add(day, plat, i, slug, w, h, r) {
  const d = String(day).padStart(2, "0");
  out.push({
    file: `20-Day-Campaign/Day-${d}/${PF[plat]}/D${d}-${plat}-${i}-${slug}.png`,
    w,
    h,
    html: K.page(w, h, r.body, { bg: r.bg }),
  });
}
const P = [1080, 1350],
  S = [1080, 1080],
  LW = [1200, 627],
  LQ = [1200, 1200],
  LP = [1200, 1500];

// ============ DAY 1 — Brand introduction ============
add(
  1,
  "FB",
  1,
  "hello-campuscart",
  ...P,
  L.photoHero(...P, {
    img: "../public/brand/diu-campus-banner.jpg",
    imgH: 700,
    pos: "60% 40%",
    eyebrow: "এখন DIU-তে লাইভ",
    bn: "ক্যাম্পাসের কেনাবেচা,<br>এখন এক জায়গায়",
    bnSize: 66,
    en: "Hello, DIU. CampusCart is live.",
    enSize: 34,
    phone: "ui/m-home.png",
    phoneTop: 520,
    phoneW: 330,
    body: "শপিং · স্টুডেন্ট স্টোর · Pre-Owned · Blood · BashaLagbe",
    bodySize: 26,
  }),
);

add(
  1,
  "IG",
  1,
  "cover",
  ...P,
  L.statement(...P, {
    theme: "navy",
    eyebrow: "নতুন · New",
    bn: "তোমার ক্যাম্পাস,<br>তোমার মার্কেটপ্লেস।",
    bnSize: 92,
    en: "Your campus. Your marketplace.",
    enSize: 40,
    swipe: true,
    counter: [1, 3],
    top: `<div style="margin-bottom:60px">${mark(150)}</div>`,
  }),
);
add(
  1,
  "IG",
  2,
  "what-is-it",
  ...P,
  L.textPhones(...P, {
    theme: "cream",
    counter: [2, 3],
    eyebrow: "CampusCart কী?",
    bn: "DIU শিক্ষার্থীদের জন্য<br>একটা অনলাইন মার্কেটপ্লেস",
    bnSize: 60,
    en: "Shop from student-run stores, right on your phone.",
    enSize: 30,
    phones: [{ src: "ui/m-products.png" }, { src: "ui/m-product-tee.png" }],
    phoneTop: 560,
    demo: true,
    demoPos: "bottom:40px;left:50%;transform:translateX(-50%)",
  }),
);
add(
  1,
  "IG",
  3,
  "five-services",
  ...P,
  L.checklist(...P, {
    theme: "paper",
    counter: [3, 3],
    eyebrow: "এক অ্যাপে পাঁচ সার্ভিস",
    bn: "যা যা পাবে",
    bnSize: 70,
    en: "Five things, one place",
    enSize: 32,
    items: [
      [icon.bag(C.navy, 40), "মার্কেটপ্লেস", "Shop from campus stores"],
      [icon.store(C.gold2, 40), "নিজের স্টোর খোলো", "Sell as a verified student"],
      [icon.recycle(C.green, 40), "Pre-Owned", "Buy & sell used items"],
      [icon.drop(C.red, 40), "Blood Donation", "Find donors & requests"],
      [icon.home(C.blue, 40), "BashaLagbe", "Rooms, seats & roommates"],
    ],
    rowSize: 34,
    listTop: 36,
    rowGap: 12,
  }),
);
add(
  1,
  "LI",
  1,
  "launch-announcement",
  ...LW,
  L.sideBySide(...LW, {
    theme: "navy",
    eyebrow: "Now live · DIU",
    en: "CampusCart is live for Daffodil International University students.",
    enSize: 34,
    bodyEn:
      "A student marketplace with campus stores, Pre-Owned, blood donation and housing listings.",
    bodyEnSize: 21,
    textW: 470,
    laptop: "ui/d-home.png",
    laptopX: 560,
    laptopY: 80,
    laptopW: 590,
    bottomPad: 80,
    pad: 60,
  }),
);

// ============ DAY 2 — The problem ============
add(
  2,
  "FB",
  1,
  "the-problem",
  ...S,
  L.statement(...S, {
    theme: "softred",
    eyebrow: "চেনা গল্প?",
    bn: "“Price?”<br>“Inbox please.”<br>…তারপর আর রিপ্লাই নেই।",
    bnSize: 70,
    body: "গ্রুপে পোস্ট হারিয়ে যায়, দাম জানা যায় না, আর কে আসল সেলার বোঝা মুশকিল।",
    bodySize: 30,
  }),
);
add(
  2,
  "FB",
  2,
  "the-fix",
  ...S,
  L.sideBySide(...S, {
    theme: "navy",
    eyebrow: "এবার সহজ",
    bn: "দাম, ছবি, স্টোর —<br>সব এক পেজে",
    bnSize: 58,
    en: "Clear prices. Real stores. Chat in-app.",
    enSize: 28,
    textW: 520,
    phones: [{ src: "ui/m-product-headphones.png", tilt: 4 }],
    phoneW: 380,
    phoneX: 620,
    phoneY: 130,
    demo: true,
    demoPos: "bottom:110px;left:64px",
  }),
);
add(
  2,
  "IG",
  1,
  "cover",
  ...P,
  L.statement(...P, {
    theme: "gold",
    eyebrow: "ক্যাম্পাসে কেনাবেচা",
    bn: "কেন এত<br>ঝামেলা?",
    bnSize: 130,
    en: "Why is buying on campus so hard?",
    enSize: 40,
    swipe: true,
    counter: [1, 4],
  }),
);
add(
  2,
  "IG",
  2,
  "pain-lost-posts",
  ...P,
  L.statement(...P, {
    theme: "paper",
    counter: [2, 4],
    top: `<div style="font-size:180px;margin-bottom:40px">📜</div>`,
    bn: "পোস্ট হারিয়ে যায়",
    bnSize: 104,
    en: "Posts get buried in group feeds.",
    enSize: 42,
    bodySize: 36,
    body: "আজকের পোস্ট কাল ১০০টা পোস্টের নিচে। খুঁজতে গেলে আর পাওয়া যায় না।",
  }),
);
add(
  2,
  "IG",
  3,
  "pain-who-to-trust",
  ...P,
  L.statement(...P, {
    theme: "paper",
    counter: [3, 4],
    top: `<div style="font-size:180px;margin-bottom:40px">🤔</div>`,
    bn: "কাকে বিশ্বাস করবে?",
    bnSize: 104,
    en: "Who is actually a student seller?",
    enSize: 42,
    bodySize: 36,
    body: "অচেনা প্রোফাইল, দাম নেই, রিভিউ নেই। ভরসা করা কঠিন।",
  }),
);
add(
  2,
  "IG",
  4,
  "solution",
  ...P,
  L.textPhones(...P, {
    theme: "navy",
    counter: [4, 4],
    eyebrow: "সমাধান",
    bn: "CampusCart:<br>গোছানো, পরিষ্কার, ক্যাম্পাসের",
    bnSize: 62,
    en: "Organised listings, verified student sellers.",
    enSize: 30,
    phones: [{ src: "ui/m-stores.png" }, { src: "ui/m-product-tee.png" }],
    phoneTop: 600,
    demo: true,
    demoPos: "bottom:36px;left:50%;transform:translateX(-50%)",
  }),
);
add(
  2,
  "LI",
  1,
  "problem-statement",
  ...LQ,
  L.compare(...LQ, {
    theme: "cream",
    eyebrow: "The problem we are solving",
    en: "Campus commerce in Bangladesh runs on group posts.",
    enSize: 50,
    z: 1.3,
    leftTitle: "Group posts today",
    rightTitle: "CampusCart",
    left: [
      ["পোস্ট হারিয়ে যায়", "Listings disappear in the feed"],
      ["দাম লুকানো", "“Inbox for price”"],
      ["সেলার অচেনা", "No way to verify sellers"],
      ["অর্ডার ট্র্যাক নেই", "No order record"],
    ],
    right: [
      ["সার্চ করা যায়", "Searchable catalogue"],
      ["দাম স্পষ্ট", "Price on every listing"],
      ["ভেরিফাইড স্টুডেন্ট সেলার", "Student ID + admin approval"],
      ["অর্ডার হিস্ট্রি", "Orders, status & reviews"],
    ],
  }),
);

// ============ DAY 3 — Services overview ============
const svc = (ic, bg, b, e) =>
  `<div style="background:#fff;border-radius:30px;padding:30px;display:flex;flex-direction:column;gap:18px;box-shadow:0 14px 30px -22px rgba(14,23,48,.4)">${tile(ic, bg, 84)}<div>${bnb(b, { size: 32, color: C.navy, w: 700, lh: 1.2 })}${en(e, { size: 21, color: C.muted, extra: "margin-top:6px" })}</div></div>`;
add(
  3,
  "FB",
  1,
  "services-overview",
  ...P,
  L.statement(...P, {
    theme: "cream",
    eyebrow: "CampusCart-এ যা যা আছে",
    bn: "এক জায়গায় পাঁচটা কাজ",
    bnSize: 66,
    en: "Five services for campus life",
    enSize: 32,
    bottomPad: 150,
    extra: `<div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:40px;width:100%">
    ${svc(icon.bag(C.navy, 44), C.goldSoft, "মার্কেটপ্লেস", "Shop campus stores")}
    ${svc(icon.store(C.gold2, 44), C.goldSoft, "স্টুডেন্ট স্টোর", "Open your own store")}
    ${svc(icon.recycle(C.green, 44), C.greenSoft, "Pre-Owned", "Used items, fair prices")}
    ${svc(icon.drop(C.red, 44), C.redSoft, "Blood Donation", "Donors & requests")}
    <div style="grid-column:span 2">${svc(icon.home(C.blue, 44), C.blueSoft, "BashaLagbe — রুম, সিট আর রুমমেট", "Rooms, seats and roommates near campus")}</div>
  </div>`,
  }),
);
const svcSlide = (i, theme, eyebrowT, b, e, body, src, slug) =>
  add(
    3,
    "IG",
    i,
    slug,
    ...P,
    L.textPhones(...P, {
      theme,
      counter: [i, 4],
      eyebrow: eyebrowT,
      bn: b,
      bnSize: 70,
      en: e,
      enSize: 32,
      body,
      bodySize: 28,
      phones: [{ src }],
      phoneW: 440,
      phoneTop: 620,
      demo: true,
      demoPos: "bottom:36px;right:60px",
    }),
  );
svcSlide(
  1,
  "softgold",
  "01 · Marketplace",
  "ক্যাম্পাসের দোকান,<br>পকেটে",
  "Shop student-run stores",
  null,
  "ui/m-products.png",
  "marketplace",
);
svcSlide(
  2,
  "softgreen",
  "02 · Pre-Owned",
  "পুরনো জিনিস,<br>নতুন কাজে",
  "Sell what you no longer use",
  null,
  "ui/m-preowned.png",
  "pre-owned",
);
svcSlide(
  3,
  "softred",
  "03 · Blood Donation",
  "রক্তের খোঁজ,<br>নিজেদের মধ্যে",
  "Donors and requests from your campus",
  null,
  "ui/m-blood.png",
  "blood-donation",
);
svcSlide(
  4,
  "softblue",
  "04 · BashaLagbe",
  "ক্যাম্পাসের কাছে<br>রুম আর রুমমেট",
  "Rooms, seats and roommates",
  null,
  "ui/m-basha.png",
  "bashalagbe",
);
add(
  3,
  "LI",
  1,
  "five-pillars",
  ...LQ,
  L.checklist(...LQ, {
    theme: "navy",
    eyebrow: "Product overview",
    en: "One platform. Five everyday student needs.",
    enSize: 52,
    items: [
      [icon.bag("#fff", 40), "Marketplace", "Searchable catalogue of student-run stores"],
      [
        icon.store(C.gold, 40),
        "Student stores",
        "Verified sellers with dashboards, orders and analytics",
      ],
      [icon.recycle("#BFE8CF", 40), "Pre-Owned", "Peer-to-peer resale of used items"],
      [
        icon.drop("#FFB3AA", 40),
        "Blood Donation",
        "Donor profiles and requests; contact stays in-app",
      ],
      [icon.home("#BFD5F5", 40), "BashaLagbe", "Rooms, seats and roommate listings"],
    ],
    rowSize: 32,
    listTop: 40,
    rowGap: 14,
    tile: 84,
  }),
);

// ============ DAY 4 — Buyer experience ============
const bstep = (plat, i, n, total, b, e, src, slug, theme, size, extra = {}) =>
  add(
    4,
    plat,
    i,
    slug,
    ...size,
    L.step(...size, {
      n,
      theme,
      bn: b,
      en: e,
      src,
      counter: total ? [i, total] : null,
      demo: true,
      demoPos:
        size[1] > size[0]
          ? "bottom:36px;left:50%;transform:translateX(-50%)"
          : "bottom:110px;left:64px",
      ...extra,
    }),
  );
bstep(
  "FB",
  1,
  "১",
  0,
  "পছন্দের জিনিস<br>খুঁজে নাও",
  "Browse or search",
  "ui/m-products.png",
  "step1-browse",
  "cream",
  S,
);
bstep(
  "FB",
  2,
  "২",
  0,
  "কার্টে যোগ করো",
  "Add to cart",
  "ui/m-cart.png",
  "step2-cart",
  "softgold",
  S,
);
bstep(
  "FB",
  3,
  "৩",
  0,
  "অর্ডার কনফার্ম —<br>পিকআপ বা ডেলিভারি",
  "Check out: pickup or delivery",
  "ui/m-checkout.png",
  "step3-checkout",
  "navy",
  S,
);
add(
  4,
  "IG",
  1,
  "cover",
  ...P,
  L.statement(...P, {
    theme: "navy",
    eyebrow: "Buyer guide",
    bn: "৩ ধাপে<br>অর্ডার",
    bnSize: 150,
    en: "Order in three steps",
    enSize: 42,
    swipe: true,
    counter: [1, 4],
  }),
);
bstep(
  "IG",
  2,
  "1",
  4,
  "সার্চ করো",
  "Search by name, even in Banglish",
  "ui/m-search.png",
  "search",
  "cream",
  P,
);
bstep(
  "IG",
  3,
  "2",
  4,
  "কার্টে রাখো",
  "One cart, many stores",
  "ui/m-cart.png",
  "cart",
  "softgold",
  P,
);
bstep(
  "IG",
  4,
  "3",
  4,
  "চেকআউট",
  "Cash on delivery or the seller's bKash/Nagad",
  "ui/m-checkout.png",
  "checkout",
  "softgreen",
  P,
);
add(
  4,
  "LI",
  1,
  "buyer-flow",
  ...LW,
  (() => {
    const w = LW[0],
      h = LW[1];
    const ph = (src, x, label) =>
      `<div style="position:absolute;left:${x}px;top:150px">${phone(src, { w: 170, shadow: true })}<div style="text-align:center;margin-top:-4px">${pill(label, { bg: C.navy, fg: "#fff", size: 15 })}</div></div>`;
    return L.frame(
      w,
      h,
      "cream",
      `
    <div style="position:absolute;left:60px;top:58px;width:420px">${K.eyebrow("Buyer experience", { size: 16 })}${enh("From search to order in three screens.", { size: 40, extra: "margin-top:14px" })}${en("Built mobile-first: most students shop from their phones.", { size: 19, extra: "margin-top:14px" })}</div>
    ${ph("ui/m-search.png", 560, "1 · Search")}${ph("ui/m-cart.png", 760, "2 · Cart")}${ph("ui/m-checkout.png", 960, "3 · Checkout")}`,
      { demo: true, demoPos: "left:60px;top:420px", bloom: false, pad: 60 },
    );
  })(),
);

// ============ DAY 5 — Engagement question ============
add(
  5,
  "FB",
  1,
  "poll-semester-buy",
  ...P,
  L.poll(...P, {
    theme: "cream",
    eyebrow: "কমেন্টে বলো 👇",
    bn: "নতুন সেমিস্টারে সবচেয়ে বেশি টাকা যায় কোথায়?",
    bnSize: 60,
    options: [
      ["📚", "বই আর নোট", "Books & notes"],
      ["💻", "গ্যাজেট", "Gadgets"],
      ["👕", "জামাকাপড়", "Clothes"],
      ["🍜", "খাবার", "Food"],
    ],
    note: "A, B, C না D? কমেন্টে শুধু অক্ষরটা লেখো।",
  }),
);
add(
  5,
  "IG",
  1,
  "this-or-that",
  ...P,
  (() => {
    const w = P[0],
      h = P[1];
    const side = (
      art,
      b,
      e,
      x,
      bg,
    ) => `<div style="position:absolute;left:${x}px;top:330px;width:440px">
     <div style="border-radius:40px;overflow:hidden;box-shadow:0 30px 60px -36px rgba(14,23,48,.5)"><img src="products/${art}.png" style="width:100%;display:block"></div>
     <div style="text-align:center;margin-top:26px">${bnb(b, { size: 40, color: C.navy, w: 700 })}${en(e, { size: 24, extra: "margin-top:4px" })}</div></div>`;
    return L.frame(
      w,
      h,
      "paper",
      `
    <div style="position:absolute;left:0;right:0;top:110px;text-align:center">${K.eyebrow("This or that?", {})}${bn("তুমি কোন দলে?", { size: 84, extra: "margin-top:16px" })}</div>
    ${side("books", "নতুন বই", "New books", 80)}${side("stationery", "সিনিয়রের নোট", "A senior's notes", 560)}
    <div style="position:absolute;left:${w / 2 - 50}px;top:530px;width:100px;height:100px;border-radius:50%;background:${C.gold};display:flex;align-items:center;justify-content:center;font:800 34px/1 'Bricolage Grotesque';color:${C.navy};box-shadow:0 10px 30px -10px rgba(0,0,0,.4)">VS</div>
    <div style="position:absolute;left:0;right:0;top:1090px;text-align:center">${bnb("কমেন্টে লেখো ⬅️ নাকি ➡️", { size: 32, color: C.navy, w: 600 })}</div>`,
      { bloom: false },
    );
  })(),
);
add(
  5,
  "LI",
  1,
  "question-students",
  ...LQ,
  L.statement(...LQ, {
    theme: "gold",
    eyebrow: "Question for the community",
    en: "What is the hardest thing to buy or sell on a university campus in Bangladesh?",
    enSize: 64,
    bodyEn: "We are building CampusCart around real student needs. Tell us in the comments.",
    bodyEnSize: 28,
  }),
);

// ============ DAY 6 — Seller opportunity ============
add(
  6,
  "FB",
  1,
  "your-talent-your-store",
  ...P,
  L.textPhones(...P, {
    theme: "navy",
    eyebrow: "স্টুডেন্ট সেলারদের জন্য",
    bn: "তোমার ট্যালেন্ট,<br>তোমার স্টোর",
    bnSize: 84,
    en: "Turn your skill into a campus store.",
    enSize: 34,
    phones: [{ src: "ui/m-store.png" }],
    phoneW: 440,
    phoneTop: 600,
    demo: true,
    demoPos: "bottom:36px;right:60px",
  }),
);
add(
  6,
  "FB",
  2,
  "manage-from-phone",
  ...P,
  L.textPhones(...P, {
    theme: "cream",
    eyebrow: "Seller Dashboard",
    bn: "অর্ডার, প্রোডাক্ট, আয় —<br>সব ফোনেই",
    bnSize: 66,
    en: "Orders, products and earnings in one dashboard.",
    enSize: 30,
    phones: [{ src: "ui/m-dash.png" }, { src: "ui/m-dash-orders.png" }],
    phoneTop: 590,
    demo: true,
    demoPos: "bottom:36px;left:50%;transform:translateX(-50%)",
  }),
);
add(
  6,
  "IG",
  1,
  "cover",
  ...P,
  L.statement(...P, {
    theme: "gold",
    eyebrow: "হাতে আঁকো? বেক করো? গ্যাজেট বোঝো?",
    bn: "এটাই তোমার<br>বিজনেস হতে পারে",
    bnSize: 104,
    en: "Your hobby could be a campus business.",
    enSize: 40,
    swipe: true,
    counter: [1, 3],
  }),
);
add(
  6,
  "IG",
  2,
  "sample-store",
  ...P,
  L.textPhones(...P, {
    theme: "paper",
    counter: [2, 3],
    eyebrow: "নিজের স্টোর পেজ",
    bn: "ফলো করা যায়,<br>মেসেজ করা যায়",
    bnSize: 70,
    en: "A real store page buyers can follow.",
    enSize: 32,
    phones: [
      { src: "ui/m-store.png", tilt: -3 },
      { src: "ui/m-product-tee.png", tilt: 4 },
    ],
    phoneTop: 600,
    demo: true,
    demoPos: "bottom:36px;left:50%;transform:translateX(-50%)",
  }),
);
add(
  6,
  "IG",
  3,
  "dashboard",
  ...P,
  L.textPhones(...P, {
    theme: "navy",
    counter: [3, 3],
    eyebrow: "Seller Dashboard",
    bn: "প্রতিটা অর্ডার,<br>প্রতিটা টাকা — হিসাবে",
    bnSize: 64,
    en: "Track orders and earnings as you grow.",
    enSize: 30,
    phones: [{ src: "ui/m-dash-analytics.png" }],
    phoneW: 440,
    phoneTop: 610,
    demo: true,
    demoPos: "bottom:36px;right:60px",
  }),
);
add(
  6,
  "LI",
  1,
  "student-entrepreneurs",
  ...LW,
  L.sideBySide(...LW, {
    theme: "cream",
    eyebrow: "Student entrepreneurship",
    en: "Many students already run small businesses. We give them a proper store.",
    enSize: 34,
    textW: 470,
    bodyEn: "Store page, product listings, orders, delivery zones and analytics.",
    bodyEnSize: 19,
    laptop: "ui/d-dash.png",
    laptopX: 545,
    laptopY: 70,
    laptopW: 600,
    pad: 56,
    demo: true,
    demoPos: "left:56px;bottom:84px",
    bottomPad: 120,
  }),
);

// ============ DAY 7 — Pre-Owned ============
add(
  7,
  "FB",
  1,
  "old-books-new-owner",
  ...S,
  L.sideBySide(...S, {
    theme: "softgreen",
    eyebrow: "Pre-Owned",
    bn: "পুরনো বই,<br>নতুন মালিক",
    bnSize: 76,
    en: "Last semester's books, this semester's cash.",
    enSize: 28,
    textW: 520,
    phones: [{ src: "ui/m-preowned.png", tilt: 4 }],
    phoneW: 380,
    phoneX: 620,
    phoneY: 130,
    demo: true,
    demoPos: "bottom:110px;left:64px",
  }),
);
add(
  7,
  "FB",
  2,
  "how-pre-owned-works",
  ...S,
  L.checklist(...S, {
    theme: "paper",
    eyebrow: "কীভাবে কাজ করে",
    bn: "স্টোর লাগবে না",
    bnSize: 60,
    en: "No store needed",
    enSize: 28,
    items: [
      [icon.phone(C.green, 38), "ছবি তুলে পোস্ট করো", "Add photos and a price"],
      [icon.cash(C.green, 38), "Fixed নাকি Negotiable — তুমি ঠিক করো", "Choose fixed or negotiable"],
      [icon.chat(C.green, 38), "বায়ার মেসেজ করবে CampusCart-এ", "Buyers message you in-app"],
    ],
    rowSize: 29,
    listTop: 32,
  }),
);
add(
  7,
  "IG",
  1,
  "cover",
  ...P,
  L.productHero(...P, {
    theme: "softgreen",
    counter: [1, 3],
    art: "calculator",
    name: "Casio Scientific Calculator",
    store: "Pre-Owned · Good condition",
    price: 900,
    was: 1450,
    badge: "Negotiable",
    imgTop: 120,
  }),
);
add(
  7,
  "IG",
  2,
  "listing-page",
  ...P,
  L.textPhones(...P, {
    theme: "paper",
    counter: [2, 3],
    eyebrow: "Pre-Owned",
    bn: "কন্ডিশন, দাম,<br>লোকেশন — এক নজরে",
    bnSize: 66,
    en: "Condition, price and pickup spot at a glance.",
    enSize: 30,
    phones: [{ src: "ui/m-preowned-detail.png" }],
    phoneW: 440,
    phoneTop: 600,
    demo: true,
    demoPos: "bottom:36px;right:60px",
  }),
);
add(
  7,
  "IG",
  3,
  "sell-yours",
  ...P,
  L.statement(...P, {
    theme: "green",
    counter: [3, 3],
    eyebrow: "তোমার পালা",
    bn: "আলমারিতে পড়ে আছে?<br>কারও কাজে লাগবে।",
    bnSize: 80,
    en: "Sitting unused? Someone on campus needs it.",
    enSize: 36,
    cta: "Pre-Owned → Sell an item",
  }),
);
add(
  7,
  "LI",
  1,
  "circular-campus",
  ...LW,
  L.sideBySide(...LW, {
    theme: "softgreen",
    eyebrow: "Pre-Owned",
    en: "Every semester, useful things go unused. Pre-Owned keeps them in circulation.",
    enSize: 30,
    textW: 470,
    bodyEn: "Peer-to-peer listings with condition, fixed or negotiable price, and in-app chat.",
    bodyEnSize: 19,
    laptop: "ui/d-preowned.png",
    laptopX: 545,
    laptopY: 70,
    laptopW: 600,
    pad: 56,
    demo: true,
    demoPos: "left:56px;bottom:84px",
    bottomPad: 120,
  }),
);

// ============ DAY 8 — Product showcase (sample stores) ============
const fbProd = (i, art, name, price, was, store, theme, line) =>
  add(
    8,
    "FB",
    i,
    `pick-${art}`,
    ...S,
    L.productHero(...S, {
      theme,
      art,
      name,
      price,
      was,
      store,
      imgSize: 640,
      imgTop: 120,
      nameSize: 38,
      badge: line,
    }),
  );
fbProd(
  1,
  "hoodie",
  "Class of 27 Hoodie",
  1450,
  1650,
  "Rafi's Canvas · Sample Store",
  "cream",
  "Campus Fashion",
);
fbProd(
  2,
  "headphones",
  "Over-ear Wireless Headphones",
  2350,
  2800,
  "Gadget Garage · Sample Store",
  "softblue",
  "Electronics",
);
fbProd(
  3,
  "tee-rickshaw",
  "রিকশা আর্ট টি-শার্ট",
  790,
  null,
  "Rafi's Canvas · Sample Store",
  "softred",
  "Handpainted",
);
fbProd(
  4,
  "lamp",
  "LED Study Desk Lamp",
  650,
  790,
  "Desk & Dorm · Sample Store",
  "softgold",
  "Hostel Essentials",
);
add(
  8,
  "IG",
  1,
  "cover",
  ...P,
  L.productGrid(...P, {
    theme: "navy",
    eyebrow: "Weekly picks",
    bn: "এই সপ্তাহের পিক",
    bnSize: 76,
    en: "What sample stores could sell",
    enSize: 30,
    counter: [1, 4],
    items: [
      ["tee-daffodil", "হ্যান্ডপেইন্টেড টি-শার্ট", 850, 1000, "Rafi's Canvas"],
      ["earbuds", "Wireless Earbuds", 1850, 2200, "Gadget Garage"],
    ],
    gridTop: 50,
    demoPos: "bottom:40px;left:76px",
  }),
);
add(
  8,
  "IG",
  2,
  "study-gear",
  ...P,
  L.productGrid(...P, {
    theme: "cream",
    counter: [2, 4],
    eyebrow: "Study gear",
    bn: "পড়ার টেবিলের জন্য",
    bnSize: 64,
    items: [
      ["keyboard", "Mechanical Keyboard", 3200, null, "Gadget Garage"],
      ["stationery", "Notebook & Pen Kit", 380, null, "Boi Bazar Corner"],
    ],
    gridTop: 44,
    demoPos: "bottom:40px;left:76px",
  }),
);
add(
  8,
  "IG",
  3,
  "campus-style",
  ...P,
  L.productGrid(...P, {
    theme: "softred",
    counter: [3, 4],
    eyebrow: "Campus style",
    bn: "ক্যাম্পাস স্টাইল",
    bnSize: 64,
    items: [
      ["earrings", "হাতে বানানো ঝুমকা", 350, 420, "Nooli Crafts"],
      ["tote", "ক্যাম্পাস জীবন টোট", 420, null, "Nooli Crafts"],
    ],
    gridTop: 44,
    demoPos: "bottom:40px;left:76px",
  }),
);
add(
  8,
  "IG",
  4,
  "hostel-life",
  ...P,
  L.productGrid(...P, {
    theme: "softgreen",
    counter: [4, 4],
    eyebrow: "Hostel life",
    bn: "হল-মেসের দরকারি",
    bnSize: 64,
    items: [
      ["bottle", "Steel Water Bottle", 450, null, "Desk & Dorm"],
      ["cake", "চকলেট চেরি কেক", 650, null, "Tasnim's Bake House"],
    ],
    gridTop: 44,
    demoPos: "bottom:40px;left:76px",
  }),
);
add(
  8,
  "LI",
  1,
  "what-students-sell",
  ...LQ,
  L.productGrid(...LQ, {
    theme: "paper",
    eyebrow: "The opportunity",
    en: "Fashion, food, gadgets, books: student businesses are already diverse.",
    enSize: 44,
    cols: 3,
    items: [
      ["tee-night", "Handpainted tee", 820, null, "Fashion"],
      ["cake", "Homemade cake", 650, null, "Food"],
      ["headphones", "Headphones", 2350, null, "Electronics"],
    ],
    gridTop: 50,
    bodyEn:
      "CampusCart gives each of them a store, a catalogue and an order flow. (Sample products shown.)",
    bodyEnSize: 24,
    demoPos: "bottom:46px;left:72px",
  }),
);

// ============ DAY 9 — BashaLagbe ============
add(
  9,
  "FB",
  1,
  "room-hunt",
  ...P,
  L.statement(...P, {
    theme: "softblue",
    eyebrow: "BashaLagbe",
    top: `<div style="font-size:180px;margin-bottom:30px">🏠</div>`,
    bn: "“ভাই, সিট খালি আছে?”",
    bnSize: 96,
    en: "Room hunting shouldn't mean 50 comments.",
    enSize: 40,
    bodySize: 34,
    body: "ক্যাম্পাসের কাছে রুম, সিট আর রুমমেট — ভাড়া, অ্যাডভান্স আর সুবিধাসহ এক জায়গায়।",
  }),
);
add(
  9,
  "FB",
  2,
  "listing",
  ...P,
  L.textPhones(...P, {
    theme: "blue",
    eyebrow: "BashaLagbe",
    bn: "ভাড়া, অ্যাডভান্স,<br>সুবিধা — সব লেখা",
    bnSize: 70,
    en: "Rent, advance and facilities listed upfront.",
    enSize: 30,
    phones: [
      { src: "ui/m-basha.png", tilt: -4 },
      { src: "ui/m-basha-detail.png", tilt: 4 },
    ],
    phoneTop: 600,
    demo: true,
    demoPos: "bottom:36px;left:50%;transform:translateX(-50%)",
  }),
);
add(
  9,
  "IG",
  1,
  "cover",
  ...P,
  L.productHero(...P, {
    theme: "softblue",
    counter: [1, 3],
    art: "room",
    name: "Single room near campus",
    store: "BashaLagbe · Illustrative listing",
    price: 5500,
    badge: "Furnished",
    imgTop: 120,
    nameSize: 40,
  }),
);
add(
  9,
  "IG",
  2,
  "filters",
  ...P,
  L.textPhones(...P, {
    theme: "paper",
    counter: [2, 3],
    eyebrow: "খোঁজো নিজের মতো",
    bn: "সিঙ্গেল রুম, শেয়ার্ড,<br>নাকি পুরো ফ্ল্যাট?",
    bnSize: 62,
    en: "Filter by type and area.",
    enSize: 30,
    phones: [{ src: "ui/m-basha.png" }],
    phoneW: 440,
    phoneTop: 590,
    demo: true,
    demoPos: "bottom:36px;right:60px",
  }),
);
add(
  9,
  "IG",
  3,
  "list-yours",
  ...P,
  L.statement(...P, {
    theme: "blue",
    counter: [3, 3],
    eyebrow: "রুমমেট লাগবে?",
    bn: "খালি সিটের খবর<br>এখানে দাও",
    bnSize: 88,
    en: "Have a free seat? List it on BashaLagbe.",
    enSize: 36,
    cta: "BashaLagbe → List a place",
  }),
);
add(
  9,
  "LI",
  1,
  "student-housing",
  ...LW,
  L.sideBySide(...LW, {
    theme: "softblue",
    eyebrow: "BashaLagbe",
    en: "Finding a room near campus is one of the first problems new students face.",
    enSize: 30,
    textW: 470,
    bodyEn:
      "Structured listings: rent, advance, facilities and roommate preferences. Exact address stays private unless the owner shares it.",
    bodyEnSize: 18,
    laptop: "ui/d-basha.png",
    laptopX: 545,
    laptopY: 70,
    laptopW: 600,
    pad: 56,
    demo: true,
    demoPos: "left:56px;bottom:84px",
    bottomPad: 120,
  }),
);

// ============ DAY 10 — Trust & safety ============
add(
  10,
  "FB",
  1,
  "trust-checklist",
  ...P,
  L.checklist(...P, {
    theme: "cream",
    eyebrow: "কেন ভরসা করবে",
    bn: "নিরাপত্তা আমাদের ডিজাইনে",
    bnSize: 64,
    en: "Trust, built in",
    enSize: 30,
    items: [
      [
        icon.shield(C.green, 40),
        "সেলার = ভেরিফাইড স্টুডেন্ট",
        "Student ID + admin approval before a store goes live",
      ],
      [
        icon.cash(C.navy, 40),
        "ক্যাশ অন ডেলিভারি",
        "Or the seller's bKash/Nagad, checked by the seller",
      ],
      [icon.chat(C.navy, 40), "চ্যাট CampusCart-এর ভেতরেই", "No need to share your number"],
      [icon.star(C.gold, 40), "ডেলিভারির পর রিভিউ", "Only buyers of delivered orders can review"],
      [icon.flag(C.red, 40), "সমস্যা? Report করো", "Report a store, product or order"],
    ],
    rowSize: 29,
    listTop: 34,
    rowGap: 14,
  }),
);
add(
  10,
  "IG",
  1,
  "cover",
  ...P,
  L.statement(...P, {
    theme: "green",
    eyebrow: "Trust & safety",
    bn: "অনলাইনে কিনতে<br>ভয় লাগে?",
    bnSize: 108,
    en: "Worried about buying online?",
    enSize: 40,
    swipe: true,
    counter: [1, 3],
  }),
);
add(
  10,
  "IG",
  2,
  "verified-sellers",
  ...P,
  L.textPhones(...P, {
    theme: "paper",
    counter: [2, 3],
    eyebrow: "ভেরিফাইড সেলার",
    bn: "স্টুডেন্ট আইডি যাচাই,<br>তারপর স্টোর চালু",
    bnSize: 64,
    en: "Every store is reviewed before it goes live.",
    enSize: 30,
    phones: [{ src: "ui/m-store.png" }],
    phoneW: 440,
    phoneTop: 590,
    demo: true,
    demoPos: "bottom:36px;right:60px",
  }),
);
add(
  10,
  "IG",
  3,
  "pay-your-way",
  ...P,
  L.checklist(...P, {
    theme: "softgreen",
    counter: [3, 3],
    eyebrow: "পেমেন্ট ও সাপোর্ট",
    bn: "তোমার সুবিধামতো",
    bnSize: 70,
    items: [
      [icon.cash(C.green, 40), "ক্যাশ অন ডেলিভারি", "Cash on delivery"],
      [icon.phone(C.green, 40), "সেলারের bKash/Nagad", "Seller verifies your TrxID"],
      [icon.pin(C.green, 40), "ক্যাম্পাসে পিকআপ", "Pickup points set by the store"],
      [icon.flag(C.green, 40), "Report a problem", "On every order"],
    ],
    rowSize: 31,
  }),
);
add(
  10,
  "LI",
  1,
  "trust-by-design",
  ...LQ,
  L.checklist(...LQ, {
    theme: "paper",
    eyebrow: "Trust by design",
    en: "How we approach trust in a student marketplace",
    enSize: 50,
    items: [
      [
        icon.shield(C.green, 38),
        "Seller verification",
        "Student ID and admin approval before a store is public",
      ],
      [
        icon.lock ? "" : icon.chat(C.navy, 38),
        "Privacy by default",
        "Student IDs and buyer contacts are never public",
      ],
      [
        icon.star(C.gold, 38),
        "Earned reviews",
        "Only buyers of delivered orders can review, once per product",
      ],
      [icon.flag(C.red, 38), "Moderation", "Reports and complaints handled by the admin team"],
    ],
    rowSize: 30,
    listTop: 40,
  }),
);

module.exports = out;
