import { describe, expect, it } from "vitest";
import { deliveryDraft, deliveryPayload, deliveryProblems } from "./deliveryDraft";

describe("delivery draft (store setup)", () => {
  it("is not Free by default: an empty charge must be filled or Free chosen", () => {
    const d = deliveryDraft(null);
    expect(d.zones["dattapara"]).toEqual({ charge: "", free: false, active: true });
    expect(d.halls["yksg_1"]).toEqual({ charge: "", free: false, active: true });
    expect(deliveryProblems(d).join(" ")).toMatch(/Dattapara/);
  });
  it("saves Free as 0 only when chosen, and a typed charge as its number", () => {
    const d = deliveryDraft(null);
    for (const k of Object.keys(d.zones)) d.zones[k] = { charge: "30", free: false, active: true };
    d.zones["khagan"] = { charge: "", free: true, active: true };
    d.hallSharedOn = true;
    d.hallShared = { charge: "20", free: false, active: true };
    expect(deliveryProblems(d)).toEqual([]);
    const p = deliveryPayload(d);
    expect(p.zones!["khagan"]).toEqual({ charge: 0, free: true, active: true });
    expect(p.zones!["dattapara"]).toEqual({ charge: 30, free: false, active: true });
    expect(p.hall_shared).toEqual({ charge: 20, free: false });
  });
  it("needs per-hall charges when the shared charge is off; 0 is not a charge", () => {
    const d = deliveryDraft(null);
    for (const k of Object.keys(d.zones)) d.zones[k] = { charge: "30", free: false, active: true };
    d.halls["yksg_1"] = { charge: "0", free: false, active: true };
    expect(deliveryProblems(d).join(" ")).toMatch(/YKSG - 1/);
  });
  it("round-trips saved settings, including the shared hall charge", () => {
    const d = deliveryDraft({ hall_shared: { charge: 0, free: true } });
    expect(d.hallSharedOn).toBe(true);
    expect(d.hallShared.free).toBe(true);
  });
});
