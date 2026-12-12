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

  test("product photos: switch, magnify, full-screen viewer with zoom", async ({ page }) => {
    await page.goto("/products?q=lamp");
    await page.getByRole("link", { name: PRODUCT.name }).first().click();
    await expect(page.getByText("1 / 3")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Show photo \d of 3$/ })).toHaveCount(3);

    await page.getByRole("button", { name: "Next photo" }).click();
    await expect(page.getByText("2 / 3")).toBeVisible();
    await page.getByRole("button", { name: "Show photo 1 of 3" }).click();
    await expect(page.getByText("1 / 3")).toBeVisible();

    // A mouse over the photo magnifies it.
    const opener = page.getByRole("button", { name: "View photo 1 of 3 full screen" });
    const main = opener.locator("img");
    await opener.hover({ position: { x: 60, y: 60 } });
    await expect(main).toHaveCSS("transform", /matrix\(2, 0, 0, 2/);

    // Full screen: a click zooms in at that spot, 0 fits again, arrows change photos.
    await opener.click();
    const viewer = page.getByRole("dialog", { name: `${PRODUCT.name}, photo 1 of 3` });
    await expect(viewer).toBeVisible();
    const photo = viewer.getByRole("img", { name: `${PRODUCT.name}, photo 1 of 3` });
    await expect(photo).toHaveJSProperty("complete", true);
    await viewer.getByTestId("image-viewer-stage").click();
    await expect(photo).toHaveCSS("transform", /matrix\(2\.5, 0, 0, 2\.5/);
    await page.keyboard.press("0");
    await expect(photo).toHaveCSS("transform", /matrix\(1, 0, 0, 1, 0, 0\)|none/);
    await viewer.getByRole("button", { name: "Zoom in" }).click();
    await expect(photo).toHaveCSS("transform", /matrix\(1\.5, 0, 0, 1\.5/);
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("dialog", { name: `${PRODUCT.name}, photo 2 of 3` })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // Closing keeps the photo the viewer was on.
    await expect(page.getByText("2 / 3")).toBeVisible();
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
