const K = require("./lib/kit.cjs");
const L = require("./lib/layouts.cjs");
const { C, phone, laptop, pill, bn, bnb, en, enh, icon, tile, mark, productCard, eyebrow } = K;

const out = [];
const PF = { FB: "Facebook", IG: "Instagram", LI: "LinkedIn" };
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
  LQ = [1200, 1200];
const NOT_EMERGENCY =
  "CampusCart জরুরি মেডিকেল সার্ভিস নয়। জরুরি প্রয়োজনে হাসপাতাল বা ব্লাড ব্যাংকে যোগাযোগ করো।";

// ============ DAY 11 — Blood Donation ============
add(
  11,
  "FB",
  1,
  "one-bag-one-life",
  ...P,
  L.statement(...P, {
    theme: "softred",
    top: `<div style="margin-bottom:40px">${icon.drop(C.red, 150)}</div>`,
    eyebrow: "Blood Donation",
    bn: "রক্তের খোঁজ,<br>নিজেদের ক্যাম্পাসেই",
    bnSize: 92,
    en: "Find willing donors from your own campus.",
    enSize: 38,
    body: "ডোনার প্রোফাইল আর ব্লাড রিকোয়েস্ট — যোগাযোগ হয় CampusCart মেসেজে।",
    bodySize: 32,
    extra: bnb(NOT_EMERGENCY, {
      size: 24,
      color: C.red,
      w: 600,
      extra: "margin-top:36px;padding:18px 22px;border-radius:18px;background:#fff",
    }),
  }),
);
add(
  11,
  "FB",
  2,
  "become-a-donor",
  ...P,
  L.textPhones(...P, {
    theme: "red",
    eyebrow: "ডোনার হও",
    bn: "তোমার ব্লাড গ্রুপটা<br>যোগ করে রাখো",
    bnSize: 72,
    en: "Add your blood group. Switch availability any time.",
    enSize: 30,
    phones: [{ src: "ui/m-blood.png" }],
    phoneTop: 590,
    demo: true,
  }),
);
add(
  11,
  "IG",
  1,
  "cover",
  ...P,
  L.textPhones(...P, {
    theme: "softred",
    counter: [1, 2],
    eyebrow: "Blood Donation",
    bn: "এক ব্যাগ রক্ত,<br>একজনের জন্য অনেক কিছু",
    bnSize: 68,
    en: "Donors and requests from your campus.",
    enSize: 30,
    phones: [{ src: "ui/m-blood.png", tilt: -3 }],
    phoneTop: 590,
    demo: true,
  }),
);
add(
  11,
  "IG",
  2,
  "how-it-works",
  ...P,
  L.checklist(...P, {
    theme: "paper",
    counter: [2, 2],
    eyebrow: "কীভাবে কাজ করে",
    bn: "সহজ তিন ধাপ",
    bnSize: 100,
    en: "Three simple steps",
    enSize: 40,
    tile: 120,
    rowPad: 40,
    items: [
      [icon.drop(C.red, 40), "ডোনার প্রোফাইল বানাও", "Blood group, area, availability"],
      [icon.flag(C.red, 40), "দরকার হলে রিকোয়েস্ট দাও", "Hospital, date, donors needed"],
      [
        icon.chat(C.red, 40),
        "কথা হবে CampusCart মেসেজে",
        "Your number stays private unless you share it",
      ],
    ],
    rowSize: 40,
  }),
);
add(
  11,
  "LI",
  1,
  "community-blood",
  ...LW,
  L.sideBySide(...LW, {
    theme: "softred",
    eyebrow: "Blood Donation",
    en: "A campus is a community. We made it easier to find willing donors within it.",
    enSize: 29,
    textW: 470,
    bodyEn:
      "Donor profiles and requests with in-app messaging. CampusCart connects people; it is not an emergency medical service.",
    bodyEnSize: 18,
    laptop: "ui/d-blood.png",
    laptopX: 545,
    laptopY: 70,
    laptopW: 600,
    pad: 56,
    bottomPad: 120,
    demo: true,
    demoPos: "left:56px;bottom:84px",
  }),
);

