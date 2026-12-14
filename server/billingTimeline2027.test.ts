/**
 * The 2027 seller billing timeline, with the clock moved from December 2026 to April
 * 2027 (only `Date` is faked; isolated test database, no real payments):
 * - December 2026 and January 2027 are free: no invoice, payment, reminder, overdue
 *   or suspension, ever.
 * - February 2027 is calculated during February (estimate only, never payable).
 * - On 1 March 2027 each eligible store gets exactly one February invoice, payable
 *   1–10 March; the usual overdue and suspension rules apply from 11 March.
 * - Featured promotions are sold as usual in January and February.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";
import { randomUUID } from "node:crypto";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";
const CRON_SECRET = "cron-secret-for-tests-123";

/** A Dhaka wall-clock time as a UTC Date (Dhaka = UTC+6). */
const dhaka = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(Date.UTC(y, m - 1, d, h - 6, min));

describe.skipIf(!MONGO)(
  "2027 billing timeline: free January, February calculated, paid in March",
  () => {
    let client: MongoClient;
    let app: import("express").Express;
    let db: typeof import("./lib/db");
    let billing: typeof import("./lib/billing");
    let types: typeof import("../shared/types");
    const dbName = `cc_timeline_${Date.now()}`;

    beforeAll(async () => {
      process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
      process.env["ADMIN_EMAILS"] = "admin@diu.edu.bd";
      process.env["CRON_SECRET"] = CRON_SECRET;
      delete process.env["GMAIL_CLIENT_ID"];
      process.env["MONGODB_URI"] ??= MONGO;
      client = new MongoClient(MONGO!);
      await client.connect();
      db = await import("./lib/db");
      db.setDbForTests(client, dbName);
      billing = await import("./lib/billing");
      types = await import("../shared/types");
      const { createApp } = await import("./app");
      app = createApp();
    });

    afterAll(async () => {
      vi.useRealTimers();
      await client.db(dbName).dropDatabase();
      await client.close();
    });

    type Agent = ReturnType<typeof request.agent>;
    const post = (a: Agent, url: string, body?: object) =>
      a
        .post(url)
        .set("origin", ORIGIN)
        .send(body ?? {});

    const PASSWORD = "password123";
    async function signUp(email: string, name: string) {
      const a = request.agent(app);
      const r = await post(a, "/api/auth/sign-up/email", {
        email,
        password: PASSWORD,
        confirmPassword: PASSWORD,
        name,
        phone: "01700000000",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return a;
    }
    async function signIn(email: string) {
      const a = request.agent(app);
      const r = await post(a, "/api/auth/sign-in/email", { email, password: PASSWORD });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      return a;
    }

    /** Move the clock (Date only) and let the billing sweep run again. */
    function at(d: Date) {
      vi.useFakeTimers({ toFake: ["Date"], now: d });
      billing.resetSweepThrottle();
    }

    async function openStore(a: Agent, name: string): Promise<string> {
      const uid = (await a.get("/api/me")).body.id as string;
      let r = await post(a, "/api/seller/account", {
        university_slug: "diu",
        full_name: `${name} Owner`,
        phone: "01711111111",
        department: "CSE",
        batch: "60",
        student_id: "221-15-0001",
        student_id_image: `campuscart/student-id/${uid}/card`,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      r = await post(a, "/api/seller/store", {
        name,
        description: "Things students need on campus",
        category: "Electronics",
        contact_number: "01711111111",
      });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.id as string;
    }

    async function order(
      storeId: string,
      subtotal: number,
      status: "delivered" | "cancelled" | "confirmed",
      when: Date,
      extra: { refunded_amount?: number; shipping_fee?: number } = {},
    ) {
      const store = (await db.col.stores().findOne({ _id: storeId }))!;
      await db.col.orders().insertOne({
        _id: randomUUID(),
        buyer_id: "buyer",
        store_id: storeId,
        seller_id: store.seller_id,
        seller_user_id: store.user_id,
        university_slug: "diu",
        customer_name: "Buyer",
        customer_phone: "01700000000",
        delivery_address: "Hall 1",
        note: "",
        subtotal,
        shipping_fee: extra.shipping_fee ?? 0,
        total: subtotal + (extra.shipping_fee ?? 0),
        status,
        delivered_at: status === "delivered" ? when : null,
        refunded_amount: extra.refunded_amount ?? null,
        items: [],
        created_at: when,
        updated_at: when,
      });
    }

    const month = (a: Agent, key: string) => a.get(`/api/seller/payments/month?month=${key}`);
    const outstanding = (a: Agent) => a.get("/api/seller/payments/outstanding");
    const monthly = (a: Agent, key: string) => a.get(`/api/admin/payments/monthly?month=${key}`);
    const cron = () =>
      request(app).get("/api/cron/billing").set("authorization", `Bearer ${CRON_SECRET}`);
    const pay = (a: Agent, invoiceId: string, trx: string) =>
      post(a, "/api/seller/payments", {
        type: "platform_fee",
        invoice_id: invoiceId,
        method: "bkash",
        sender_phone: "01712345678",
        trx_id: trx,
        amount: 1, // ignored by the server
        confirmed: true,
      });
    const invoices = () => db.col.invoices().find({}).toArray();
    const feeNotes = () => db.col.notifications().countDocuments({ kind: "platform_fee" });
    const storeStatus = async (id: string) => (await db.col.stores().findOne({ _id: id }))!.status;

    const EMAIL = {
      admin: "admin@diu.edu.bd",
      x: "x@diu.edu.bd", // sells every month; pays February on time
      y: "y@diu.edu.bd", // ৳1,000 in February; pays late
      m: "m@diu.edu.bd", // opens mid-February
      p: "p@diu.edu.bd", // never approved, never sells
    };
    const store: Record<string, string> = {};
    const productsX: string[] = [];

    it("setup: stores opened in December 2026 (one mid-February, one never approved)", async () => {
      const admin = await signUp(EMAIL.admin, "Admin");
      await client
        .db(dbName)
        .collection("user")
        .updateOne({ email: EMAIL.admin }, { $set: { emailVerified: true } });
      for (const k of ["x", "y", "m", "p"] as const) {
        const s = await signUp(EMAIL[k], `Seller ${k.toUpperCase()}`);
        store[k] = await openStore(s, `Store ${k.toUpperCase()}`);
        if (k !== "p")
          expect(
            (await post(admin, `/api/admin/stores/${store[k]}/status`, { status: "approved" }))
              .status,
          ).toBe(200);
        if (k === "x")
          for (let i = 0; i < 3; i++) {
            const r = await post(s, "/api/seller/products", {
              name: `X item ${i}`,
              category: "Electronics",
              price: 100,
              condition: "new",
            });
            expect(r.status, JSON.stringify(r.body)).toBe(201);
            productsX.push(r.body.id as string);
          }
        await db.col
          .stores()
          .updateOne(
            { _id: store[k] },
            { $set: { created_at: k === "m" ? dhaka(2027, 2, 15) : dhaka(2026, 12, 1) } },
          );
      }
      expect(
        (
          await admin.put("/api/admin/payments/config").set("origin", ORIGIN).send({
            bkash_number: "01811111111",
            nagad_number: "01922222222",
            bkash_enabled: true,
            nagad_enabled: true,
          })
        ).status,
      ).toBe(200);

      const x = store["x"]!;
      await order(x, 5000, "delivered", dhaka(2026, 12, 20)); // launch month: free
      await order(x, 8000, "delivered", dhaka(2027, 1, 15)); // January: free
      await order(x, 1000, "delivered", dhaka(2027, 1, 31, 23, 59)); // last free minute
      await order(x, 2000, "delivered", dhaka(2027, 2, 1, 0, 0)); // first billed minute
      await order(x, 6000, "delivered", dhaka(2027, 2, 14), { shipping_fee: 120 }); // delivery excluded
      await order(x, 3000, "delivered", dhaka(2027, 2, 20), { refunded_amount: 1000 }); // counts 2,000
      await order(x, 9000, "cancelled", dhaka(2027, 2, 21)); // never counts
      await order(x, 4000, "confirmed", dhaka(2027, 2, 22)); // not delivered
      await order(x, 500, "delivered", dhaka(2027, 3, 2)); // March, not February
      await order(store["y"]!, 7000, "delivered", dhaka(2027, 1, 10)); // January: free
      await order(store["y"]!, 1000, "delivered", dhaka(2027, 2, 5));
      await order(store["m"]!, 9999, "delivered", dhaka(2027, 2, 10)); // before M opened
      await order(store["m"]!, 4000, "delivered", dhaka(2027, 2, 20));
    });

    it("the schedule constants: February 2027 starts billing; December and January are free", () => {
      expect(types.BILLING_START_MONTH).toBe("2027-02");
      expect(types.FREE_MONTHS).toEqual(["2026-12", "2027-01"]);
      for (const k of ["2026-11", "2026-12", "2027-01"]) expect(types.isFeeFreeMonth(k)).toBe(true);
      for (const k of ["2027-02", "2027-03", "2028-01"])
        expect(types.isFeeFreeMonth(k)).toBe(false);
      expect(billing.billingPeriod(dhaka(2026, 12, 1), "2027-01")).toBeNull();
      const feb = billing.billingPeriod(dhaka(2026, 12, 1), "2027-02")!;
      expect(feb.start.toISOString()).toBe(dhaka(2027, 2, 1).toISOString());
      expect(feb.end.toISOString()).toBe(dhaka(2027, 3, 1).toISOString());
      expect(billing.dueAt("2027-02").toISOString()).toBe(dhaka(2027, 3, 11).toISOString());
      expect(billing.deadlineLabel("2027-02")).toBe("10 Mar 2027");
    });

    it("January 2027: free — no invoice, no fee, nothing payable (Jan 20)", async () => {
      at(dhaka(2027, 1, 20, 12));
      const x = await signIn(EMAIL.x);
      expect((await cron()).status).toBe(200);
      let r = await month(x, "2027-01");
      expect(r.body).toMatchObject({ month: "2027-01", status: "no_fee", payable: false, fee: 0 });
      expect(r.body.message).toMatch(/জানুয়ারি মাসে Platform Fee সম্পূর্ণ ফ্রি।/);
      r = await month(x, "2026-12");
      expect(r.body).toMatchObject({ status: "no_fee", payable: false, fee: 0 });
      expect(r.body.message).toMatch(/free launch month/);
      const view = (await x.get("/api/seller/payments")).body;
      expect(view.billing_starts).toBe("2027-02");
      expect(view.current_month).toMatchObject({
        month: "2027-01",
        billable: false,
        estimated_fee: 0,
      });
      expect((await outstanding(x)).body).toEqual({ fees: [], total: 0 });
      // Even called directly, a free month is never invoiced.
      const doc = (await db.col.stores().findOne({ _id: store["x"] }))!;
      expect(await billing.invoiceStoreMonth(doc, "2027-01")).toBeNull();
      expect(await billing.invoiceStoreMonth(doc, "2026-12")).toBeNull();
      // An admin's manual "Run billing check" can't bill January either.
      const admin = await signIn(EMAIL.admin);
      expect((await post(admin, "/api/admin/payments/run-billing")).status).toBe(200);
      expect(await invoices()).toEqual([]);
      expect(await feeNotes()).toBe(0);
    });

    it("promotions stay on sale in January and February (Starter ৳39, Business ৳249)", async () => {
      for (const [when, pkg, price, trx] of [
        [dhaka(2027, 1, 22, 12), "starter", 39, "PROMOJAN1"],
        [dhaka(2027, 2, 10, 12), "business", 249, "PROMOFEB1"],
      ] as const) {
        at(when);
        const x = await signIn(EMAIL.x);
        let r = await post(x, "/api/seller/promotions", {
          package_id: pkg,
          product_ids: productsX.slice(0, 2),
        });
        expect(r.status, JSON.stringify(r.body)).toBe(201);
        expect(r.body).toMatchObject({ price });
        r = await post(x, "/api/seller/payments", {
          type: "promotion",
          promotion_id: r.body.id,
          method: "nagad",
          sender_phone: "01312345678",
          trx_id: trx,
          amount: price,
          confirmed: true,
        });
        expect(r.status, JSON.stringify(r.body)).toBe(201);
        expect(r.body).toMatchObject({ status: "pending_verification", expected_amount: price });
      }
      expect(await invoices()).toEqual([]); // promotions never create platform-fee bills
    });

    it("every day of February: calculated only — no invoice, reminder, overdue or suspension", async () => {
      for (let d = 1; d <= 28; d++) {
        for (const [h, min] of [
          [0, 5],
          [23, 59],
        ] as const) {
          const now = dhaka(2027, 2, d, h, min);
          at(now);
          await billing.runBillingSweep(now, { force: true });
          expect(await billing.markOverdue(now)).toBe(0);
        }
      }
      at(dhaka(2027, 2, 1, 0, 5)); // the cron's first February run
      expect((await cron()).status).toBe(200);
      const admin = await signIn(EMAIL.admin);
      expect((await post(admin, "/api/admin/payments/run-billing")).status).toBe(200);
      expect(await invoices()).toEqual([]);
      expect(await db.col.billingRuns().countDocuments({})).toBe(0);
      expect(await feeNotes()).toBe(0);
      for (const k of ["x", "y", "m"]) expect(await storeStatus(store[k]!)).toBe("approved");
    });

    it("February's running estimate is shown, labelled, and can't be paid (Feb 20)", async () => {
      at(dhaka(2027, 2, 20, 12));
      const x = await signIn(EMAIL.x);
      const admin = await signIn(EMAIL.admin);
      let r = await month(x, "2027-02");
      expect(r.body).toMatchObject({
        month: "2027-02",
        status: "upcoming",
        payable: false,
        invoice: null,
        eligible_sales: 10000, // 2,000 + 6,000 + (3,000 − 1,000); no delivery, cancelled or confirmed
        fee: 500,
        due_at: dhaka(2027, 3, 11).toISOString(),
      });
      expect(r.body.message).toBe(
        "ফেব্রুয়ারি মাসের বিক্রির ওপর Platform Fee হিসাব করা হচ্ছে। ইনভয়েস মার্চ মাসে তৈরি হবে।",
      );
      const view = (await x.get("/api/seller/payments")).body;
      expect(view.current_month).toMatchObject({
        month: "2027-02",
        billable: true,
        sales: 10000,
        estimated_fee: 500,
      });
      // January is still free, with its sales visible.
      r = await month(x, "2027-01");
      expect(r.body).toMatchObject({ status: "no_fee", fee: 0, eligible_sales: 9000 });
      expect((await outstanding(x)).body).toEqual({ fees: [], total: 0 });
      // No bill exists to pay; a made-up invoice id is refused.
      expect((await pay(x, randomUUID(), "FAKEFEB1")).status).toBeGreaterThanOrEqual(400);
      expect(await db.col.paymentSubmissions().countDocuments({ type: "platform_fee" })).toBe(0);
      // Admins see February as upcoming with the live estimate, nothing generated yet.
      r = await monthly(admin, "2027-02");
      expect(r.body).toMatchObject({ month: "2027-02", closed: false });
      expect(r.body.summary).toMatchObject({
        fees_generated: 0,
        unpaid_count: 0,
        overdue_count: 0,
      });
      expect(
        r.body.rows.find((row: { store_id: string }) => row.store_id === store["x"]),
      ).toMatchObject({ status: "upcoming", fee: 500 });
      r = await monthly(admin, "2027-01");
      expect(
        r.body.rows.every(
          (row: { status: string; fee: number }) => row.status === "no_fee" && row.fee === 0,
        ),
      ).toBe(true);
      expect(await invoices()).toEqual([]);
    });

    it("1 March 2027: exactly one February invoice per eligible store, however often it runs", async () => {
      const now = dhaka(2027, 3, 1, 0, 5);
      at(now);
      const x = await signIn(EMAIL.x);
      const y = await signIn(EMAIL.y);
      // The cron, forced sweeps and seller page visits all at once, then again.
      const results = await Promise.all([
        cron(),
        billing.runBillingSweep(now, { force: true }),
        billing.runBillingSweep(now, { force: true }),
        billing.generateInvoices(now),
        month(x, "2027-02"),
        month(y, "2027-02"),
        x.get("/api/seller/payments"),
      ]);
      expect((results[0] as { status: number }).status).toBe(200);
      expect((await cron()).status).toBe(200);
      expect(await billing.generateInvoices(dhaka(2027, 3, 2))).toBe(0);

      const list = await invoices();
      expect(list.map((i) => i.billing_month).sort()).toEqual(["2027-02", "2027-02", "2027-02"]);
      const by = (k: string) => list.find((i) => i.store_id === store[k])!;
      expect(by("x")).toMatchObject({
        eligible_sales: 10000,
        order_count: 3,
        commission_percent: 5,
        fee: 500,
        status: "pending",
        overdue: false,
      });
      expect(by("x").period_start.toISOString()).toBe(dhaka(2027, 2, 1).toISOString());
      expect(by("x").due_at.toISOString()).toBe(dhaka(2027, 3, 11).toISOString());
      expect(by("y")).toMatchObject({ eligible_sales: 1000, fee: 50 }); // January's ৳7,000 is free
      // M opened 15 Feb: only sales from then on count.
      expect(by("m")).toMatchObject({ eligible_sales: 4000, fee: 200 });
      expect(by("m").period_start.toISOString()).toBe(dhaka(2027, 2, 15).toISOString());
      expect(list.some((i) => i.store_id === store["p"])).toBe(false); // never approved, no sales
      expect((await db.col.billingRuns().find({}).toArray()).map((r) => r._id)).toEqual([
        "invoices:2027-02",
      ]);

      // One reminder per bill, labelled February 2027, due 10 March.
      expect(await feeNotes()).toBe(3);
      const note = await db.col
        .notifications()
        .findOne({ kind: "platform_fee", user_id: (await x.get("/api/me")).body.id });
      expect(note).toMatchObject({ title: "Platform fee for February 2027" });
      expect(note!.body).toMatch(/৳500 .*Please pay by 10 Mar 2027/);

      const r = await month(x, "2027-02");
      expect(r.body).toMatchObject({ status: "due", payable: true, fee: 500 });
      expect((await outstanding(x)).body).toMatchObject({ total: 500 });
      expect((await outstanding(x)).body.fees.map((f: { month: string }) => f.month)).toEqual([
        "2027-02",
      ]);
    });

    it("X pays February's bill once; a second payment is refused", async () => {
      at(dhaka(2027, 3, 5, 12));
      const x = await signIn(EMAIL.x);
      const admin = await signIn(EMAIL.admin);
      const inv = (await month(x, "2027-02")).body.invoice.id;
      let r = await pay(x, inv, "PAYX0001");
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(r.body).toMatchObject({ status: "pending_verification", submitted_amount: 500 });
      expect((await pay(x, inv, "PAYX0002")).status).toBe(409);
      r = await post(admin, `/api/admin/payments/submissions/${r.body.id}/confirm`, {
        verified_amount: 500,
      });
      expect(r.status, JSON.stringify(r.body)).toBe(200);
      expect((await month(x, "2027-02")).body).toMatchObject({ status: "paid", payable: false });
      expect((await pay(x, inv, "PAYX0003")).status).toBe(409);
    });

    it("overdue from 11 March 00:00 Dhaka, not on the 10th; paying re-publishes", async () => {
      expect(await billing.markOverdue(dhaka(2027, 3, 10, 23, 59))).toBe(0);
      expect(await billing.markOverdue(dhaka(2027, 3, 11, 0, 0))).toBe(2); // Y and M
      expect(await billing.markOverdue(dhaka(2027, 3, 12))).toBe(0); // idempotent
      expect(await storeStatus(store["x"]!)).toBe("approved"); // paid on time
      expect(await storeStatus(store["y"]!)).toBe("suspended");
      expect(await storeStatus(store["m"]!)).toBe("suspended");

      at(dhaka(2027, 3, 12, 12));
      const y = await signIn(EMAIL.y);
      const admin = await signIn(EMAIL.admin);
      const r0 = await month(y, "2027-02");
      expect(r0.body).toMatchObject({ status: "overdue", payable: true, fee: 50 });
      expect(r0.body.message).toMatch(/deadline \(10 Mar 2027\) has passed/);
      const r = await pay(y, r0.body.invoice.id, "PAYY0001");
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      expect(
        (
          await post(admin, `/api/admin/payments/submissions/${r.body.id}/confirm`, {
            verified_amount: 50,
          })
        ).status,
      ).toBe(200);
      expect(await storeStatus(store["y"]!)).toBe("approved");
      expect(await storeStatus(store["m"]!)).toBe("suspended");
    });

    it("a January bill, even if one existed, never becomes overdue or suspends a store", async () => {
      // Simulates a stray record (e.g. restored from an old backup) in the test database.
      const x = (await db.col.stores().findOne({ _id: store["x"] }))!;
      const stray = randomUUID();
      await db.col.invoices().insertOne({
        _id: stray,
        store_id: x._id,
        seller_id: x.seller_id,
        seller_user_id: x.user_id,
        billing_month: "2027-01",
        period_start: dhaka(2027, 1, 1),
        period_end: dhaka(2027, 2, 1),
        eligible_sales: 9000,
        order_count: 2,
        commission_percent: 5,
        fee: 450,
        due_at: dhaka(2027, 2, 11),
        status: "pending",
        overdue: false,
        paid_amount: null,
        paid_at: null,
        payment_submission_id: null,
        verified_by: null,
        created_at: dhaka(2027, 2, 1),
        updated_at: dhaka(2027, 2, 1),
      });
      try {
        expect(await billing.markOverdue(dhaka(2027, 3, 20))).toBe(0);
        expect((await db.col.invoices().findOne({ _id: stray }))!.overdue).toBe(false);
        expect(await storeStatus(store["x"]!)).toBe("approved");
      } finally {
        await db.col.invoices().deleteOne({ _id: stray });
      }
    });

    it("store creation records the Platform Fee acknowledgement time (server clock)", async () => {
      at(dhaka(2027, 1, 25, 10));
      const q = await signUp("q@diu.edu.bd", "Seller Q");
      const uid = (await q.get("/api/me")).body.id as string;
      expect(
        (
          await post(q, "/api/seller/account", {
            university_slug: "diu",
            full_name: "Q Owner",
            phone: "01711111111",
            department: "CSE",
            batch: "60",
            student_id: "221-15-0002",
            student_id_image: `campuscart/student-id/${uid}/card`,
          })
        ).status,
      ).toBe(201);
      const body = {
        name: "Store Q",
        description: "Things students need on campus",
        category: "Electronics",
        contact_number: "01711111111",
      };
      // Only `true` is accepted; the time is the server's, never the browser's.
      expect(
        (await post(q, "/api/seller/store", { ...body, platform_fee_ack: false })).status,
      ).toBe(400);
      expect((await post(q, "/api/seller/store", { ...body, platform_fee_ack: true })).status).toBe(
        201,
      );
      expect((await post(q, "/api/seller/store", { ...body, platform_fee_ack: true })).status).toBe(
        409,
      );
      const stores = await db.col.stores().find({ user_id: uid }).toArray();
      expect(stores).toHaveLength(1);
      expect(stores[0]!.platform_fee_acknowledged_at?.toISOString()).toBe(
        dhaka(2027, 1, 25, 10).toISOString(),
      );
    });

    it("billing pages are admin-only: sellers and moderators get 403", async () => {
      const admin = await signIn(EMAIL.admin);
      const mod = await signUp("mod@gmail.com", "Mod Person");
      let r = await post(admin, "/api/admin/roles", { email: "mod@gmail.com", role: "moderator" });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      const x = await signIn(EMAIL.x);
      for (const who of [mod, x]) {
        expect((await monthly(who, "2027-02")).status).toBe(403);
        expect((await who.get(`/api/admin/payments/stores/${store["x"]}`)).status).toBe(403);
        expect((await post(who, "/api/admin/payments/run-billing")).status).toBe(403);
      }
      r = await monthly(admin, "2027-02");
      expect(r.status).toBe(200);
    });

    it("1 April 2027: March is invoiced; January never is, February isn't duplicated", async () => {
      const now = dhaka(2027, 4, 1, 0, 5);
      at(now);
      expect((await cron()).status).toBe(200);
      await billing.runBillingSweep(now, { force: true });
      const list = await invoices();
      const count = (k: string) => list.filter((i) => i.billing_month === k).length;
      expect(count("2026-12")).toBe(0);
      expect(count("2027-01")).toBe(0);
      expect(count("2027-02")).toBe(3);
      // March: X sold ৳500 (fee ৳25); Y and M sold nothing → ৳0 "not due" records.
      expect(
        list.find((i) => i.billing_month === "2027-03" && i.store_id === store["x"]),
      ).toMatchObject({ fee: 25, status: "pending" });
      expect(
        list.find((i) => i.billing_month === "2027-03" && i.store_id === store["y"]),
      ).toMatchObject({ fee: 0, status: "not_due" });
      expect(
        (await db.col.billingRuns().find({}).sort({ _id: 1 }).toArray()).map((r) => r._id),
      ).toEqual(["invoices:2027-02", "invoices:2027-03"]);
      // Y sold nothing in March: the no-sales message, nothing to pay.
      const y = await signIn(EMAIL.y);
      const r = await month(y, "2027-03");
      expect(r.body).toMatchObject({ status: "no_fee", payable: false, fee: 0 });
      expect(r.body.message).toBe("এই মাসে কোনো বিক্রি হয়নি, তাই কোনো Platform Fee নেই।");
      // Seller and admin views agree on February (the admin table reads the same bills).
      const admin = await signIn(EMAIL.admin);
      const feb = (await monthly(admin, "2027-02")).body;
      for (const k of ["x", "y", "m"]) {
        const row = feb.rows.find((x: { store_id: string }) => x.store_id === store[k]);
        const mine = (await month(await signIn(EMAIL[k as "x" | "y" | "m"]), "2027-02")).body;
        expect(row.fee).toBe(mine.fee);
        expect(row.eligible_sales).toBe(mine.eligible_sales);
      }
      expect(feb.summary.fees_generated).toBe(750); // 500 + 50 + 200
    });
  },
);
