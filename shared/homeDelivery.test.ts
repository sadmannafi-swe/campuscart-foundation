import { describe, expect, it } from "vitest";
import {
  allowsCottonWeight,
  checkHierarchy,
  HOME_LIVING,
  hierarchyLabel,
  SUBCATEGORIES,
} from "./categoryTree";
import {
  activeDelay,
  addDays,
  beforeCutoff,
  dhakaDate,
  orderPromise,
  sameDayCovers,
} from "./deliveryTime";
import { checkStaffProfile } from "./roles";
import { parseWeight } from "./variants";

/** 2026-12-13 at hh:mm Dhaka time (UTC+6). */
const dhaka = (hhmm: string) => new Date(`2026-12-13T${hhmm}:00+06:00`);

describe("Home & Living category tree", () => {
  const subs = SUBCATEGORIES[HOME_LIVING]!;

  it("has the ten subcategories, each with item types and unique slugs", () => {
    expect(subs.map((s) => s.name)).toEqual([
      "Bedding & Mattress",
      "Home Decoration",
      "Curtains & Window Accessories",
      "Living Room & Floor",
      "Bathroom Essentials",
      "Kitchen & Dining",
      "Storage & Organization",
      "Lighting",
      "Cleaning & Utility",
      "Fragrance & Aroma",
    ]);
    expect(new Set(subs.map((s) => s.slug)).size).toBe(10);
    for (const s of subs) {
      expect(s.items.length).toBeGreaterThan(0);
      expect(new Set(s.items.map((i) => i.slug)).size).toBe(s.items.length);
    }
  });

  it("checks a listing's subcategory and item", () => {
    const bed = subs[0]!;
    const mattress = bed.items.find((i) => i.name === "Cotton Mattress")!;
    expect(checkHierarchy(HOME_LIVING, bed.slug, mattress.slug)).toEqual({
      subcategory: bed.slug,
      item_type: mattress.slug,
    });
    expect(checkHierarchy(HOME_LIVING, null, null)).toEqual({ error: "Pick a subcategory." });
    expect(checkHierarchy(HOME_LIVING, bed.slug, "nope")).toEqual({
      error: "Pick the type of item.",
    });
    expect(checkHierarchy("electronics", bed.slug, mattress.slug)).toEqual({
      subcategory: null,
      item_type: null,
    });
    expect(checkHierarchy(HOME_LIVING, "__proto__", "x")).toHaveProperty("error");
    expect(hierarchyLabel(HOME_LIVING, bed.slug, mattress.slug)).toBe(
      "Bedding & Mattress › Cotton Mattress",
    );
  });

  it("offers cotton weight pricing only for cotton-filled items", () => {
    expect(allowsCottonWeight(HOME_LIVING, "cotton-mattress")).toBe(true);
    expect(allowsCottonWeight(HOME_LIVING, "pillow")).toBe(true);
    expect(allowsCottonWeight(HOME_LIVING, "bedsheet")).toBe(false);
    expect(allowsCottonWeight("electronics", "pillow")).toBe(false);
    expect(allowsCottonWeight(HOME_LIVING, null)).toBe(false);
    expect(parseWeight("2.5 kg")).toEqual({ kg: 2.5 });
    expect(parseWeight("3")).toEqual({ kg: 3 });
    expect(parseWeight("0 kg")).toBeNull();
    expect(parseWeight("101 kg")).toBeNull();
    expect(parseWeight("heavy")).toBeNull();
  });
});

describe("delivery time", () => {
  const settings = {
    max_days: 3,
    delay: null,
    same_day: { enabled: true, cutoff: "15:00", zones: ["dattapara"], products: "all" as const },
  };
  const at = (hhmm: string, extra: object = {}) =>
    orderPromise(settings, {
      at: dhaka(hhmm),
      method: "delivery",
      zone: "dattapara",
      productIds: ["p1"],
      ...extra,
    });

  it("works in Dhaka time, the cutoff minute itself being too late", () => {
    expect(dhakaDate(new Date("2026-12-12T19:00:00Z"))).toBe("2026-12-13");
    expect(beforeCutoff("15:00", dhaka("14:59"))).toBe(true);
    expect(beforeCutoff("15:00", dhaka("15:00"))).toBe(false);
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });

  it("guarantees the max days and same-day before the cutoff only", () => {
    expect(at("10:00")).toEqual({
      max_days: 3,
      deliver_by: "2026-12-16",
      delay: null,
      same_day: true,
      same_day_cutoff: "15:00",
    });
    expect(at("15:00").same_day).toBe(false);
    expect(at("22:30").same_day).toBe(false);
  });

  it("covers only the chosen zones and products, never pickup", () => {
    expect(at("10:00", { zone: "khagan" }).same_day).toBe(false);
    expect(at("10:00", { method: "pickup", zone: null }).same_day).toBe(false);
    const only = { ...settings.same_day, products: ["p1"] };
    expect(sameDayCovers(only, ["p1"], "dattapara")).toBe(true);
    expect(sameDayCovers(only, ["p1", "p2"], "dattapara")).toBe(false);
    expect(sameDayCovers({ ...only, zones: [] }, ["p1"], null)).toBe(true);
  });

  it("a delay notice suspends the guarantee and same-day delivery until it ends", () => {
    const delayed = { ...settings, delay: { message: "Eid holidays", until: "2026-12-14" } };
    expect(activeDelay(delayed, dhaka("10:00"))).toEqual(delayed.delay);
    const p = orderPromise(delayed, {
      at: dhaka("10:00"),
      method: "delivery",
      zone: "dattapara",
      productIds: ["p1"],
    });
    expect(p).toMatchObject({ deliver_by: null, same_day: false, delay: delayed.delay });
    expect(activeDelay(delayed, new Date("2026-12-15T10:00:00+06:00"))).toBeNull();
  });

  it("promises nothing the seller didn't set", () => {
    expect(
      orderPromise(null, { at: dhaka("10:00"), method: "delivery", zone: null, productIds: [] }),
    ).toEqual({
      max_days: null,
      deliver_by: null,
      delay: null,
      same_day: false,
      same_day_cutoff: null,
    });
  });
});

describe("administrative profile", () => {
  const ok = {
    full_name: "  Nafi   Rahman ",
    phone: "+8801712345678",
    university_slug: "diu",
    department: "CSE",
    affiliation: "faculty",
    id_number: "EMP-1024",
  };
  it("normalises a valid profile", () => {
    expect(checkStaffProfile(ok, ["diu"])).toEqual({
      value: { ...ok, full_name: "Nafi Rahman", phone: "01712345678" },
    });
  });
  it("rejects missing or invalid fields", () => {
    for (const bad of [
      { ...ok, full_name: "" },
      { ...ok, phone: "0171234" },
      { ...ok, university_slug: "elsewhere" },
      { ...ok, affiliation: "" },
      { ...ok, id_number: "a b" },
      { ...ok, department: 5 },
    ])
      expect(checkStaffProfile(bad, ["diu"])).toHaveProperty("error");
  });
});