// ============ DAY 12 — Relatable: student budget ============
add(
  12,
  "FB",
  1,
  "month-end",
  ...P,
  L.statement(...P, {
    theme: "gold",
    top: `<div style="font-size:170px;margin-bottom:30px">🥲</div>`,
    bn: "মাসের ২০ তারিখ।<br>পকেটে ২০০ টাকা।<br>ক্যালকুলেটর লাগবে।",
    bnSize: 84,
    en: "Month-end budget? Check Pre-Owned first.",
    enSize: 38,
    body: "সিনিয়রদের বই, ক্যালকুলেটর, ব্যাগ — কম দামে, ক্যাম্পাসেই।",
    bodySize: 32,
  }),
);
add(
  12,
  "IG",
  1,
  "relatable",
  ...P,
  L.statement(...P, {
    theme: "navy",
    counter: [1, 2],
    top: `<div style="font-size:170px;margin-bottom:30px">💸</div>`,
    bn: "নতুন সেমিস্টার =<br>নতুন খরচ",
    bnSize: 104,
    en: "New semester, new expenses. Sound familiar?",
    enSize: 38,
    swipe: true,
  }),
);
add(
  12,
  "IG",
  2,
  "save-with-preowned",
  ...P,
  L.productGrid(...P, {
    theme: "softgreen",
    counter: [2, 2],
    eyebrow: "Pre-Owned",
    bn: "নতুনের দামে না,<br>সিনিয়রের দামে",
    bnSize: 64,
    items: [
      ["calculator", "Scientific Calculator", 900, 1450, "Pre-Owned · Good"],
      ["books", "2nd Semester Book Bundle", 700, 1500, "Pre-Owned · Good"],
    ],
  }),
);
add(
  12,
  "LI",
  1,
  "price-sensitive",
  ...LQ,
  L.statement(...LQ, {
    theme: "cream",
    eyebrow: "Insight",
    en: "Students are the most price-sensitive buyers in any market.",
    enSize: 86,
    bodyEn:
      "That is why CampusCart shows a price on every listing, lets sellers mark offers clearly, and gives used items a second life through Pre-Owned.",
    bodyEnSize: 36,
    extra: `<div style="display:flex;gap:20px;margin-top:50px">${pill("Visible prices", { bg: "#fff", size: 30 })}${pill("Clear offers", { bg: "#fff", size: 30 })}${pill("Pre-Owned resale", { bg: "#fff", size: 30 })}</div>`,
  }),
);

// ============ DAY 13 — How to open a store ============
const sstep = (plat, i, n, b, e, src, slug, theme, size, extra = {}) =>
  add(
    13,
    plat,
    i,
    slug,
    ...size,
    L.step(...size, { n, theme, bn: b, en: e, src, demo: true, ...extra }),
  );
sstep(
  "FB",
  1,
  "১",
  "সেলার অ্যাকাউন্ট<br>খোলো",
  "Create a seller account",
  "ui/m-sell.png",
  "step1-account",
  "cream",
  S,
);
sstep(
  "FB",
  2,
  "২",
  "স্টোরের তথ্য<br>আর স্টুডেন্ট আইডি",
  "Store details + student ID",
  "ui/m-dash-store.png",
  "step2-store-details",
  "softgold",
  S,
);
sstep(
  "FB",
  3,
  "৩",
  "অ্যাডমিন রিভিউ<br>করে অ্যাপ্রুভ",
  "Admin review & approval",
  "ui/m-dash.png",
  "step3-approval",
  "softgreen",
  S,
);
sstep(
  "FB",
  4,
  "৪",
  "প্রোডাক্ট যোগ করো,<br>বিক্রি শুরু",
  "Add products, start selling",
  "ui/m-dash-new.png",
  "step4-add-product",
  "navy",
  S,
);
add(
  13,
  "IG",
  1,
  "cover",
  ...P,
  L.statement(...P, {
    theme: "gold",
    counter: [1, 4],
    eyebrow: "Seller guide",
    bn: "স্টোর খুলতে<br>কী লাগে?",
    bnSize: 128,
    en: "What you need to open a store",
    enSize: 40,
    swipe: true,
  }),
);
sstep(
  "IG",
  2,
  "1",
  "DIU স্টুডেন্ট আইডি",
  "Your student ID: verification only, never public",
  "ui/m-sell.png",
  "student-id",
  "paper",
  P,
  { counter: [2, 4] },
);
sstep(
  "IG",
  3,
  "2",
  "স্টোরের নাম ও ক্যাটাগরি",
  "A name, a category, a short description",
  "ui/m-dash-store.png",
  "store-details",
  "softgold",
  P,
  { counter: [3, 4] },
);
sstep(
  "IG",
  4,
  "3",
  "প্রথম প্রোডাক্ট",
  "Photos, price, stock: about a minute",
  "ui/m-dash-new.png",
  "first-product",
  "softgreen",
  P,
  { counter: [4, 4] },
);
add(
  13,
  "LI",
  1,
  "seller-onboarding",
  ...LW,
  L.sideBySide(...LW, {
    theme: "paper",
    eyebrow: "Seller onboarding",
    en: "From sign-up to first listing, designed for a student with a phone.",
    enSize: 33,
    textW: 470,
    bodyEn: "Student ID verification, admin approval, then a guided add-product flow.",
    bodyEnSize: 19,
    laptop: "ui/d-dash-products.png",
    laptopX: 545,
    laptopY: 70,
    laptopW: 600,
    pad: 56,
    demo: true,
    demoPos: "left:56px;bottom:84px",
    bottomPad: 120,
  }),
);

