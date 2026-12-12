import { ACCOUNTS, STORE } from "./env";
import { expect, signIn, test } from "./fixtures";

test.describe("admin console", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, ACCOUNTS.admin.email);
  });

  test("approves a pending store, which then goes public", async ({ page }) => {
    await page.goto("/ccadmingo");
    await expect(
      page.getByRole("heading", { level: 1, name: "Seller Applications" }),
    ).toBeVisible();
    await expect(page.getByText(STORE.pending).first()).toBeVisible();

    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Approved (2)" })).toBeVisible();

    await page.goto("/stores");
    await expect(page.getByRole("link", { name: STORE.pending })).toBeVisible();
  });

  test("user management lists the accounts without exposing passwords", async ({ page }) => {
    await page.goto("/ccadmingo/users");
    await expect(page.getByText(ACCOUNTS.buyer.email).first()).toBeVisible();
    const res = await page.request.get("/api/admin/users");
    expect(res.ok()).toBe(true);
    expect(await res.text()).not.toMatch(/password|hash/i);
  });
});
