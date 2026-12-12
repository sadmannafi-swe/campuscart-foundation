import { PRODUCT, STORE } from "./env";
import { expect, test } from "./fixtures";

test.describe("public pages", () => {
  test("home page shows the brand heading and live listings", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("CampusCart");
    await expect(page.getByRole("link", { name: PRODUCT.name }).first()).toBeVisible();
  });

  test("a product can be found by search and opened", async ({ page }) => {
    await page.goto("/products?q=lamp");
    await page.getByRole("link", { name: PRODUCT.name }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: PRODUCT.name })).toBeVisible();
    await expect(page.getByText(`৳${PRODUCT.price}`).first()).toBeVisible();
    await expect(page.getByText(STORE.name).first()).toBeVisible();
  });

  test("only approved stores are listed", async ({ page }) => {
    await page.goto("/stores");
    await expect(page.getByRole("link", { name: STORE.name })).toBeVisible();
    await expect(page.getByText(STORE.pending)).toHaveCount(0);
  });

  for (const [path, title] of [
    ["/help", "Help & contact"],
    ["/seller-rules", "Seller rules"],
    ["/privacy", "Privacy policy"],
    ["/terms", "Terms of use"],
  ] as const) {
    test(`${path} is linked from the footer`, async ({ page }) => {
      await page.goto("/about");
      await page.getByRole("contentinfo").getByRole("link", { name: title, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    });
  }

  test("support WhatsApp uses the real number", async ({ page }) => {
    await page.goto("/help");
    const link = page.getByRole("link", { name: "Message on WhatsApp" });
    await expect(link).toHaveAttribute("href", /^https:\/\/wa\.me\/8801883240405\?text=/);
  });

  test("unknown pages say so", async ({ page }) => {
    await page.goto("/no-such-page-e2e");
    await expect(page.getByRole("main")).toContainText(/not found|doesn.t exist/i);
  });
});
