import { ACCOUNTS, PASSWORD, PRODUCT } from "./env";
import { expect, test } from "./fixtures";

test.describe("buyer", () => {
  test("signs up, orders a product (cash on delivery) and sees the order", async ({ page }) => {
    // Sign up in the browser, as a new student would.
    await page.goto("/auth");
    await page.getByRole("tab", { name: "Create account" }).click();
    await page.locator("#su-name").fill(ACCOUNTS.buyer.name);
    await page.locator("#su-email").fill(ACCOUNTS.buyer.email);
    await page.locator("#su-phone").fill("01712345678");
    await page.locator("#su-student-id").fill("221-15-2001");
    await page.locator("#su-password").fill(PASSWORD);
    await page.locator("#su-confirm-password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/account$/);

    // Find the product and add it to the cart.
    await page.goto("/products?q=lamp");
    await page.getByRole("link", { name: PRODUCT.name }).first().click();
    await page
      .getByRole("button", { name: /add to cart/i })
      .first()
      .click();
    await page.goto("/cart");
    await expect(page.getByText(PRODUCT.name).first()).toBeVisible();
    await page.getByRole("link", { name: /proceed to checkout/i }).click();

    // Checkout: delivery details, then place the order (cash is the default).
    await expect(page).toHaveURL(/\/checkout/);
    await page.locator("#co-name").fill(ACCOUNTS.buyer.name);
    await page.locator("#co-phone").fill("01712345678");
    // The store hasn't set delivery areas yet, so it is pickup only: checkout switches
    // to pickup and stays there (no delivery areas to choose from).
    await expect(page.getByTestId("fulfillment-pickup")).toHaveAttribute("aria-checked", "true");
    await page.getByTestId("fulfillment-delivery").click();
    await expect(page.getByTestId("fulfillment-pickup")).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("#zone-search")).toHaveCount(0);
    await expect(page.getByTestId("summary-delivery")).toContainText("Free");
    await page.getByRole("button", { name: "Place Order" }).click();
    await expect(page.getByRole("heading", { name: "Order placed" })).toBeVisible();

    // The order is in the buyer's list with the server's price and status.
    await page.goto("/orders");
    const order = page.getByRole("main").getByRole("listitem").filter({ hasText: PRODUCT.name });
    await expect(order.first()).toBeVisible();
    await expect(order.first()).toContainText(new RegExp(`Total\\s*৳${PRODUCT.price}`));
    await expect(order.first()).toContainText("Cash on Delivery");
    await expect(order.first().getByTestId("order-fulfillment")).toContainText("Pickup");
    await expect(order.first()).toContainText("Confirmed");
  });

  test("a buyer can't open the admin console or a seller dashboard", async ({ page }) => {
    await page.goto("/auth");
    await page.locator("#login-email").fill(ACCOUNTS.buyer.email);
    await page.locator("#login-password").fill(PASSWORD);
    await page.getByRole("button", { name: /^log ?in$|^sign in$/i }).click();
    await expect(page).toHaveURL(/\/account$/);

    await page.goto("/ccadmingo");
    await expect(page).not.toHaveURL(/\/ccadmingo/);
    const denied = await page.request.get("/api/admin/applications");
    expect([401, 403]).toContain(denied.status());

    // Seller endpoints only ever return the caller's own store data: nothing for a buyer.
    const seller = await page.request.get("/api/seller/orders");
    expect(seller.ok()).toBe(true);
    expect(await seller.json()).toEqual([]);
  });
});
