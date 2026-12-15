import { describe, expect, it } from "vitest";
import { clampView, fitSize, MAX_ZOOM, zoomAt } from "@/lib/zoom";

const stage = { w: 400, h: 800 };
const photo = { w: 400, h: 300 }; // a landscape photo fitted to a phone screen
const fit = { s: 1, x: 0, y: 0 };

describe("photo viewer zoom", () => {
  it("keeps the spot under the finger or pointer in place", () => {
    const p = { x: 100, y: 50 };
    // Square stage: the zoomed photo overflows both ways, so nothing is clamped.
    const v = zoomAt(fit, p, 2, photo, { w: 400, h: 400 });
    expect(v.s).toBe(2);
    // The photo point that was under p: (p - offset) / scale, before and after.
    expect((p.x - v.x) / v.s).toBeCloseTo(p.x - fit.x);
    expect((p.y - v.y) / v.s).toBeCloseTo(p.y - fit.y);
  });

  it("stays between fitted and the maximum zoom", () => {
    expect(zoomAt(fit, { x: 0, y: 0 }, 0.3, photo, stage)).toEqual(fit);
    expect(zoomAt(fit, { x: 0, y: 0 }, 40, photo, stage).s).toBe(MAX_ZOOM);
  });

  it("can't drag a zoomed photo past its edges", () => {
    // 2×: 800 px wide on a 400 px stage, so at most 200 px either way.
    expect(clampView({ s: 2, x: 999, y: 0 }, photo, stage).x).toBe(200);
    expect(clampView({ s: 2, x: -999, y: 0 }, photo, stage).x).toBe(-200);
    // 600 px tall on an 800 px stage: still fits, so it stays centred.
    expect(clampView({ s: 2, x: 0, y: 120 }, photo, stage).y).toBe(0);
  });
});

describe("photo viewer fit", () => {
  const screen = { w: 1280, h: 720 };
  it("fills the height with a portrait photo, keeping its proportions", () => {
    expect(fitSize(3 / 4, screen)).toEqual({ w: 540, h: 720 });
  });
  it("fills the width with a landscape photo", () => {
    expect(fitSize(16 / 9, { w: 390, h: 700 })).toEqual({ w: 390, h: 219 });
  });
  it("draws a square photo as large as the shorter side", () => {
    expect(fitSize(1, screen)).toEqual({ w: 720, h: 720 });
  });
  it("enlarges a small upload to the screen instead of leaving it tiny", () => {
    // A 300 x 200 upload on a 1280 x 720 screen: 1080 x 720, not 300 x 200.
    expect(fitSize(300 / 200, screen)).toEqual({ w: 1080, h: 720 });
  });
  it("draws nothing until the proportions are known", () => {
    expect(fitSize(0, screen)).toEqual({ w: 0, h: 0 });
    expect(fitSize(1, { w: 0, h: 0 })).toEqual({ w: 0, h: 0 });
  });
});
