/**
 * The Platform Fee popup in seller onboarding: exact text, 10 full seconds before it can
 * be closed (no ×, Escape or outside click before then), closing never creates a store,
 * confirming creates exactly one, and it works on a phone.
 * Uses real time (no fake clock), so each test takes a little over 10 seconds.
 */
import { MongoClient } from "mongodb";
import type { Page } from "@playwright/test";
import { BASE, DB_NAME, MONGO_URI, PASSWORD } from "./env";
import { expect, test } from "./fixtures";

const TEXT = [
  "জানুয়ারি মাসে কোনো Platform Fee নেই।",
  "ফেব্রুয়ারি থেকে আপনার স্টোরে যত টাকার পণ্য বিক্রি হবে, তার মাত্র ৫% Platform Fee দিতে হবে পরের মাসে।",
  "কোনো বিক্রি না হলে কোনো ফি দিতে হবে না।",
  "উদাহরণ: ১,০০০ টাকার পণ্য বিক্রি হলে ফি মাত্র ৫০ টাকা।",
];
const CONFIRM = "বুঝেছি, স্টোর তৈরি করুন";

/** A new signed-in seller (account done, no store yet) on the store step. */
async function newSellerOnStoreStep(page: Page, tag: string): Promise<string> {
  const email = `fee-${tag}-${Date.now()}@e2e.test`;
  const headers = { origin: BASE };
  let r = await page.request.post("/api/auth/sign-up/email", {
    headers,
    data: {
      email,
      password: PASSWORD,
      confirmPassword: PASSWORD,
      name: `Fee ${tag}`,
      phone: "01711000000",
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  const uid = ((await (await page.request.get("/api/me")).json()) as { id: string }).id;
  r = await page.request.post("/api/seller/account", {
    headers,
    data: {
      university_slug: "diu",
      full_name: `Fee ${tag} Owner`,
      phone: "01711111111",
      department: "CSE",
      batch: "Batch 60",
      student_id: "221-15-9001",
      student_id_image: `campuscart/student-id/${uid}/card`,
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  await page.goto("/sell/register");
  await expect(page.getByRole("heading", { name: "Store Information" })).toBeVisible();
  await page.locator("#store-name").fill(`Fee Test ${tag}`);
  await page.locator("#store-desc").fill("Notebooks and pens for DIU students");
  await page.getByRole("combobox").filter({ hasText: "Select category" }).click();
  await page.getByRole("option").first().click();
  await page.locator("#store-contact").fill("01711111111");
  return uid;
}

async function storesOf(uid: string) {
  const client = new MongoClient(MONGO_URI);
  await client.connect();
  try {
    return await client.db(DB_NAME).collection("stores").find({ user_id: uid }).toArray();
  } finally {
    await client.close();
  }
}

test.describe("Platform Fee popup", () => {
  test.setTimeout(90_000);

  test("stays 10 s, can't be dismissed early, closing creates nothing, confirming creates one store", async ({
    page,
  }) => {
    const uid = await newSellerOnStoreStep(page, "desk");
    await page.getByRole("button", { name: "Submit Store" }).click();

    const dialog = page.getByTestId("platform-fee-dialog");
    await expect(dialog).toBeVisible();
    const shownAt = Date.now();
    await expect(dialog.getByRole("heading", { name: "Platform Fee", exact: true })).toBeVisible();
    const text = (await dialog.innerText()).replace(/\s+/g, " ");
    for (const line of TEXT) expect(text).toContain(line);
    await expect(dialog.locator("strong", { hasText: "৫%" })).toBeVisible();
    await expect(dialog.locator("strong", { hasText: "৫০ টাকা" })).toBeVisible();

    // First 10 seconds: no close button, confirm disabled, Escape/outside clicks ignored.
    const close = page.getByTestId("platform-fee-close");
    const confirm = dialog.getByRole("button", { name: CONFIRM });
    await expect(close).toHaveCount(0);
    await expect(confirm).toBeDisabled();
    await page.keyboard.press("Escape");
    await page.mouse.click(5, 5);
    await page.mouse.click(5, (page.viewportSize()?.height ?? 600) - 5);
    await page.waitForTimeout(Math.max(0, 9_000 - (Date.now() - shownAt)));
    await expect(dialog).toBeVisible();
    await expect(close).toHaveCount(0);
    await expect(confirm).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeVisible();

    // After 10 seconds the × appears in the top-right corner, never before.
    await expect(close).toBeVisible({ timeout: 3_000 });
    expect(Date.now() - shownAt).toBeGreaterThanOrEqual(10_000 - 250); // timer + polling slack
    const box = (await close.boundingBox())!;
    const dbox = (await dialog.boundingBox())!;
    expect(box.x + box.width).toBeGreaterThan(dbox.x + dbox.width - 30);
    expect(box.y).toBeLessThan(dbox.y + 30);
    await expect(confirm).toBeEnabled();

    // Closing returns to the form and creates no store.
    await close.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { name: "Store Information" })).toBeVisible();
    await expect(page.locator("#store-name")).toHaveValue("Fee Test desk");
    expect(await storesOf(uid)).toHaveLength(0);

    // Submitting again in the same flow: no second 10-second wait; confirm creates the store.
    await page.getByRole("button", { name: "Submit Store" }).click();
    await expect(dialog).toBeVisible();
    await expect(close).toBeVisible();
    await confirm.dblclick(); // a double click still creates one store
    await expect(page).toHaveURL(/\/sell\/dashboard/);
    const stores = await storesOf(uid);
    expect(stores).toHaveLength(1);
    expect(stores[0]!["status"]).toBe("pending");
    expect(stores[0]!["platform_fee_acknowledged_at"]).toBeInstanceOf(Date);

    // A retried request can't make a second store either.
    const again = await page.request.post("/api/seller/store", {
      headers: { origin: BASE },
      data: {
        name: "Second store",
        description: "Trying to open another store",
        category: stores[0]!["category"],
        contact_number: "01711111111",
      },
    });
    expect(again.status()).toBe(409);
    expect(await storesOf(uid)).toHaveLength(1);
  });

  test("on a 360-px phone the popup fits and the confirm button works after 10 s", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    const uid = await newSellerOnStoreStep(page, "phone");
    await page.getByRole("button", { name: "Submit Store" }).click();
    const dialog = page.getByTestId("platform-fee-dialog");
    await expect(dialog).toBeVisible();
    const dbox = (await dialog.boundingBox())!;
    expect(dbox.x).toBeGreaterThanOrEqual(0);
    expect(dbox.x + dbox.width).toBeLessThanOrEqual(360);
    expect(dbox.y + dbox.height).toBeLessThanOrEqual(740);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      360,
    );
    await expect(page.getByTestId("platform-fee-close")).toHaveCount(0);
    // A tap on the dimmed background does nothing.
    await page.mouse.click(4, 4);
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("platform-fee-close")).toBeVisible({ timeout: 12_000 });
    await page.screenshot({ path: "test-results/platform-fee-phone.png" });
    await dialog.getByRole("button", { name: CONFIRM }).click();
    await expect(page).toHaveURL(/\/sell\/dashboard/);
    expect(await storesOf(uid)).toHaveLength(1);
  });
});
