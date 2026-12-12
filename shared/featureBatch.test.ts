import { describe, expect, it } from "vitest";
import { cashoutQuote } from "./sellerPayments";
import {
  commonZones,
  customZoneKey,
  quoteDelivery,
  storeZones,
  PICKUP_ADDRESS,
  type DeliverySettings,
} from "./delivery";
import { normalizePhone, normalizeUrl, visibleLinks } from "./storeContact";
import { validatePopularSearches } from "./popularSearches";
import { isNewListing, NEW_LISTING_MS } from "./catalog";

describe("cash-out charge (personal Send Money)", () => {
  it("adds 1.85% for bKash and 1.5% for Nagad, rounded up to whole taka", () => {
    expect(cashoutQuote("bkash", "personal", 1000)).toEqual({
      base: 1000,
      charge: 19,
      total: 1019, // 1018.5 → 1019
      applies: true,
    });
    expect(cashoutQuote("nagad", "personal", 1000)).toMatchObject({ total: 1015, charge: 15 });
    expect(cashoutQuote("bkash", "personal", 1120).total).toBe(1141); // 1140.72
    expect(cashoutQuote("nagad", "personal", 200).total).toBe(203); // exactly 203
    expect(cashoutQuote("bkash", "personal", 1).total).toBe(2); // 1.0185 → 2
  });

  it("never adds anything for agent or merchant accounts, and totals are whole taka", () => {
    for (const t of ["agent", "merchant"] as const)
      expect(cashoutQuote("bkash", t, 1000)).toEqual({
        base: 1000,
        charge: 0,
        total: 1000,
        applies: false,
      });
    for (let amount = 1; amount < 3000; amount += 37) {
      const q = cashoutQuote("bkash", "personal", amount);
      expect(Number.isInteger(q.total)).toBe(true);
      expect(q.total).toBeGreaterThanOrEqual(amount * 1.0185 - 1e-9);
      expect(q.total - amount * 1.0185).toBeLessThan(1);
    }
  });
});

describe("delivery zones", () => {
  it("an unconfigured store delivers free to every default zone and offers pickup", () => {
    const zones = storeZones(undefined);
    expect(zones.map((z) => z.key)).toEqual([
      "hall",
      "dattapara",
      "changaon",
      "model_town",
      "khagan",
      "akrain",
      "paragram",
      "torque_fashion",
      "others",
    ]);
    expect(zones.find((z) => z.key === "hall")!.halls!.map((h) => h.name)).toEqual([
      "YKSG - 1",
      "YKSG - 2",
      "YKSG - 3",
      "RASG - 1",
      "RASG - 2",
    ]);
    expect(zones.every((z) => z.charge === 0)).toBe(true);
    expect(quoteDelivery(undefined, { method: "pickup" })).toMatchObject({
      ok: true,
      charge: 0,
      address: `Pickup: ${PICKUP_ADDRESS}`,
    });
  });

  const settings: DeliverySettings = {
    zones: {
      dattapara: { charge: 30, free: false, active: true },
      khagan: { charge: 50, free: false, active: false },
      changaon: { charge: 40, free: true, active: true },
    },
    halls: {
      yksg_1: { charge: 20, free: false, active: true },
      rasg_2: { charge: 0, free: false, active: false },
    },
    custom: [{ id: "z1", name: "Ashulia Bazar", charge: 60, free: false, active: true }],
    pickup: false,
  };

  it("charges per zone and per hall; inactive zones and halls can't be chosen", () => {
    const q = (sel: Parameters<typeof quoteDelivery>[1]) => quoteDelivery(settings, sel, "Shop");
    expect(q({ method: "delivery", zone: "dattapara", address: "House 4, Road 2" })).toMatchObject({
      ok: true,
      charge: 30,
      address: "Dattapara — House 4, Road 2",
    });
    expect(q({ method: "delivery", zone: "changaon", address: "Near mosque" })).toMatchObject({
      ok: true,
      charge: 0,
    });
    expect(q({ method: "delivery", zone: "khagan", address: "abc" }).ok).toBe(false);
    expect(q({ method: "delivery", zone: "hall", hall: "yksg_1" })).toMatchObject({
      ok: true,
      charge: 20,
      hall: "YKSG - 1",
      address: "Hall — YKSG - 1",
    });
    expect(q({ method: "delivery", zone: "hall", hall: "rasg_2" }).ok).toBe(false);
    expect(
      q({ method: "delivery", zone: customZoneKey("Ashulia Bazar"), address: "Block C" }),
    ).toMatchObject({ ok: true, charge: 60 });
    // a non-hall zone needs an address; "Others" needs the typed location
    expect(q({ method: "delivery", zone: "dattapara", address: "" }).ok).toBe(false);
    expect(q({ method: "delivery", zone: "others", address: "Savar" })).toMatchObject({
      ok: true,
      address: "Others — Savar",
    });
    // this store turned pickup off
    expect(q({ method: "pickup" }).ok).toBe(false);
  });

  it("only zones every store delivers to are offered for a multi-store order", () => {
    const common = commonZones([storeZones(settings), storeZones(undefined)]);
    expect(common.map((z) => z.key)).not.toContain("khagan");
    expect(common.map((z) => z.key)).not.toContain(customZoneKey("Ashulia Bazar"));
    expect(common.find((z) => z.key === "hall")!.halls!.map((h) => h.key)).not.toContain("rasg_2");
  });
});

describe("store contact links", () => {
  it("validates phones and URLs and keeps social links on their own sites", () => {
    expect(normalizePhone("+880 1712-345678")).toBe("+8801712345678");
    expect(normalizePhone("abc")).toBeNull();
    expect(normalizeUrl("facebook.com/mystore", "facebook")).toBe("https://facebook.com/mystore");
    expect(normalizeUrl("https://evil.example/facebook.com", "facebook")).toBeNull();
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("https://user:pw@example.com")).toBeNull();
    expect(normalizeUrl("https://youtube.com/@shop", "youtube")).toBe("https://youtube.com/@shop");
  });

  it("shows only what the seller provided", () => {
    expect(visibleLinks({ facebook: "https://facebook.com/a" }).map((l) => l.kind)).toEqual([
      "facebook",
    ]);
    expect(visibleLinks(undefined)).toEqual([]);
  });
});

describe("popular searches", () => {
  it("refuses empty and duplicate terms, and trims", () => {
    expect(validatePopularSearches([" Notes ", "Jersey"])).toEqual({
      ok: true,
      terms: ["Notes", "Jersey"],
    });
    expect(validatePopularSearches(["Notes", "  "]).ok).toBe(false);
    expect(validatePopularSearches(["Notes", "notes"]).ok).toBe(false);
    expect(validatePopularSearches(Array.from({ length: 13 }, (_, i) => `t${i}`)).ok).toBe(false);
  });
});

describe("New badge", () => {
  it("lasts exactly 3 days from creation", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    expect(NEW_LISTING_MS).toBe(3 * 24 * 60 * 60 * 1000);
    expect(isNewListing(new Date(now - NEW_LISTING_MS + 1000).toISOString(), now)).toBe(true);
    expect(isNewListing(new Date(now - NEW_LISTING_MS).toISOString(), now)).toBe(false);
    expect(isNewListing(undefined, now)).toBe(false);
  });
});
