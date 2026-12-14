import { ACCOUNTS, PRODUCT, STORE } from "./env";
import { expect, signIn, test } from "./fixtures";

const PIXEL_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

test.describe("seller", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, ACCOUNTS.seller.email);
  });

  test("sees the buyer's order and marks it delivered", async ({ page }) => {
    await page.goto("/sell/dashboard/orders");
    const order = page.locator("[id^=order-]").filter({ hasText: PRODUCT.name }).first();
    await expect(order).toBeVisible();
    // The store has no delivery areas yet, so the buyer chose pickup: the seller sees it.
    await expect(order).toContainText("Pickup · Knowledge Tower, AB4 Building");
    await expect(order).toContainText("Nadia Buyer");

    await order.getByRole("combobox").click();
    await page.getByRole("option", { name: "Delivered" }).click();
    await expect(page.getByText("Order status updated")).toBeVisible();
    await expect(order.getByRole("combobox")).toContainText("Delivered");
    // A delivered order is final.
    await expect(order.getByRole("combobox")).toBeDisabled();
  });

  test("lists a new product through the wizard and it goes live", async ({ page }) => {
    const name = "E2E Spiral Notebook";
    await page.goto("/sell/dashboard/products/new");

    await page.locator("#p-images").setInputFiles({
      name: "notebook.png",
      mimeType: "image/png",
      buffer: PIXEL_PNG,
    });
    await page.locator("#p-name").fill(name);
    await page.getByRole("radiogroup", { name: "Category" }).getByRole("radio").first().click();
    await page.locator("#p-price").fill("120");

    // Basics → Options (a single item, no variants) → Price & stock → Publish
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByText("No, just one").click();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByText("Is it available right now?")).toBeVisible();
    await page.getByRole("button", { name: "Next" }).click();
    // The last "Publish" button is the action; the first is the step indicator.
    await page.getByRole("button", { name: "Publish", exact: true }).last().click();
    await expect(page.getByRole("link", { name: "View product" })).toBeVisible();

    // Public right away, at the server's price.
    await page.goto(`/products?q=${encodeURIComponent("spiral notebook")}`);
    await page.getByRole("link", { name }).first().click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(page.getByText("৳120").first()).toBeVisible();
  });

  test("the seller's earnings count the delivered order", async ({ page }) => {
    const res = await page.request.get("/api/seller/orders");
    const orders = (await res.json()) as { status: string; total: number }[];
    expect(orders.filter((o) => o.status === "delivered").map((o) => o.total)).toEqual([
      PRODUCT.price,
    ]);
  });
});

test.describe("pending seller onboarding", () => {
  test("uses the dashboard while pending, sees the one-time setup prompt and the setup page", async ({
    page,
  }) => {
    await signIn(page, ACCOUNTS.pendingSeller.email);
    await page.goto("/sell/dashboard");
    await expect(page.getByTestId("pending-review-banner")).toBeVisible();
    const prompt = page.getByRole("alertdialog", { name: "Set Up Your Store" });
    await expect(prompt).toBeVisible();
    await prompt.getByRole("button", { name: "Maybe Later" }).click();
    await expect(prompt).toBeHidden();
    // asked once only
    await page.reload();
    await expect(page.getByTestId("pending-review-banner")).toBeVisible();
    await expect(page.getByRole("alertdialog", { name: "Set Up Your Store" })).toHaveCount(0);
    // the setup page with its sections, still not public
    await page.goto("/sell/dashboard/store");
    await expect(page.getByText(STORE.pending).first()).toBeVisible();
    await expect(page.getByText(/Delivery/).first()).toBeVisible();
    const pub = await page.request.get("/api/stores?university=diu");
    expect(JSON.stringify(await pub.json())).not.toContain(STORE.pending);
  });
});
