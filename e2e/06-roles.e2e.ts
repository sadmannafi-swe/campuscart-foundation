import { MongoClient } from "mongodb";
import { ACCOUNTS, BASE, DB_NAME, MONGO_URI, PASSWORD, assertLocalMongo } from "./env";
import { expect, signIn, test } from "./fixtures";

const MOD = { email: "moderator@e2e.test", name: "Tania Moderator" };

test.describe("administrative roles and account switching", () => {
  test.describe.configure({ mode: "serial" });

  test.beforeAll(async ({ request }) => {
    // A Buyer account with a confirmed address, to be made a Moderator.
    const r = await request.post("/api/auth/sign-up/email", {
      data: {
        email: MOD.email,
        password: PASSWORD,
        confirmPassword: PASSWORD,
        name: MOD.name,
        phone: "01700000000",
      },
      headers: { origin: BASE },
    });
    // 422: already signed up by an earlier attempt of this file
    expect(r.ok() || r.status() === 422, `sign up: ${r.status()}`).toBe(true);
    assertLocalMongo(MONGO_URI);
    const client = new MongoClient(MONGO_URI);
    try {
      await client.connect();
      await client
        .db(DB_NAME)
        .collection("user")
        .updateOne({ email: MOD.email }, { $set: { emailVerified: true } });
    } finally {
      await client.close();
    }
  });

  test("an Admin adds a Moderator from the Administrative Roles page", async ({ page }) => {
    await signIn(page, ACCOUNTS.admin.email);
    await page.goto("/ccadmingo/roles");
    await expect(
      page.getByRole("heading", { level: 1, name: "Administrative Roles" }),
    ).toBeVisible();
    await expect(page.getByText(ACCOUNTS.admin.email).first()).toBeVisible();

    // find the account by name, then pick it from the matching accounts
    const finder = page.getByLabel("Find their CampusCart account");
    await finder.fill("tania");
    await finder.press("Enter");
    const matches = page.getByRole("radiogroup", { name: "Matching accounts" });
    await expect(matches.getByText(MOD.email)).toBeVisible();
    await matches.getByRole("radio").first().click();
    await page.getByRole("radio", { name: "Moderator", exact: true }).click();
    await page.getByRole("button", { name: "Add Moderator" }).click();
    await expect(
      page.getByRole("heading", { name: "Make this account a Moderator?" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Confirm" }).click();
    await page.getByRole("tab", { name: "Moderators (1)" }).click();
    await expect(page.getByText(MOD.email).first()).toBeVisible();
  });

  test("the new Moderator completes the profile and can't open Admin-only pages", async ({
    page,
  }) => {
    await signIn(page, MOD.email);
    await page.goto("/account");
    // the new role shows on the Buyer profile, with a popup that offers the switch
    await expect(page.getByTestId("staff-role-badge")).toContainText("Moderator");
    const notice = page.getByTestId("role-notice");
    await expect(notice.getByRole("button", { name: "Switch to Moderator" })).toBeVisible();
    await page.reload();
    await expect(notice).toBeVisible(); // kept until read or dismissed
    await notice.getByRole("button", { name: "Dismiss" }).click();
    await expect(notice).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId("staff-role-badge")).toBeVisible();
    await expect(notice).toHaveCount(0);

    await page.goto("/ccadmingo");
    await expect(
      page.getByRole("heading", { level: 1, name: "Complete your Moderator profile" }),
    ).toBeVisible();
    // prefilled from the Buyer profile; no way to skip
    await expect(page.getByLabel("Full name")).toHaveValue(MOD.name);
    await expect(page.getByRole("button", { name: /skip/i })).toHaveCount(0);
    await page.getByLabel("Mobile number").fill("01812345678");
    await page.getByLabel("You are a").selectOption("student");
    await page.getByLabel("Department").fill("CSE");
    await page.getByLabel("Student / employee ID").fill("221-15-4242");
    await page.getByLabel("I confirm these details are correct.").check();
    await page.getByRole("button", { name: /save|continue/i }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Seller Applications" }),
    ).toBeVisible();
    // no Payments or Administrative Roles for Moderators
    await expect(page.getByRole("link", { name: /Administrative Roles/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Users", exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Popular Searches" })).toHaveCount(0);
    await page.goto("/ccadmingo/roles");
    await expect(page.getByText("Admins only")).toBeVisible();
    await page.goto("/ccadmingo/users");
    await expect(page.getByText("Admins only")).toBeVisible();
    await page.goto("/ccadmingo/popular-searches");
    await expect(page.getByText("Admins only")).toBeVisible();
    expect((await page.request.get("/api/admin/roles")).status()).toBe(403);
    expect((await page.request.get("/api/admin/users")).status()).toBe(403);
  });

  test("Switch Account shows in the menu only for accounts with more than one type", async ({
    page,
  }) => {
    await signIn(page, ACCOUNTS.buyer.email);
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(page.getByRole("button", { name: "Switch Account" })).toHaveCount(0);

    await page.context().clearCookies();
    await signIn(page, MOD.email);
    await page.goto("/");
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("button", { name: "Switch Account" }).click();
    const types = page.getByRole("list", { name: "Account types" });
    await expect(types.getByRole("button", { name: "Buyer" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    await types.getByRole("button", { name: "Moderator" }).click();
    await expect(page).toHaveURL(/\/ccadmingo/);
    const roles = await (await page.request.get("/api/account/roles")).json();
    expect(roles.active).toBe("moderator");
  });

  test("Home & Living is a category with subcategory filters", async ({ page }) => {
    await page.goto("/products?cats=home-living");
    await expect(page.getByRole("button", { name: "Bedding & Mattress" }).first()).toBeVisible();
  });

  test("the new screens fit a 360-px phone without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const fits = async (url: string) => {
      await page.goto(url);
      await page.waitForLoadState("load");
      await page.waitForTimeout(300);
      const [scroll, width] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        window.innerWidth,
      ]);
      expect(scroll, url).toBeLessThanOrEqual(width);
    };
    await fits("/products?cats=home-living");
    await fits("/preowned");
    await signIn(page, ACCOUNTS.admin.email);
    await fits("/ccadmingo/roles");
    await page.context().clearCookies();
    await signIn(page, ACCOUNTS.seller.email);
    await fits("/sell/dashboard/store");
  });
});