// ============ DAY 14 — Platform fee transparency ============
const feeCard = (w) => `
  <div style="display:flex;flex-direction:column;gap:16px;margin-top:40px;width:100%">
    ${[
      ["জানুয়ারি", "January", "০ টাকা — কোনো Platform Fee নেই", C.green],
      ["ফেব্রুয়ারি থেকে", "From February", "বিক্রির মাত্র ৫%, পরের মাসে", C.gold2],
      ["বিক্রি না হলে", "No sales", "কোনো ফি নেই", C.navy],
    ]
      .map(
        ([
          a,
          b,
          c,
          col,
        ]) => `<div style="display:flex;align-items:center;gap:24px;background:#fff;border-radius:28px;padding:36px 34px;box-shadow:0 12px 30px -22px rgba(14,23,48,.4)">
        <div style="width:14px;align-self:stretch;border-radius:8px;background:${col}"></div>
        <div style="width:${w * 0.27}px">${bnb(a, { size: 38, color: C.navy, w: 700, lh: 1.2 })}${en(b, { size: 24 })}</div>
        <div>${bnb(c, { size: 38, color: col, w: 700, lh: 1.25 })}</div></div>`,
      )
      .join("")}
  </div>`;
add(
  14,
  "FB",
  1,
  "platform-fee-explained",
  ...P,
  L.statement(...P, {
    theme: "cream",
    eyebrow: "সেলারদের জন্য পরিষ্কার হিসাব",
    bn: "Platform Fee কত?",
    bnSize: 104,
    en: "Our seller fee, in plain words",
    enSize: 40,
    extra:
      feeCard(1080) +
      bnb("উদাহরণ: ১,০০০ টাকার পণ্য বিক্রি হলে ফি মাত্র ৫০ টাকা।", {
        size: 36,
        color: C.navy,
        w: 600,
        extra: "margin-top:36px",
      }),
  }),
);
add(
  14,
  "IG",
  1,
  "january-free",
  ...P,
  L.statement(...P, {
    theme: "green",
    counter: [1, 2],
    eyebrow: "For sellers",
    bn: "জানুয়ারি মাসে<br>Platform Fee<br>০ টাকা",
    bnSize: 110,
    en: "No platform fee in January.",
    enSize: 40,
    swipe: true,
  }),
);
add(
  14,
  "IG",
  2,
  "five-percent-example",
  ...P,
  (() => {
    const w = P[0],
      h = P[1];
    return L.frame(
      w,
      h,
      "paper",
      `
    <div style="position:absolute;left:80px;right:80px;top:110px;bottom:150px;display:flex;flex-direction:column;justify-content:center">
      ${eyebrow("ফেব্রুয়ারি থেকে")}
      ${bn("যত বিক্রি,<br>তার মাত্র ৫%", { size: 100, extra: "margin-top:18px" })}
      ${en("5% of what you sell, paid the following month. No sales, no fee.", { size: 36, extra: "margin-top:18px" })}
      <div style="margin-top:60px;background:${C.navy};border-radius:44px;padding:64px 60px;color:#fff">
        ${bnb("উদাহরণ", { size: 28, color: C.gold, w: 700 })}
        <div style="display:flex;align-items:baseline;justify-content:space-between;margin-top:20px">${bnb("মাসে বিক্রি", { size: 36, color: "#fff", w: 600 })}<span style="font:800 70px/1 'Bricolage Grotesque'">৳1,000</span></div>
        <div style="height:2px;background:rgba(255,255,255,.15);margin:28px 0"></div>
        <div style="display:flex;align-items:baseline;justify-content:space-between">${bnb("Platform Fee (৫%)", { size: 36, color: "#fff", w: 600 })}<span style="font:800 70px/1 'Bricolage Grotesque';color:${C.gold}">৳50</span></div>
      </div>
    </div>`,
      { counter: [2, 2], bloom: false },
    );
  })(),
);
add(
  14,
  "LI",
  1,
  "transparent-fees",
  ...LQ,
  L.statement(...LQ, {
    theme: "navy",
    eyebrow: "Seller pricing",
    en: "A simple, transparent fee for student sellers.",
    enSize: 80,
    extra: `<div style="display:flex;flex-direction:column;gap:18px;margin-top:44px">
    ${[
      ["January", "No platform fee"],
      ["From February", "5% of sales, invoiced the following month"],
      ["No sales", "No fee"],
      ["Example", "৳1,000 in sales → ৳50 fee"],
    ]
      .map(
        ([a, b]) =>
          `<div style="display:flex;gap:30px;align-items:center;font:600 38px/1.3 Inter;color:#fff;padding:22px 0;border-bottom:1px solid rgba(255,255,255,.12)"><span style="width:330px;flex:none;color:${C.gold}">${a}</span><span>${b}</span></div>`,
      )
      .join("")}
  </div>`,
  }),
);

