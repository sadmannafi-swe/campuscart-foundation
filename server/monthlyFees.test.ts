/**
 * Monthly platform fee billing, end to end with the clock moved through 2027 (only
 * `Date` is faked): month selection (Upcoming / Due / Paid / Overdue / No fee /
 * Pending verification), "pay next month only", the dashboard's outstanding fees
 * (popup), admin monthly tracking with filters and totals, overdue suspension and
 * restoring only stores suspended for unpaid fees.
 * Run with TEST_MONGODB_URI=mongodb://127.0.0.1:27017/?replicaSet=rs0 — skipped otherwise.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { MongoClient } from "mongodb";
import { randomUUID } from "node:crypto";

const MONGO = process.env["TEST_MONGODB_URI"];
const ORIGIN = "http://localhost:5173";
const CANT_PAY =
  "You cannot pay this month's platform fee yet. Payment will be available next month.";

/** A Dhaka wall-clock time as a UTC Date (Dhaka = UTC+6). */
const dhaka = (y: number, m: number, d: number, h = 0, min = 0) =>
  new Date(Date.UTC(y, m - 1, d, h - 6, min));

describe.skipIf(!MONGO)("Monthly platform fee billing", () => {
  let client: MongoClient;
  let app: import("express").Express;
  let db: typeof import("./lib/db");
  let billing: typeof import("./lib/billing");
  const dbName = `cc_fee_${Date.now()}`;

  beforeAll(async () => {
    process.env["CLOUDINARY_URL"] = "cloudinary://key:secret@testcloud";
    process.env["ADMIN_EMAILS"] = "admin@diu.edu.bd";
    process.env["CRON_SECRET"] = "cron-secret-for-tests-123";
    delete process.env["GMAIL_CLIENT_ID"];
    process.env["MONGODB_URI"] ??= MONGO;
    client = new MongoClient(MONGO!);
    await client.connect();
    db = await import("./lib/db");
    db.setDbForTests(client, dbName);
    billing = await import("./lib/billing");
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
  /** A fresh session at the (faked) current time. */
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

  const EMAIL = {
    admin: "admin@diu.edu.bd",
    a: "a@diu.edu.bd", // ৳10,000 in Feb (fee ৳500), ৳2,000 in Mar (৳100)
    b: "b@diu.edu.bd", // no sales at all
    c: "c@diu.edu.bd", // ৳3,000 in Feb, pays late; its payment waits for verification
    d: "d@diu.edu.bd", // ৳1,000 in Feb; unpublished by an admin by hand
    e: "e@diu.edu.bd", // ৳4,000 in Feb + ৳6,000 in Mar, pays nothing until April
  };
  const store: Record<string, string> = {};

  it("setup: admin, payment numbers, five approved stores and real orders", async () => {
    const admin = await signUp(EMAIL.admin, "Admin");
    await client
      .db(dbName)
      .collection("user")
      .updateOne({ email: EMAIL.admin }, { $set: { emailVerified: true } });
    for (const k of ["a", "b", "c", "d", "e"] as const) {
      const s = await signUp(EMAIL[k], `Seller ${k.toUpperCase()}`);
      store[k] = await openStore(s, `Store ${k.toUpperCase()}`);
      expect(
        (await post(admin, `/api/admin/stores/${store[k]}/status`, { status: "approved" })).status,
      ).toBe(200);
      await db.col
        .stores()
        .updateOne({ _id: store[k] }, { $set: { created_at: dhaka(2027, 1, 1) } });
    }
    const r = await admin.put("/api/admin/payments/config").set("origin", ORIGIN).send({
      bkash_number: "01811111111",
      nagad_number: "01922222222",
      bkash_enabled: true,
      nagad_enabled: true,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);

    await order(store["a"]!, 5000, "delivered", dhaka(2027, 1, 20)); // free launch month
    await order(store["a"]!, 6000, "delivered", dhaka(2027, 2, 5), { shipping_fee: 120 });
    await order(store["a"]!, 4500, "delivered", dhaka(2027, 2, 25), { refunded_amount: 500 });
    await order(store["a"]!, 8000, "cancelled", dhaka(2027, 2, 26)); // never counts
    await order(store["a"]!, 3000, "confirmed", dhaka(2027, 2, 27)); // not delivered
    await order(store["a"]!, 2000, "delivered", dhaka(2027, 3, 14));
    await order(store["c"]!, 3000, "delivered", dhaka(2027, 2, 9));
    await order(store["d"]!, 1000, "delivered", dhaka(2027, 2, 12));
    await order(store["e"]!, 4000, "delivered", dhaka(2027, 2, 18));
    await order(store["e"]!, 6000, "delivered", dhaka(2027, 3, 18));
  });

  it("3. the running month is never payable; January 2027 is free (Feb 20, 2027)", async () => {
    at(dhaka(2027, 2, 20, 12));
    const a = await signIn(EMAIL.a);
    let r = await month(a, "2027-02");
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({
      month: "2027-02",
      status: "upcoming",
      payable: false,
      invoice: null,
      eligible_sales: 10000, // estimate so far
      fee: 500,
    });
    // February 2027 is the first fee month: calculated now, payable 1–10 March.
    expect(r.body.message).toBe(
      "ফেব্রুয়ারি মাসের বিক্রির ওপর Platform Fee হিসাব করা হচ্ছে। ইনভয়েস মার্চ মাসে তৈরি হবে।",
    );
    r = await month(a, "2027-01");
    expect(r.body).toMatchObject({
      status: "no_fee",
      payable: false,
      fee: 0,
      eligible_sales: 5000,
    });
    expect(r.body.message).toMatch(/জানুয়ারি মাসে Platform Fee সম্পূর্ণ ফ্রি।/);
    r = await month(a, "2027-04");
    expect(r.body).toMatchObject({ status: "upcoming", payable: false });
    expect(r.body.message).toMatch(/hasn't started/);
    expect((await outstanding(a)).body).toEqual({ fees: [], total: 0 });
    expect(await db.col.invoices().countDocuments({})).toBe(0);
    expect((await month(a, "2027-13")).status).toBe(400);
  });

  let invA = "";
  it("1 & 4. February's fee becomes payable on March 1 with the right amount and deadline", async () => {
    at(dhaka(2027, 3, 1, 0, 10));
    const a = await signIn(EMAIL.a);
    const r = await month(a, "2027-02");
    expect(r.body).toMatchObject({
      status: "due",
      payable: true,
      eligible_sales: 10000, // 6,000 + (4,500 − 500); delivery, cancelled, unconfirmed excluded
      fee: 500,
      commission_percent: 5,
      payable_from: dhaka(2027, 3, 1).toISOString(),
      due_at: dhaka(2027, 3, 11).toISOString(), // the whole of Mar 10 (Dhaka)
      message: null,
    });
    invA = r.body.invoice.id;
    // 2. March is still running → not payable
    expect((await month(a, "2027-03")).body).toMatchObject({ status: "upcoming", payable: false });
    // one bill per seller and month, however often the job runs
    expect(await billing.generateInvoices(new Date())).toBe(0);
    expect(
      await db.col.invoices().countDocuments({ store_id: store["a"], billing_month: "2027-02" }),
    ).toBe(1);
  });

  it("5. a month without sales shows No fee and offers no payment", async () => {
    const b = await signIn(EMAIL.b);
    const r = await month(b, "2027-02");
    expect(r.body).toMatchObject({ status: "no_fee", payable: false, fee: 0, eligible_sales: 0 });
    expect(r.body.message).toBe("এই মাসে কোনো বিক্রি হয়নি, তাই কোনো Platform Fee নেই।");
    expect((await outstanding(b)).body.fees).toEqual([]);
  });

  it("8 & 9. an unpaid fee shows on the dashboard, pointing at its bill", async () => {
    const a = await signIn(EMAIL.a);
    const r = await outstanding(a);
    expect(r.body.fees).toHaveLength(1);
    expect(r.body.fees[0]).toMatchObject({
      month: "2027-02",
      fee: 500,
      eligible_sales: 10000,
      status: "due",
      payable: true,
    });
    expect(r.body.fees[0].invoice.id).toBe(invA);
    expect(r.body.total).toBe(500);
  });

  it("7. a pending payment is not paid; 6. a verified one is Paid and can't be paid twice", async () => {
    at(dhaka(2027, 3, 3, 10));
    const a = await signIn(EMAIL.a);
    const admin = await signIn(EMAIL.admin);
    let r = await pay(a, invA, "PAYA0001");
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ status: "pending_verification", submitted_amount: 500 });
    const subId = r.body.id;
    r = await month(a, "2027-02");
    expect(r.body).toMatchObject({ status: "pending_verification", payable: false });
    expect(r.body.submission).toMatchObject({ trx_id: "PAYA0001", status: "pending_verification" });
    expect((await outstanding(a)).body.fees).toEqual([]); // no popup while it's being checked
    expect((await pay(a, invA, "PAYA0002")).status).toBe(409);
    expect(
      (await monthly(admin, "2027-02")).body.rows.find(
        (x: { store_id: string }) => x.store_id === store["a"],
      ),
    ).toMatchObject({ status: "pending_verification", paid_at: null });

    // only an admin can approve
    expect(
      (await post(a, `/api/admin/payments/submissions/${subId}/confirm`, { verified_amount: 500 }))
        .status,
    ).toBe(403);
    r = await post(admin, `/api/admin/payments/submissions/${subId}/confirm`, {
      verified_amount: 500,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    r = await month(a, "2027-02");
    expect(r.body).toMatchObject({ status: "paid", payable: false });
    expect(r.body.invoice.paid_at).toBeTruthy();
    expect(r.body.submission).toMatchObject({ trx_id: "PAYA0001", status: "confirmed" });
    expect((await pay(a, invA, "PAYA0003")).status).toBe(409); // never twice
    expect((await outstanding(a)).body.fees).toEqual([]); // 10. popup gone
  });

  it("a rejected payment leaves the bill unpaid and the seller can pay again", async () => {
    const c = await signIn(EMAIL.c);
    const admin = await signIn(EMAIL.admin);
    const inv = (await month(c, "2027-02")).body.invoice.id;
    let r = await pay(c, inv, "PAYC0001");
    expect(r.status).toBe(201);
    r = await post(admin, `/api/admin/payments/submissions/${r.body.id}/reject`, {
      reason: "TrxID not found in the bKash statement",
    });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    r = await month(c, "2027-02");
    expect(r.body).toMatchObject({ status: "due", payable: true });
    expect(r.body.submission).toMatchObject({ status: "rejected" });
    expect((await outstanding(c)).body.fees).toHaveLength(1);
  });

  it("11. admin: monthly table, filters' statuses and totals (Mar 5)", async () => {
    at(dhaka(2027, 3, 5, 12));
    const admin = await signIn(EMAIL.admin);
    const c = await signIn(EMAIL.c);
    const inv = (await month(c, "2027-02")).body.invoice.id;
    expect((await pay(c, inv, "PAYC0002")).status).toBe(201); // waits for verification
    // D is unpublished by an admin for another reason
    expect(
      (await post(admin, `/api/admin/stores/${store["d"]}/status`, { status: "suspended" })).status,
    ).toBe(200);

    expect((await monthly(c, "2027-02")).status).toBe(403);
    const r = await monthly(admin, "2027-02");
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const by = Object.fromEntries(
      r.body.rows.map((x: { store_id: string; status: string }) => [x.store_id, x]),
    );
    expect(by[store["a"]!]).toMatchObject({ status: "paid", fee: 500, eligible_sales: 10000 });
    expect(by[store["a"]!].submission).toMatchObject({ method: "bkash", trx_id: "PAYA0001" });
    expect(by[store["b"]!]).toMatchObject({ status: "no_fee", fee: 0 });
    expect(by[store["c"]!]).toMatchObject({ status: "pending_verification", fee: 150 });
    expect(by[store["c"]!].submission).toMatchObject({ trx_id: "PAYC0002" });
    expect(by[store["d"]!]).toMatchObject({ status: "due", fee: 50 });
    expect(by[store["e"]!]).toMatchObject({ status: "due", fee: 200 });
    expect(r.body).toMatchObject({ month: "2027-02", closed: true });
    expect(r.body.summary).toEqual({
      sellers_with_sales: 4,
      fees_generated: 900, // 500 + 150 + 50 + 200
      fees_collected: 500,
      paid_count: 1,
      fees_unpaid: 250,
      unpaid_count: 2,
      fees_pending: 150,
      pending_count: 1,
      overdue_count: 0,
      no_fee_count: 1,
    });
    // the running month: estimates only, nothing payable
    const feb = await monthly(admin, "2027-03");
    expect(feb.body.closed).toBe(false);
    expect(feb.body.rows.every((x: { status: string }) => x.status === "upcoming")).toBe(true);
    expect(feb.body.summary.fees_generated).toBe(0);
  });

  it("12. after the deadline unpaid stores are suspended but keep their dashboard and payments", async () => {
    at(dhaka(2027, 3, 11, 0, 10));
    const e = await signIn(EMAIL.e);
    let r = await month(e, "2027-02"); // runs the billing sweep
    expect(r.body).toMatchObject({ status: "overdue", payable: true });
    expect(r.body.message).toMatch(/deadline \(10 Mar 2027\) has passed/);
    const storeE = await db.col.stores().findOne({ _id: store["e"] });
    expect(storeE).toMatchObject({ status: "suspended" });
    expect(storeE!.fee_suspension).toMatchObject({ previous_status: "approved" });
    expect((await e.get("/api/seller/payments")).status).toBe(200); // still reachable
    expect((await outstanding(e)).body.fees[0]).toMatchObject({
      month: "2027-02",
      status: "overdue",
    });
    // D was already unpublished by an admin: not taken over by the fee suspension
    const storeD = await db.col.stores().findOne({ _id: store["d"] });
    expect(storeD!.status).toBe("suspended");
    expect(storeD!.fee_suspension).toBeUndefined();
    const audit = await db.col
      .paymentAudit()
      .findOne({ store_id: store["e"], action: "auto_suspend_unpaid_fee" });
    expect(audit).toBeTruthy();
    const admin = await signIn(EMAIL.admin);
    r = await monthly(admin, "2027-02");
    expect(r.body.summary.overdue_count).toBe(2); // D and E
  });

  it("2. several unpaid months: the oldest comes first (April 1)", async () => {
    at(dhaka(2027, 4, 1, 9));
    const e = await signIn(EMAIL.e);
    const r = await outstanding(e);
    expect(r.body.fees.map((f: { month: string }) => f.month)).toEqual(["2027-02", "2027-03"]);
    expect(r.body.fees.map((f: { fee: number }) => f.fee)).toEqual([200, 300]);
    expect(r.body.total).toBe(500);
    // March's fee is payable from April 1
    expect((await month(e, "2027-03")).body).toMatchObject({
      status: "due",
      payable: true,
      fee: 300,
    });
    // Any later running month keeps the usual "not yet" message.
    expect((await month(e, "2027-04")).body).toMatchObject({
      status: "upcoming",
      payable: false,
      message: CANT_PAY,
    });
  });

  it("13. verifying payment re-publishes only stores suspended for unpaid fees", async () => {
    const admin = await signIn(EMAIL.admin);
    const e = await signIn(EMAIL.e);
    const d = await signIn(EMAIL.d);
    // E pays both months; the store comes back only when nothing overdue is left
    for (const [key, trx] of [
      ["2027-02", "PAYE0001"],
      ["2027-03", "PAYE0002"],
    ] as const) {
      const inv = (await month(e, key)).body.invoice.id;
      const s = await pay(e, inv, trx);
      expect(s.status, JSON.stringify(s.body)).toBe(201);
      const ok = await post(admin, `/api/admin/payments/submissions/${s.body.id}/confirm`, {
        verified_amount: s.body.expected_amount,
      });
      expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    }
    expect((await db.col.stores().findOne({ _id: store["e"] }))!.status).toBe("approved");
    expect(
      await db.col
        .paymentAudit()
        .findOne({ store_id: store["e"], action: "auto_republish_fee_paid" }),
    ).toBeTruthy();
    // D pays too, but stays unpublished: an admin hid it for another reason
    const inv = (await month(d, "2027-02")).body.invoice.id;
    const s = await pay(d, inv, "PAYD0001");
    await post(admin, `/api/admin/payments/submissions/${s.body.id}/confirm`, {
      verified_amount: 50,
    });
    expect((await month(d, "2027-02")).body.status).toBe("paid");
    expect((await db.col.stores().findOne({ _id: store["d"] }))!.status).toBe("suspended");
  });
});
