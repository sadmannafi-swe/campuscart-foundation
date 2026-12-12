import { describe, expect, it } from "vitest";
import { clampView, MAX_ZOOM, zoomAt } from "@/lib/zoom";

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