// ============ DAY 15 — Mobile-first ============
add(
  15,
  "FB",
  1,
  "campus-in-your-pocket",
  ...P,
  L.textPhones(...P, {
    theme: "navy",
    eyebrow: "অ্যাপ ডাউনলোড লাগবে না",
    bn: "পুরো ক্যাম্পাস<br>তোমার পকেটে",
    bnSize: 88,
    en: "Works in your phone's browser.",
    enSize: 34,
    phones: [{ src: "ui/m-preowned.png" }, { src: "ui/m-home.png" }, { src: "ui/m-basha.png" }],
    phoneTop: 620,
    align: "center",
    demo: true,
  }),
);
add(
  15,
  "IG",
  1,
  "cover",
  ...P,
  L.statement(...P, {
    theme: "softgold",
    counter: [1, 3],
    top: `<div style="font-size:170px;margin-bottom:30px">📱</div>`,
    bn: "ফোনেই সব",
    bnSize: 140,
    en: "Made for your phone first.",
    enSize: 42,
    swipe: true,
  }),
);
add(
  15,
  "IG",
  2,
  "one-tap-home",
  ...P,
  L.textPhones(...P, {
    theme: "paper",
    counter: [2, 3],
    eyebrow: "Home",
    bn: "এক স্ক্রিনে চার সার্ভিস",
    bnSize: 66,
    en: "Shop, Pre-Owned, Blood Donor and BashaLagbe from the home screen.",
    enSize: 28,
    phones: [{ src: "ui/m-home.png" }],
    phoneTop: 560,
    demo: true,
  }),
);
add(
  15,
  "IG",
  3,
  "add-to-home-screen",
  ...P,
  L.checklist(...P, {
    theme: "navy",
    counter: [3, 3],
    eyebrow: "টিপস",
    bn: "হোম স্ক্রিনে<br>রেখে দাও",
    bnSize: 96,
    en: "Add CampusCart to your home screen",
    enSize: 38,
    tile: 112,
    rowPad: 38,
    items: [
      [
        icon.phone("#fff", 40),
        "ব্রাউজারে campuscart.com.bd খোলো",
        "Open the site in Chrome or Safari",
      ],
      [
        icon.star(C.gold, 40),
        "মেনু থেকে “Add to Home screen”",
        "Use the browser menu or Share button",
      ],
      [icon.check(C.gold, 40), "এখন অ্যাপের মতোই এক ট্যাপে", "Opens like an app, one tap away"],
    ],
    rowSize: 38,
  }),
);
add(
  15,
  "LI",
  1,
  "mobile-first",
  ...LW,
  L.sideBySide(...LW, {
    theme: "cream",
    eyebrow: "Product design",
    en: "Mobile-first by default. Every flow is designed for a phone, then scaled up.",
    enSize: 31,
    textW: 450,
    laptop: "ui/d-products.png",
    laptopX: 520,
    laptopY: 90,
    laptopW: 560,
    phones: [{ src: "ui/m-products.png", tilt: 0 }],
    phoneW: 150,
    phoneX: 1000,
    phoneY: 210,
    pad: 56,
    demo: true,
    demoPos: "left:56px;bottom:84px",
    bottomPad: 120,
  }),
);

