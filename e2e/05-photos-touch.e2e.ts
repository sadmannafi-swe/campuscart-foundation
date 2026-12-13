import type { Page } from "@playwright/test";
import { PRODUCT } from "./env";
import { expect, test } from "./fixtures";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

type Pt = { x: number; y: number };

/** Real touch events (as a phone sends them), one point list per step. */
async function touch(page: Page, steps: Pt[][]) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", pts: Pt[]) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: pts.map((p, id) => ({ x: p.x, y: p.y, id })),
    });
  await send("touchStart", steps[0]!);
  for (const pts of steps.slice(1)) await send("touchMove", pts);
  await send("touchEnd", []);
  await cdp.detach();
}

const scaleOf = async (page: Page, name: string) =>
  page.getByRole("img", { name }).evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);

test("on a phone: swipe between photos, double-tap and pinch to zoom, drag to move", async ({
  page,
}) => {
  await page.goto("/products?q=lamp");
  await page.getByRole("link", { name: PRODUCT.name }).first().click();
  const opener = page.getByRole("button", { name: /full screen$/ });
  await expect(page.getByText("1 / 3")).toBeVisible();
  // The site's page-change animation takes touches while it plays (under a second):
  // wait until the photo itself is what a finger would touch.
  await opener.evaluate(
    (el) =>
      new Promise<void>((done) => {
        const check = () => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (hit && el.contains(hit)) done();
          else requestAnimationFrame(check);
        };
        check();
      }),
  );

  // Swipe left on the photo: the next one.
  const box = (await opener.boundingBox())!;
  const y = box.y + box.height / 2;
  await touch(page, [[{ x: box.x + 300, y }], [{ x: box.x + 200, y }], [{ x: box.x + 80, y }]]);
  await expect(page.getByText("2 / 3")).toBeVisible();

  // A tap opens the viewer on that photo.
  // (Chrome cancels a tap that lands while the swipe's fling is still settling: tap again.)
  const name = `${PRODUCT.name}, photo 2 of 3`;
  await expect(async () => {
    await opener.tap();
    await expect(page.getByRole("dialog", { name })).toBeVisible({ timeout: 1000 });
  }).toPass();
  const stage = page.getByTestId("image-viewer-stage");
  const s = (await stage.boundingBox())!;
  const c = { x: s.x + s.width / 2, y: s.y + s.height / 2 };

  // Double-tap zooms in; double-tap again fits.
  await page.touchscreen.tap(c.x, c.y);
  await page.touchscreen.tap(c.x, c.y);
  await expect.poll(() => scaleOf(page, name)).toBeCloseTo(2.5);
  await page.touchscreen.tap(c.x, c.y);
  await page.touchscreen.tap(c.x, c.y);
  await expect.poll(() => scaleOf(page, name)).toBeCloseTo(1);

  // Pinch out: two fingers moving apart.
  await touch(page, [
    [
      { x: c.x - 30, y: c.y },
      { x: c.x + 30, y: c.y },
    ],
    [
      { x: c.x - 60, y: c.y },
      { x: c.x + 60, y: c.y },
    ],
    [
      { x: c.x - 90, y: c.y },
      { x: c.x + 90, y: c.y },
    ],
  ]);
  await expect.poll(() => scaleOf(page, name)).toBeGreaterThan(2.5);

  // Zoomed in, one finger moves the photo instead of changing it.
  const before = await page
    .getByRole("img", { name })
    .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).e);
  await touch(page, [[c], [{ x: c.x + 40, y: c.y }], [{ x: c.x + 80, y: c.y }]]);
  await expect(page.getByRole("dialog", { name })).toBeVisible();
  await expect
    .poll(() =>
      page
        .getByRole("img", { name })
        .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).e),
    )
    .toBeGreaterThan(before);

  // Fit, then swipe to the next photo inside the viewer.
  await page.getByRole("button", { name: "Fit to screen" }).tap();
  await expect.poll(() => scaleOf(page, name)).toBeCloseTo(1);
  await touch(page, [[{ x: c.x + 120, y: c.y }], [{ x: c.x, y: c.y }], [{ x: c.x - 120, y: c.y }]]);
  await expect(page.getByRole("dialog", { name: `${PRODUCT.name}, photo 3 of 3` })).toBeVisible();
  await page.getByRole("button", { name: "Close photo viewer" }).tap();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
