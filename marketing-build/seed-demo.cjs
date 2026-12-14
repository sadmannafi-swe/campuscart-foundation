// Seeds the LOCAL throwaway database cc_marketing_demo with fictional marketing data.
// Refuses anything but localhost. Never run against production.
const { request } = require("playwright");
const { MongoClient } = require("mongodb");
const { randomUUID } = require("crypto");

const URI = "mongodb://127.0.0.1:27017/?replicaSet=rs0";
const DB = "cc_marketing_demo";
const BASE = "http://localhost:4173";
const CLOUD = "mkcloud";
const PW = "Demo-Password-2026";
if (!/^mongodb:\/\/127\.0\.0\.1/.test(URI)) throw new Error("local only");

const img = (kind, uid, name) =>
  `https://res.cloudinary.com/${CLOUD}/image/upload/v1/campuscart/${kind}/${uid}/${name}.png`;

async function ok(p) {
  const r = await p;
  if (!r.ok()) throw new Error(`${r.url()} -> ${r.status()} ${await r.text()}`);
  return r;
}
async function signUp(email, name) {
  const ctx = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  await ok(
    ctx.post("/api/auth/sign-up/email", {
      data: { email, password: PW, confirmPassword: PW, name, phone: "01700000000" },
    }),
  );
  const me = await (await ok(ctx.get("/api/me"))).json();
  return { ctx, id: me.id, email, name };
}

const STORES = [
  {
    key: "canvas",
    owner: "Rafi Ahmed",
    name: "Rafi's Canvas",
    category: "Campus Fashion",
    desc: "হাতে আঁকা কাস্টম টি-শার্ট। প্রতিটা ডিজাইন অর্ডার অনুযায়ী হাতে আঁকা। (Sample Store)",
    products: [
      ["হ্যান্ডপেইন্টেড টি-শার্ট — ফুলের ডিজাইন", "fashion", 850, 1000, "tee-daffodil"],
      ["রিকশা আর্ট টি-শার্ট", "fashion", 790, null, "tee-rickshaw"],
      ["নাইট স্কাই টি-শার্ট", "fashion", 820, null, "tee-night"],
      ["নাম লেখা কাস্টম টি-শার্ট", "fashion", 900, null, "tee-name"],
      ["Class of 27 Hoodie", "fashion", 1450, 1650, "hoodie"],
    ],
  },
  {
    key: "gadget",
    owner: "Arif Hossain",
    name: "Gadget Garage",
    category: "Electronics",
    desc: "Student-friendly gadgets: headphones, keyboards, calculators. (Sample Store)",
    products: [
      ["Over-ear Wireless Headphones", "electronics", 2350, 2800, "headphones"],
      ["Compact Mechanical Keyboard", "electronics", 3200, null, "keyboard"],
      ["Wireless Earbuds", "electronics", 1850, 2200, "earbuds"],
      ["Scientific Calculator", "electronics", 1450, null, "calculator"],
    ],
  },
  {
    key: "boi",
    owner: "Sakib Rahman",
    name: "Boi Bazar Corner",
    category: "Textbooks & Notes",
    desc: "সেমিস্টারের বই আর নোট, স্টুডেন্ট বাজেটে। (Sample Store)",
    products: [
      ["CSE Semester Textbook Set", "textbooks", 1200, 1600, "books"],
      ["Notebook & Pen Study Kit", "stationery", 380, null, "stationery"],
    ],
  },
  {
    key: "dorm",
    owner: "Mim Akter",
    name: "Desk & Dorm",
    category: "Hostel Essentials",
    desc: "হল আর মেসের দরকারি জিনিস — ল্যাম্প, ব্যাগ, বোতল। (Sample Store)",
    products: [
      ["LED Study Desk Lamp", "hostel", 650, 790, "lamp"],
      ["Everyday Campus Backpack", "fashion", 1550, null, "backpack"],
      ["Steel Water Bottle 750ml", "hostel", 450, null, "bottle"],
    ],
  },
  {
    key: "craft",
    owner: "Nusrat Jahan",
    name: "Nooli Crafts",
    category: "Campus Fashion",
    desc: "হাতে বানানো গয়না আর টোট ব্যাগ। (Sample Store)",
    products: [
      ["হাতে বানানো ঝুমকা", "fashion", 350, 420, "earrings"],
      ["ক্যাম্পাস জীবন টোট ব্যাগ", "fashion", 420, null, "tote"],
    ],
  },
  {
    key: "bake",
    owner: "Tasnim Ara",
    name: "Tasnim's Bake House",
    category: "Food & Snacks",
    desc: "ঘরে বানানো কেক আর ডেজার্ট, অর্ডারে। (Sample Store)",
    products: [["চকলেট চেরি কেক (১ পাউন্ড)", "food", 650, null, "cake"]],
  },
];