// ============ DAY 16 — Seller tools ============
add(
  16,
  "FB",
  1,
  "analytics",
  ...P,
  L.statement(...P, {
    theme: "cream",
    eyebrow: "Store analytics",
    bn: "কোন প্রোডাক্ট চলছে,<br>এক নজরে",
    bnSize: 80,
    en: "See what sells, by day, week or month.",
    enSize: 34,
    demo: true,
    bloom: false,
    extra: `<div style="margin-top:60px;margin-left:-20px">${laptop("ui/d-dash-analytics.png", { w: 960 })}</div>`,
  }),
);
add(
  16,
  "FB",
  2,
  "earnings-orders",
  ...P,
  L.textPhones(...P, {
    theme: "navy",
    eyebrow: "Orders & Earnings",
    bn: "অর্ডার থেকে আয় —<br>সব হিসাব পরিষ্কার",
    bnSize: 70,
    en: "Earnings count delivered orders only.",
    enSize: 30,
    phones: [{ src: "ui/m-dash-orders.png" }, { src: "ui/m-dash-earnings.png" }],
    phoneTop: 600,
    demo: true,
  }),
);
add(
  16,
  "IG",
  1,
  "orders",
  ...P,
  L.step(...P, {
    n: "01",
    theme: "paper",
    bn: "সব অর্ডার এক জায়গায়",
    en: "Confirmed, delivered, cancelled: filter in one tap",
    src: "ui/m-dash-orders.png",
    counter: [1, 3],
    demo: true,
    bnSize: 60,
  }),
);
add(
  16,
  "IG",
  2,
  "analytics",
  ...P,
  L.step(...P, {
    n: "02",
    theme: "softgold",
    bn: "বিক্রির গ্রাফ",
    en: "7 days, 30 days, 90 days, 12 months",
    src: "ui/m-dash-analytics.png",
    counter: [2, 3],
    demo: true,
    bnSize: 60,
  }),
);
add(
  16,
  "IG",
  3,
  "delivery",
  ...P,
  L.checklist(...P, {
    theme: "softgreen",
    counter: [3, 3],
    eyebrow: "আরও যা আছে",
    bn: "তোমার স্টোর,<br>তোমার নিয়ম",
    bnSize: 84,
    tile: 104,
    items: [
      [icon.pin(C.green, 40), "ডেলিভারি জোন ও চার্জ", "Set delivery areas and charges, or pickup"],
      [icon.cash(C.green, 40), "bKash/Nagad যোগ করো", "Accept payments to your own account"],
      [icon.chat(C.green, 40), "অটো-রিপ্লাই", "Greet new buyers automatically"],
      [icon.star(C.green, 40), "রিভিউ আর ফলোয়ার", "Build a reputation over time"],
    ],
    rowSize: 35,
  }),
);
add(
  16,
  "LI",
  1,
  "seller-analytics",
  ...LW,
  L.sideBySide(...LW, {
    theme: "paper",
    eyebrow: "Seller tools",
    en: "Real analytics for the smallest businesses on campus.",
    enSize: 34,
    textW: 440,
    bodyEn: "Sales over time, average order value, repeat buyers and cancellations.",
    bodyEnSize: 19,
    laptop: "ui/d-dash-analytics.png",
    laptopX: 520,
    laptopY: 70,
    laptopW: 620,
    pad: 56,
    demo: true,
    demoPos: "left:56px;bottom:84px",
    bottomPad: 120,
  }),
);
add(
  16,
  "LI",
  2,
  "order-management",
  ...LW,
  L.sideBySide(...LW, {
    theme: "navy",
    eyebrow: "Seller tools",
    en: "Order management that works on a laptop and a phone.",
    enSize: 34,
    textW: 440,
    laptop: "ui/d-dash-orders.png",
    laptopX: 500,
    laptopY: 80,
    laptopW: 560,
    phones: [{ src: "ui/m-dash-orders.png", tilt: 0 }],
    phoneW: 150,
    phoneX: 990,
    phoneY: 210,
    pad: 56,
    demo: true,
    demoPos: "left:56px;bottom:84px",
    bottomPad: 120,
  }),
);

