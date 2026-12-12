import { describe, expect, it } from "vitest";
import { CARD_WIDTHS, cloudSrcSet, cloudThumb } from "./images";

const UPLOAD = "https://res.cloudinary.com/demo/image/upload/v1/cc/u/lamp.jpg";

describe("Cloudinary renditions", () => {
  it("resizes, compresses and picks the format for Cloudinary uploads", () => {
    expect(cloudThumb(UPLOAD, 480)).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_limit,w_480,q_auto,f_auto/v1/cc/u/lamp.jpg",
    );
  });

  it("leaves other addresses alone", () => {
    expect(cloudThumb("/hero.jpg", 480)).toBe("/hero.jpg");
    expect(cloudSrcSet("/hero.jpg", CARD_WIDTHS)).toBeUndefined();
    expect(cloudSrcSet(undefined, CARD_WIDTHS)).toBeUndefined();
  });

  it("lists one copy per width, widest last", () => {
    const set = cloudSrcSet(UPLOAD, [320, 640])!;
    expect(set.split(", ")).toEqual([
      `${cloudThumb(UPLOAD, 320)} 320w`,
      `${cloudThumb(UPLOAD, 640)} 640w`,
    ]);
  });
});
