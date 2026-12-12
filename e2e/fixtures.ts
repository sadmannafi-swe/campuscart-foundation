import { test as base, expect, type Page } from "@playwright/test";
import { BASE, CLOUD_NAME, PASSWORD } from "./env";

// Every product photo in the tests: an 800×600 picture, big enough to zoom into.
const PHOTO =
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">' +
  '<rect width="800" height="600" fill="#e8dcc4"/><circle cx="400" cy="300" r="180" fill="#1f2a44"/>' +
  "</svg>";

/**
 * Pages with no outside network: Cloudinary uploads and images are answered here (an upload
 * returns a URL in the folder the API signed for), and analytics is blocked. Uncaught page
 * errors fail the test.
 */
export const test = base.extend<{ pageErrors: string[] }>({
  pageErrors: async ({}, use) => {
    await use([]);
  },
  context: async ({ context }, use) => {
    await context.route(/googletagmanager|google-analytics/, (r) => r.abort());
    await context.route("https://res.cloudinary.com/**", (r) =>
      r.fulfill({ body: PHOTO, contentType: "image/svg+xml" }),
    );
    await context.route(`https://api.cloudinary.com/v1_1/${CLOUD_NAME}/image/upload`, (r) => {
      const form = r.request().postData() ?? "";
      const folder = /name="folder"\r\n\r\n([^\r]+)/.exec(form)?.[1] ?? "campuscart/unknown";
      const id = `${folder}/e2e-${Date.now()}`;
      return r.fulfill({
        json: {
          public_id: id,
          secure_url: `https://res.cloudinary.com/${CLOUD_NAME}/image/upload/v1/${id}.png`,
        },
      });
    });
    await use(context);
  },
  page: async ({ page, pageErrors }, use) => {
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await use(page);
    expect(pageErrors, "uncaught errors in the page").toEqual([]);
  },
});

export { expect };

/** Signs the page's browser context in through the API (same cookie the login form sets). */
export async function signIn(page: Page, email: string): Promise<void> {
  const r = await page.request.post("/api/auth/sign-in/email", {
    data: { email, password: PASSWORD },
    headers: { origin: BASE },
  });
  expect(r.ok(), `sign in ${email}: ${r.status()}`).toBe(true);
}