// ============ DAY 17 — Community ============
add(
  17,
  "FB",
  1,
  "tag-a-friend",
  ...P,
  L.statement(...P, {
    theme: "gold",
    eyebrow: "ট্যাগ করো 👇",
    bn: "এমন একজন বন্ধুকে<br>ট্যাগ করো যার<br>একটা স্টোর থাকা উচিত",
    bnSize: 96,
    en: "Tag a friend who should open a store.",
    enSize: 44,
    body: "দারুণ আঁকে? কেক বানায়? সবার গ্যাজেট ঠিক করে দেয়?",
    bodySize: 40,
  }),
);
add(
  17,
  "IG",
  1,
  "hidden-talent",
  ...P,
  (() => {
    const w = P[0],
      h = P[1];
    const chips = [
      ["🎨", "আঁকা"],
      ["🍰", "বেকিং"],
      ["🧵", "হাতের কাজ"],
      ["📸", "ফটোগ্রাফি"],
      ["💻", "গ্যাজেট"],
      ["📚", "নোট"],
    ];
    return L.frame(
      w,
      h,
      "navy",
      `
    <div style="position:absolute;left:84px;right:84px;top:120px;bottom:150px;display:flex;flex-direction:column;justify-content:center">
      ${eyebrow("Campus talent", { color: C.gold })}
      ${bn("তোমার হিডেন<br>ট্যালেন্ট কোনটা?", { size: 100, color: "#fff", extra: "margin-top:20px" })}
      ${en("Comment yours. Save this for later.", { size: 34, color: "rgba(255,255,255,.75)", extra: "margin-top:18px" })}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:50px">
        ${chips.map(([e, t]) => `<div style="display:flex;align-items:center;gap:20px;background:rgba(255,255,255,.08);border-radius:26px;padding:24px 28px"><span style="font-size:52px">${e}</span>${bnb(t, { size: 36, color: "#fff", w: 600 })}</div>`).join("")}
      </div>
    </div>`,
      { bloom: false },
    );
  })(),
);
add(
  17,
  "LI",
  1,
  "feedback-wanted",
  ...LQ,
  L.statement(...LQ, {
    theme: "softgold",
    eyebrow: "We are listening",
    en: "Students, educators and builders: what should a campus marketplace in Bangladesh get right?",
    enSize: 76,
    bodyEn:
      "We are early. Your feedback shapes what we build next. Comments and messages are open.",
    bodyEnSize: 36,
  }),
);

// ============ DAY 18 — Safety tips ============
const TIPS = [
  [
    icon.shield(C.green, 40),
    "স্টোরের ভেরিফাইড ব্যাজ দেখে নাও",
    "Check the verified badge on the store",
  ],
  [
    icon.chat(C.navy, 40),
    "কথাবার্তা CampusCart চ্যাটেই রাখো",
    "Keep conversations in CampusCart chat",
  ],
  [
    icon.cash(C.gold2, 40),
    "অনলাইন পেমেন্ট শুধু স্টোরের দেওয়া নম্বরে",
    "Pay only to the number shown at checkout",
  ],
  [
    icon.pin(C.blue, 40),
    "পিকআপ দিনের বেলা, লোকজনের মাঝে",
    "Meet in daylight, in public campus spots",
  ],
  [icon.flag(C.red, 40), "সমস্যা হলে Report a problem", "Report any issue from the order page"],
];
add(
  18,
  "FB",
  1,
  "safe-shopping-tips",
  ...P,
  L.checklist(...P, {
    theme: "cream",
    eyebrow: "সেভ করে রাখো",
    bn: "নিরাপদে কেনাকাটার ৫ টিপস",
    bnSize: 62,
    en: "5 tips for safe campus shopping",
    enSize: 30,
    items: TIPS,
    rowSize: 29,
    rowGap: 10,
  }),
);
add(
  18,
  "IG",
  1,
  "cover",
  ...P,
  L.statement(...P, {
    theme: "softgreen",
    counter: [1, 4],
    top: `<div style="margin-bottom:40px">${icon.shield(C.green, 170)}</div>`,
    bn: "নিরাপদে কেনার<br>৫টা নিয়ম",
    bnSize: 112,
    en: "5 rules for buying safely. Save this.",
    enSize: 40,
    swipe: true,
  }),
);
add(
  18,
  "IG",
  2,
  "tips-1-2",
  ...P,
  L.checklist(...P, {
    theme: "paper",
    counter: [2, 4],
    eyebrow: "টিপ ১–২",
    bn: "যাচাই করো",
    bnSize: 120,
    en: "Verify first",
    enSize: 44,
    items: TIPS.slice(0, 2),
    rowSize: 44,
    tile: 124,
    rowPad: 46,
  }),
);
add(
  18,
  "IG",
  3,
  "tips-3-4",
  ...P,
  L.checklist(...P, {
    theme: "paper",
    counter: [3, 4],
    eyebrow: "টিপ ৩–৪",
    bn: "সাবধানে লেনদেন",
    bnSize: 120,
    en: "Pay and meet carefully",
    enSize: 44,
    items: TIPS.slice(2, 4),
    rowSize: 44,
    tile: 124,
    rowPad: 46,
  }),
);
add(
  18,
  "IG",
  4,
  "tip-5",
  ...P,
  L.checklist(...P, {
    theme: "softred",
    counter: [4, 4],
    eyebrow: "টিপ ৫",
    bn: "চুপ করে থেকো না",
    bnSize: 120,
    en: "Don't stay silent",
    enSize: 44,
    items: TIPS.slice(4),
    rowSize: 44,
    tile: 124,
    rowPad: 46,
    body: "প্রতিটা অর্ডার পেজে Report a problem বাটন আছে। আমাদের টিম রিভিউ করে।",
    bodySize: 38,
  }),
);
add(
  18,
  "LI",
  1,
  "safety-principles",
  ...LQ,
  L.checklist(...LQ, {
    theme: "paper",
    eyebrow: "Buyer safety",
    en: "Safety guidance we give every CampusCart buyer",
    enSize: 50,
    items: TIPS.map(([i, , e]) => [i, e, ""]),
    rowSize: 30,
    rowGap: 10,
  }),
);