(async () => {
  const client = new MongoClient(URI);
  await client.connect();
  const db = client.db(DB);
  await db.dropDatabase();

  const admin = await signUp("admin@demo.invalid", "Demo Admin");
  await db.collection("user").updateOne({ email: admin.email }, { $set: { emailVerified: true } });

  const out = { stores: {}, products: {}, users: {} };
  let sid = 1001;
  for (const s of STORES) {
    const u = await signUp(`${s.key}@demo.invalid`, s.owner);
    out.users[s.key] = u.id;
    await ok(
      u.ctx.post("/api/seller/account", {
        data: {
          university_slug: "diu",
          full_name: s.owner,
          phone: "01700000000",
          department: "CSE",
          batch: "Batch 61",
          student_id: `231-15-${sid++}`,
          student_id_image: `campuscart/student-id/${u.id}/card`,
        },
      }),
    );
    const st = await (
      await ok(
        u.ctx.post("/api/seller/store", {
          data: {
            name: s.name,
            description: s.desc,
            category: s.category,
            contact_number: "01700000000",
            platform_fee_ack: true,
          },
        }),
      )
    ).json();
    out.stores[s.key] = st.id;
    await u.ctx.post("/api/seller/store/setup-prompt");
    await ok(admin.ctx.post(`/api/admin/stores/${st.id}/status`, { data: { status: "approved" } }));
    for (const [name, category, price, was, art] of s.products) {
      const r = await (
        await ok(
          u.ctx.post("/api/seller/products", {
            data: {
              name,
              category,
              price,
              ...(was ? { original_price: was } : {}),
              condition: "new",
              stock: 12,
              description: `${name}. Sample product for an illustrative CampusCart demo.`,
              images: [img("product", u.id, art)],
            },
          }),
        )
      ).json();
      out.products[art] = { id: r.id, store: s.key, price, name };
    }
    s.user = u;
  }

  // Buyers + orders (direct inserts: local demo DB only) so the seller dashboard has numbers.
  const buyers = [];
  for (const [e, n] of [
    ["nadia", "Nadia Islam"],
    ["tanvir", "Tanvir Hasan"],
    ["sumaiya", "Sumaiya Khan"],
    ["rakib", "Rakib Uddin"],
  ])
    buyers.push(await signUp(`${e}@demo.invalid`, n));
  const canvas = STORES[0];
  const seller = await db.collection("sellers").findOne({ user_id: canvas.user.id });
  const now = Date.now();
  const orderPlan = [
    ["tee-daffodil", 0, "confirmed", 2],
    ["tee-rickshaw", 1, "confirmed", 5],
    ["hoodie", 2, "delivered", 30],
    ["tee-night", 3, "delivered", 52],
    ["tee-name", 0, "delivered", 80],
    ["tee-daffodil", 2, "delivered", 120],
    ["tee-rickshaw", 1, "delivered", 160],
    ["hoodie", 3, "delivered", 200],
  ];
  for (const [art, bi, status, hAgo] of orderPlan) {
    const p = out.products[art];
    const at = new Date(now - hAgo * 3600e3);
    await db.collection("orders").insertOne({
      _id: randomUUID(),
      buyer_id: buyers[bi].id,
      store_id: out.stores.canvas,
      seller_id: seller._id,
      seller_user_id: canvas.user.id,
      university_slug: "diu",
      customer_name: buyers[bi].name,
      customer_phone: "01700000000",
      delivery_address: "DIU Campus",
      note: "",
      subtotal: p.price,
      shipping_fee: 0,
      total: p.price,
      fulfillment: {
        method: "pickup",
        zone_key: null,
        zone_name: null,
        hall: null,
        charge: 0,
        free: true,
      },
      status,
      delivered_at: status === "delivered" ? at : null,
      items: [
        {
          id: randomUUID(),
          product_id: p.id,
          product_name: p.name,
          product_image: img("product", canvas.user.id, art),
          unit_price: p.price,
          quantity: 1,
          line_total: p.price,
        },
      ],
      created_at: at,
      updated_at: at,
    });
  }

  // Pre-Owned (fictional students)
  const po = [
    [
      "sabbir",
      "Sabbir Alam",
      [
        [
          "Casio Scientific Calculator",
          "Electronics",
          900,
          "negotiable",
          1450,
          "good",
          "calculator",
          "DIU Campus",
        ],
        [
          "Gaming Headphones, barely used",
          "Electronics",
          1500,
          "fixed",
          2600,
          "like-new",
          "headphones",
          "Ashulia",
        ],
      ],
    ],
    [
      "farzana",
      "Farzana Yasmin",
      [
        [
          "2nd Semester Book Bundle",
          "Textbooks & Notes",
          700,
          "negotiable",
          1500,
          "good",
          "books",
          "DIU Campus",
        ],
        [
          "Desk Lamp (works perfectly)",
          "Hostel Essentials",
          350,
          "fixed",
          650,
          "good",
          "lamp",
          "Hall area",
        ],
      ],
    ],
    [
      "imran",
      "Imran Kabir",
      [
        [
          "Laptop for coding, 8GB RAM",
          "Electronics",
          32000,
          "negotiable",
          null,
          "good",
          "laptop",
          "Ashulia",
        ],
        [
          "Backpack, used one semester",
          "Campus Fashion",
          800,
          "fixed",
          1550,
          "like-new",
          "backpack",
          "DIU Campus",
        ],
      ],
    ],
  ];
  for (const [k, n, items] of po) {
    const u = await signUp(`${k}@demo.invalid`, n);
    out.users[k] = u.id;
    for (const [
      title,
      category,
      price,
      price_type,
      original_price,
      condition,
      art,
      location,
    ] of items) {
      await ok(
        u.ctx.post("/api/preowned", {
          data: {
            university_slug: "diu",
            title,
            category,
            price,
            price_type,
            original_price,
            condition,
            location,
            description: `${title}. Illustrative Pre-Owned listing for a CampusCart demo.`,
            images: [img("preowned", u.id, art)],
          },
        }),
      );
    }
    if (k === "sabbir") {
      await ok(
        u.ctx
          .put("/api/blood/donors/me", {
            data: {
              university_slug: "diu",
              name: n,
              blood_group: "O+",
              department: "CSE",
              batch: "61",
              location: "Ashulia",
              contact_preference: "messages",
              availability: "available",
            },
          })
          .catch((e) => e),
      );
    }
  }

  // Blood donors + one request (illustrative; contact stays in CampusCart messages)
  for (const [k, n, g, dept] of [
    ["lamia", "Lamia Chowdhury", "B+", "BBA"],
    ["hasib", "Hasib Mahmud", "A+", "EEE"],
    ["joya", "Joya Saha", "AB-", "Pharmacy"],
  ]) {
    const u = await signUp(`${k}@demo.invalid`, n);
    const r = await u.ctx.put("/api/blood/donors/me", {
      data: {
        university_slug: "diu",
        name: n,
        blood_group: g,
        department: dept,
        batch: "60",
        location: "Ashulia",
        contact_preference: "messages",
        availability: "available",
      },
    });
    if (!r.ok()) console.log("donor", r.status(), await r.text());
  }
  {
    const u = await signUp("request@demo.invalid", "Shuvo Das");
    const d = new Date(now + 2 * 86400e3).toISOString().slice(0, 10);
    const r = await u.ctx.post("/api/blood/requests", {
      data: {
        university_slug: "diu",
        patient_name: null,
        blood_group: "O-",
        hospital_name: "Sample Hospital",
        hospital_location: "Savar, Dhaka",
        needed_on: d,
        donors_needed: 1,
        contact_preference: "messages",
        description: "Illustrative request for a CampusCart demo.",
      },
    });
    if (!r.ok()) console.log("request", r.status(), await r.text());
  }

  // BashaLagbe
  {
    const u = await signUp("basha@demo.invalid", "Mahfuz Karim");
    const from = new Date(now + 10 * 86400e3).toISOString().slice(0, 10);
    const fac = (o) => ({
      attached_bathroom: true,
      bathroom_type: "private",
      balcony: true,
      kitchen: true,
      kitchen_type: "shared",
      furnished: true,
      electricity: true,
      water: true,
      wifi: true,
      gas: true,
      other: "",
      rules: "",
      ...o,
    });
    const listings = [
      {
        title: "Single room near campus, furnished",
        type: "single_room",
        rent: 5500,
        advance: 5500,
        area: "Ashulia",
        art: "room",
        facilities: fac({}),
        roommate: null,
      },
      {
        title: "Roommate needed — shared room, 1 seat",
        type: "shared_room",
        rent: 3200,
        advance: 3200,
        area: "Khagan",
        art: "room2",
        facilities: fac({ attached_bathroom: false, bathroom_type: null, balcony: false }),
        roommate: {
          available_seats: 1,
          current_roommates: 1,
          preferred_type: "Student",
          gender_preference: "Male",
          department_preference: "Any",
          requirements: "Quiet, non-smoker",
        },
      },
    ];
    for (const l of listings) {
      const r = await u.ctx.post("/api/basha", {
        data: {
          university_slug: "diu",
          title: l.title,
          type: l.type,
          rent: l.rent,
          advance: l.advance,
          available_from: from,
          area: l.area,
          address: `${l.area}, Savar, Dhaka`,
          address_public: false,
          map_url: null,
          images: [img("basha", u.id, l.art)],
          description: `${l.title}. Illustrative BashaLagbe listing for a CampusCart demo.`,
          facilities: l.facilities,
          roommate: l.roommate,
        },
      });
      if (!r.ok()) console.log("basha", r.status(), await r.text());
    }
  }

  require("fs").writeFileSync(__dirname + "/demo-ids.json", JSON.stringify(out, null, 1));
  console.log("seeded", Object.keys(out.products).length, "products");
  await client.close();
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
