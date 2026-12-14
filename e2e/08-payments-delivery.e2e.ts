import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { ACCOUNTS, BASE, PASSWORD } from "./env";
import { expect, signIn, test } from "./fixtures";

/** A signed-in API client of its own (separate cookies from the page). */
async function client(email: string): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await ctx.post("/api/auth/sign-in/email", { data: { email, password: PASSWORD } });
  expect(r.ok(), `sign in ${email}`).toBe(true);
  return ctx;
}

async function ok(res: Promise<import("@playwright/test").APIResponse>) {
  const r = await res;
  expect(r.ok(), `${r.url()} → ${r.status()} ${await r.text()}`).toBe(true);
  return r.json();
}

test.describe("seller delivery settings", () => {
  test("hall, other areas and pickup are saved from the delivery page and charged at checkout", async ({
    page,
  }) => {
    await signIn(page, ACCOUNTS.seller.email);
    await page.goto("/sell/dashboard/delivery");
    await expect(page.getByRole("heading", { name: "Hall delivery" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Other areas" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Pickup" })).toBeVisible();
    await expect(page.getByTestId("delivery-not-set")).toBeVisible();

    // Nothing is silently free: saving with empty charges lists what's missing.
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Please fix" })).toContainText(
      "Dattapara",
    );

    // Halls: one shared ৳20, RASG - 1 with its own ৳40, YKSG - 3 not served.
    await page.getByRole("checkbox", { name: "Deliver to YKSG - 3" }).click();
    await page.getByRole("radio", { name: /One charge for all halls/ }).check();
    await page.getByLabel("Delivery charge for all halls (taka)").fill("20");
    await page.getByLabel("Charge for RASG - 1").selectOption("own");
    await page.getByLabel("Delivery charge for RASG - 1 (taka)").fill("40");
    await expect(page.getByLabel("Charge for YKSG - 3")).toHaveCount(0);

    // Areas: Dattapara ৳30, Changaon free, the rest off; Others needs a note.
    await page.getByLabel("Delivery charge for Dattapara — দত্তপাড়া (taka)").fill("30");
    await page.getByRole("button", { name: "Free delivery to Changaon — চাঁনগাঁও" }).click();
    for (const area of [
      "Model Town — মডেল টাউন",
      "Khagan — খাগান",
      "Akrain — আকরাইন",
      "Paragram — পাড়াগ্রাম",
      "Torque Fashion — টর্ক ফ্যাশন",
    ])
      await page.getByRole("switch", { name: `Deliver to ${area}` }).click();
    await page.getByLabel("Delivery charge for Others — অন্যান্য (taka)").fill("60");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Please fix" })).toContainText(
      "“Others” covers",
    );
    await page.getByTestId("others-note").fill("Ashulia bazar area");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Delivery settings saved")).toBeVisible();

    // Saved and shown again after a reload.
    await page.reload();
    await expect(page.getByTestId("delivery-not-set")).toHaveCount(0);
    await expect(page.getByLabel("Delivery charge for RASG - 1 (taka)")).toHaveValue("40");
    await expect(page.getByTestId("others-note")).toHaveValue("Ashulia bazar area");
    await expect(
      page.getByRole("button", { name: "Free delivery to Changaon — চাঁনগাঁও" }),
    ).toHaveAttribute("aria-pressed", "true");

    // The store setup page links here instead of holding its own editor.
    await page.goto("/sell/dashboard/store");
    await expect(page.getByRole("link", { name: "Open delivery settings" })).toBeVisible();

    // Checkout (API): the server charges what the seller set, whatever the client says.
    const buyer = await client(ACCOUNTS.buyer.email);
    const seller = await client(ACCOUNTS.seller.email);
    const [product] = (await ok(seller.get("/api/seller/products"))) as { id: string }[];
    const place = (body: object) =>
      buyer.post("/api/orders", {
        data: {
          university: "diu",
          name: ACCOUNTS.buyer.name,
          phone: "01712345678",
          items: [{ product_id: product!.id, quantity: 1 }],
          ...body,
        },
      });
    const opts = (await ok(
      buyer.post("/api/orders/payment-options", { data: { product_ids: [product!.id] } }),
    )) as { delivery: { zones: { key: string; note?: string }[] } }[];
    const zones = opts[0]!.delivery.zones;
    expect(zones.map((z) => z.key)).toEqual(["hall", "dattapara", "changaon", "others"]);
    expect(zones.find((z) => z.key === "others")?.note).toBe("Ashulia bazar area");
    // A zone the seller turned off is refused.
    expect(
      (await place({ fulfillment: "delivery", zone: "khagan", address: "Road 1" })).status(),
    ).toBe(400);
    expect((await place({ fulfillment: "delivery", zone: "hall", hall: "yksg_3" })).status()).toBe(
      400,
    );
    const r = await place({
      fulfillment: "delivery",
      zone: "hall",
      hall: "rasg_1",
      shipping_fee: 0,
      total: 1,
    });
    expect(r.status(), await r.text()).toBe(201);
    const { ids } = (await r.json()) as { ids: string[] };
    const orders = (await ok(buyer.get("/api/orders"))) as {
      id: string;
      shipping_fee: number;
      fulfillment: { charge?: number; rule?: string };
    }[];
    const placed = orders.find((o) => o.id === ids[0])!;
    expect(placed.shipping_fee).toBe(40);
    expect(placed.fulfillment).toMatchObject({ charge: 40, rule: "hall" });
    // Cancel it so later tests start clean.
    await ok(buyer.post(`/api/orders/${ids[0]}/cancel`));
    await Promise.all([buyer.dispose(), seller.dispose()]);
  });
});