// ============ DAY 19 — The team ============
const TEAM = [
  ["sadman", "Sadman Nahial Nafi", "Founder & Technology Lead"],
  ["jowyreya-2", "Jowyreya Hossain", "UI/UX & Quality Assurance"],
  ["ajmain", "Ajmain Hasan Mahim", "QA & Security Testing"],
  ["farhan", "Farhan Adib", "Operations & Seller Support"],
  ["fatin", "Fatin Istiak Shammo", "Operations & Seller Support"],
];
const person = ([ph, name, role], s = 200, dark = false) => `
  <div style="display:flex;flex-direction:column;align-items:center;text-align:center;width:${s * 1.45}px">
    <img src="../public/team/${ph}.webp" style="width:${s}px;height:${s}px;border-radius:50%;object-fit:cover;box-shadow:0 0 0 6px ${C.gold}">
    <div style="font:700 ${s * 0.14}px/1.2 Inter;color:${dark ? "#fff" : C.navy};margin-top:${s * 0.12}px">${name}</div>
    <div style="font:500 ${s * 0.105}px/1.3 Inter;color:${dark ? "rgba(255,255,255,.7)" : C.muted};margin-top:6px">${role}</div>
  </div>`;
const teamGrid = (w, h, theme, head, s) => {
  const dark = L.T(theme).dark;
  return L.frame(
    w,
    h,
    theme,
    `
    <div style="position:absolute;left:70px;right:70px;top:90px;bottom:140px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center">
      ${head}
      <div style="display:flex;justify-content:center;gap:${s * 0.25}px;margin-top:${s * 0.35}px">${TEAM.slice(
        0,
        2,
      )
        .map((p) => person(p, s, dark))
        .join("")}</div>
      <div style="display:flex;justify-content:center;gap:${s * 0.25}px;margin-top:${s * 0.3}px">${TEAM.slice(
        2,
      )
        .map((p) => person(p, s * 0.82, dark))
        .join("")}</div>
    </div>`,
    { bloom: false },
  );
};
add(
  19,
  "FB",
  1,
  "meet-the-team",
  ...P,
  teamGrid(
    ...P,
    "cream",
    `${eyebrow("পেছনের মানুষগুলো")}${bn("CampusCart টিমের সাথে পরিচিত হও", { size: 58, extra: "margin-top:16px" })}${en("Meet the people building CampusCart", { size: 28, extra: "margin-top:10px" })}`,
    210,
  ),
);
add(
  19,
  "IG",
  1,
  "founder",
  ...P,
  (() => {
    const w = P[0],
      h = P[1];
    return L.frame(
      w,
      h,
      "navy",
      `
    <div style="position:absolute;left:0;right:0;top:150px;display:flex;flex-direction:column;align-items:center;text-align:center">
      ${eyebrow("Meet the team", { color: C.gold })}
      <img src="../public/team/sadman.webp" style="width:380px;height:380px;border-radius:50%;object-fit:cover;margin-top:50px;box-shadow:0 0 0 10px ${C.gold}">
      <div style="font:800 56px/1.1 'Bricolage Grotesque';color:#fff;margin-top:50px">Sadman Nahial Nafi</div>
      <div style="font:500 30px/1.3 Inter;color:rgba(255,255,255,.75);margin-top:12px">Founder & Technology Lead</div>
      ${bnb("প্রোডাক্ট, ডেভেলপমেন্ট, সিকিউরিটি আর ডেপ্লয়মেন্ট", { size: 30, color: C.gold, w: 600, extra: "margin-top:26px" })}
    </div>`,
      { counter: [1, 2], bloom: false },
    );
  })(),
);
add(
  19,
  "IG",
  2,
  "the-team",
  ...P,
  (() => {
    const w = P[0],
      h = P[1];
    return L.frame(
      w,
      h,
      "cream",
      `
    <div style="position:absolute;left:60px;right:60px;top:120px;bottom:140px;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center">
      ${eyebrow("The team")}${bn("ডিজাইন, টেস্টিং, সেলার সাপোর্ট", { size: 56, extra: "margin-top:16px" })}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:50px 40px;margin-top:60px">${TEAM.slice(
        1,
      )
        .map((p) => person(p, 220))
        .join("")}</div>
    </div>`,
      { counter: [2, 2], bloom: false },
    );
  })(),
);
add(
  19,
  "LI",
  1,
  "team",
  ...LQ,
  teamGrid(
    ...LQ,
    "paper",
    `${eyebrow("The team")}${enh("The people building CampusCart", { size: 58, extra: "margin-top:16px" })}`,
    230,
  ),
);
add(
  19,
  "LI",
  2,
  "how-we-build",
  ...LQ,
  L.checklist(...LQ, {
    theme: "navy",
    eyebrow: "How we build",
    en: "Principles behind the product",
    enSize: 58,
    items: [
      [
        icon.shield(C.gold, 38),
        "Rules enforced on the server",
        "Prices, order splitting and permissions are never left to the UI",
      ],
      [
        icon.check(C.gold, 38),
        "Automated testing",
        "API tests and end-to-end browser tests run before every release",
      ],
      [
        icon.flag(C.gold, 38),
        "Privacy by default",
        "Student IDs are visible only to their owner and admins",
      ],
      [
        icon.chat(C.gold, 38),
        "Human moderation",
        "Stores are approved and reports are reviewed by people",
      ],
    ],
    rowSize: 30,
  }),
);

