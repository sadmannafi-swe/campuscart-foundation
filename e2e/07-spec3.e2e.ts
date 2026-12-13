import type { Locator, Page } from "@playwright/test";
import { ACCOUNTS, PASSWORD } from "./env";
import { expect, signIn, test } from "./fixtures";

/** Text of the last link or button in a menu, ignoring the sheet's own Close button. */
async function lastItem(menu: Locator): Promise<string> {
  const names = await menu.locator("a, button").evaluateAll((els) =>
    els
      .filter((el) => (el as HTMLElement).offsetParent !== null)
      .map((el) => (el.textContent ?? "").trim())
      .filter((t) => t && t !== "Close"),
  );
  return names.at(-1) ?? "";
}

async function expectSignedOut(page: Page) {
  const r = await page.request.get("/api/auth/get-session");
  expect(await r.json()).toBeNull();
}

test.describe("feature updates", () => {
  test("the homepage has the full footer and no Popular Right Now; other pages don't", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator("footer")).toBeVisible();
    await expect(page.getByText("Popular right now")).toHaveCount(0);
    await page.goto("/products");
    await expect(page.locator("footer")).toHaveCount(0);
  });

  test("sign-up asks to confirm the password and refuses a mismatch", async ({ page }) => {
    await page.goto("/auth");
    await page.getByRole("tab", { name: "Create account" }).click();
    const confirm = page.locator("#su-confirm-password");
    await expect(confirm).toBeVisible();
    await page.locator("#su-name").fill("Mismatch Person");
    await page.locator("#su-email").fill("mismatch@e2e.test");
    await page.locator("#su-phone").fill("01712345670");
    await page.locator("#su-student-id").fill("221-15-2999");
    await page.locator("#su-password").fill(PASSWORD);
    await confirm.fill(`${PASSWORD}x`);
    await expect(page.getByText("Passwords do not match.")).toBeVisible();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/auth/);
    // the login form has no confirm field
    await page.getByRole("tab", { name: "Log in" }).click();
    await expect(page.locator("#su-confirm-password")).toHaveCount(0);
  });

  test("the seller login lands on the dashboard at the first attempt and survives a refresh", async ({
    page,
  }) => {
    await page.goto("/sell/login");
    await page.locator("#seller-email").fill(ACCOUNTS.seller.email);
    await page.locator("#seller-password").fill(PASSWORD);
    await page.getByRole("button", { name: "Login", exact: true }).click();
    await expect(page).toHaveURL(/\/sell\/dashboard/);
    await page.reload();
    await expect(page).toHaveURL(/\/sell\/dashboard/);
    // a returning session goes straight in
    await page.goto("/sell/login");
    await page.goto("/sell/dashboard");
    await expect(page).toHaveURL(/\/sell\/dashboard/);
  });

  test("the seller menu scrolls and ends with Logout, which signs out to the home page", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await signIn(page, ACCOUNTS.seller.email);
    await page.goto("/sell/dashboard");
    await page.getByRole("button", { name: "Open menu" }).click();
    const menu = page.getByRole("dialog");
    const scroller = page.getByTestId("seller-menu-scroll");
    await expect(scroller).toBeVisible();
    expect(await scroller.evaluate((el) => getComputedStyle(el).overflowY)).toMatch(/auto|scroll/);
    expect(await lastItem(menu)).toBe("Logout");
    await menu.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/(diu)?$/);
    await expectSignedOut(page);
    await page.goto("/sell/dashboard");
    await expect(page).toHaveURL(/\/sell\/login/);
  });

  test("the buyer menu ends with Logout, which signs out to the home page", async ({ page }) => {
    await signIn(page, ACCOUNTS.buyer.email);
    await page.goto("/products");
    await page.getByRole("button", { name: "Open menu" }).click();
    const menu = page.getByRole("dialog");
    expect(await lastItem(menu)).toBe("Logout");
    await menu.getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/(diu)?$/);
    await expectSignedOut(page);
  });

  test("the admin console has a grouped phone menu ending with Logout", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 740 });
    await signIn(page, ACCOUNTS.admin.email);
    await page.goto("/ccadmingo");
    await page.getByRole("button", { name: "Open admin menu" }).click();
    const menu = page.getByRole("dialog");
    await expect(menu.getByRole("link", { name: "Popular Searches" })).toBeVisible();
    await expect(menu.getByRole("link", { name: "Users" })).toBeVisible();
    expect(await lastItem(menu)).toBe("Logout");
    await menu.getByRole("link", { name: "Popular Searches" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Popular Searches" })).toBeVisible();
    // no longer on the dashboard
    await page.goto("/ccadmingo");
    await expect(page.getByRole("heading", { name: "Popular searches" })).toHaveCount(0);
    await page.getByRole("button", { name: "Open admin menu" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Logout" }).click();
    await expect(page).toHaveURL(/\/(diu)?$/);
    await expectSignedOut(page);
  });
});