test.describe("payment verification", () => {
  let first: string, second: string;

  test.beforeAll(async () => {
    const seller = await client(ACCOUNTS.seller.email);
    const buyer = await client(ACCOUNTS.buyer.email);
    await ok(
      seller.patch("/api/seller/store", {
        data: { payment_methods: { bkash: { account_type: "personal", number: "01883240000" } } },
      }),
    );
    const [product] = (await ok(seller.get("/api/seller/products"))) as {
      id: string;
      store_id: string;
    }[];
    await ok(
      seller.patch(`/api/seller/products/${product!.id}`, { data: { online_payment: true } }),
    );
    const pay = async (trx: string) => {
      const r = (await ok(
        buyer.post("/api/orders", {
          data: {
            university: "diu",
            name: ACCOUNTS.buyer.name,
            phone: "01712345678",
            items: [{ product_id: product!.id, quantity: 1 }],
            fulfillment: "pickup",
            payment_method: "bkash",
            payer_number: "01712345678",
            trx_ids: { [product!.store_id]: trx },
          },
        }),
      )) as { ids: string[] };
      return r.ids[0]!;
    };
    first = await pay("E2EVERIFY01");
    second = await pay("E2EREJECT02");
    await Promise.all([seller.dispose(), buyer.dispose()]);
  });

  test("the seller verifies one payment and rejects another with a reason", async ({ page }) => {
    await signIn(page, ACCOUNTS.seller.email);
    await page.goto("/sell/dashboard/payment-verification");
    await expect(page.getByTestId("count-pending_verification")).toHaveText("2");
    const cards = page.getByTestId("payment-card");
    await expect(cards).toHaveCount(2);
    await expect(cards.filter({ hasText: "E2EVERIFY01" })).toContainText("bKash");

    // Verify: details, no screenshot message, then a confirmation step.
    await cards.filter({ hasText: "E2EVERIFY01" }).click();
    const details = page.getByRole("dialog");
    await expect(details.getByTestId("detail-trx")).toContainText("E2EVERIFY01");
    await expect(details.getByTestId("no-proof")).toBeVisible();
    await details.getByRole("button", { name: "Verify payment" }).click();
    const confirm = page.getByRole("dialog", { name: "Verify this payment?" });
    await expect(confirm.getByRole("button", { name: "Yes, verify" })).toBeDisabled();
    await confirm.locator("#verify-confirm").click();
    await confirm.getByRole("button", { name: "Yes, verify" }).click();
    await expect(page.getByText(/Payment verified/).first()).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByTestId("count-pending_verification")).toHaveText("1");
    await expect(page.getByTestId("count-verified")).toHaveText("1");

    // Reject: a reason is required.
    await cards.filter({ hasText: "E2EREJECT02" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Reject payment" }).click();
    const reject = page.getByRole("dialog", { name: "Reject this payment?" });
    await reject.getByRole("button", { name: "Reject payment" }).click();
    await expect(reject.getByRole("alert")).toBeVisible();
    await reject.locator("#reject-reason").fill("No payment with this TrxID arrived");
    await reject.getByRole("button", { name: "Reject payment" }).click();
    await expect(page.getByText(/Payment rejected/).first()).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByTestId("count-pending_verification")).toHaveText("0");

    await page.getByRole("tab", { name: /Rejected/ }).click();
    await expect(page.getByTestId("count-rejected")).toHaveText("1");
    await expect(page.getByTestId("payment-card")).toContainText("E2EREJECT02");
    await page.getByRole("tab", { name: /Verified/ }).click();
    await expect(page.getByTestId("payment-card")).toContainText("E2EVERIFY01");
  });

  test("the buyer sees the decision and the rejection reason", async ({ page }) => {
    await signIn(page, ACCOUNTS.buyer.email);
    const buyer = await client(ACCOUNTS.buyer.email);
    const orders = (await ok(buyer.get("/api/orders"))) as {
      id: string;
      payment?: { status: string; rejection_reason?: string | null };
    }[];
    expect(orders.find((o) => o.id === first)?.payment?.status).toBe("verified");
    expect(orders.find((o) => o.id === second)?.payment).toMatchObject({
      status: "rejected",
      rejection_reason: "No payment with this TrxID arrived",
    });
    const notes = (await ok(buyer.get("/api/notifications"))) as { title: string }[];
    const titles = notes.map((n) => n.title);
    expect(titles).toEqual(expect.arrayContaining(["Payment verified", "Payment not accepted"]));
    await buyer.dispose();

    await page.goto("/orders");
    await expect(page.getByTestId("payment-rejection").first()).toContainText(
      "No payment with this TrxID arrived",
    );
  });

  test("an admin sees every payment record, searches by TrxID and adds a review note", async ({
    page,
  }) => {
    await signIn(page, ACCOUNTS.admin.email);
    await page.goto("/ccadmingo/order-payments");
    await page.getByRole("tab", { name: /Verified/ }).click();
    await expect(page.getByTestId("payment-card").filter({ hasText: "E2EVERIFY01" })).toBeVisible();
    await page.getByRole("tab", { name: /Rejected/ }).click();
    await page.locator("#op-search").fill("E2EREJECT02");
    await page.getByRole("button", { name: "Search payments" }).click();
    const card = page.getByTestId("payment-card");
    await expect(card).toHaveCount(1);
    await card.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("No payment with this TrxID arrived");
    await dialog.locator("#review-note").fill("Checked with the seller");
    await dialog.getByRole("button", { name: "Save note" }).click();
    await expect(dialog.getByLabel("Verification history")).toContainText(
      "Checked with the seller",
    );
  });
});

test("the delivery, payment verification and order payment pages fit a 360-px phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const fits = async (url: string, ready: string) => {
    await page.goto(url);
    await expect(page.getByText(ready).first()).toBeVisible();
    const [scroll, width] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      window.innerWidth,
    ]);
    expect(scroll, url).toBeLessThanOrEqual(width);
  };
  await signIn(page, ACCOUNTS.seller.email);
  await fits("/sell/dashboard/delivery", "Hall delivery");
  await fits("/sell/dashboard/payment-verification", "Pending Verification");
  await page.context().clearCookies();
  await signIn(page, ACCOUNTS.admin.email);
  await fits("/ccadmingo/order-payments", "Pending Verification");
});