// ============ DAY 20 — Join ============
add(
  20,
  "FB",
  1,
  "start-today",
  ...P,
  L.textPhones(...P, {
    theme: "navy",
    eyebrow: "DIU, তোমার জন্য তৈরি",
    bn: "আজই শুরু করো",
    bnSize: 104,
    en: "Shop, sell, or just look around.",
    enSize: 36,
    pills: ["🛍️ কেনাকাটা", "🏪 স্টোর খোলো", "♻️ Pre-Owned", "🩸 Blood", "🏠 BashaLagbe"],
    phones: [
      { src: "ui/m-home.png", tilt: -4 },
      { src: "ui/m-dash.png", tilt: 4 },
    ],
    phoneTop: 680,
    demo: true,
  }),
);
add(
  20,
  "IG",
  1,
  "for-buyers",
  ...P,
  L.textPhones(...P, {
    theme: "softgold",
    counter: [1, 3],
    eyebrow: "কিনতে চাও?",
    bn: "স্টুডেন্ট স্টোর ঘুরে দেখো",
    bnSize: 74,
    en: "Browse student stores today.",
    enSize: 32,
    phones: [{ src: "ui/m-stores.png" }],
    phoneTop: 560,
    demo: true,
  }),
);
add(
  20,
  "IG",
  2,
  "for-sellers",
  ...P,
  L.textPhones(...P, {
    theme: "navy",
    counter: [2, 3],
    eyebrow: "বিক্রি করতে চাও?",
    bn: "নিজের স্টোর খোলো",
    bnSize: 80,
    en: "Open your store. January has no platform fee.",
    enSize: 30,
    phones: [{ src: "ui/m-dash.png" }],
    phoneTop: 560,
    demo: true,
  }),
);
add(
  20,
  "IG",
  3,
  "link-in-bio",
  ...P,
  L.statement(...P, {
    theme: "cream",
    counter: [3, 3],
    align: "center",
    top: `<div style="margin-bottom:50px">${mark(220)}</div>`,
    bn: "লিংক বায়োতে",
    bnSize: 110,
    en: "campuscart.com.bd",
    enSize: 52,
    body: "পোস্টটা সেভ করো, বন্ধুকে পাঠাও।",
    bodySize: 34,
  }),
);
add(
  20,
  "LI",
  1,
  "thank-you",
  ...LW,
  L.sideBySide(...LW, {
    theme: "navy",
    eyebrow: "Live at DIU",
    en: "CampusCart is open. Explore it, share it, tell us what to build next.",
    enSize: 32,
    textW: 470,
    bodyEn: "campuscart.com.bd",
    bodyEnSize: 24,
    laptop: "ui/d-home.png",
    laptopX: 520,
    laptopY: 90,
    laptopW: 560,
    phones: [{ src: "ui/m-products.png", tilt: 0 }],
    phoneW: 150,
    phoneX: 1000,
    phoneY: 210,
    pad: 56,
    bottomPad: 120,
    demo: true,
    demoPos: "left:56px;bottom:84px",
  }),
);

module.exports = out;
