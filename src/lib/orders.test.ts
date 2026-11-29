import { describe, expect, it } from "vitest";
import { normalizeOrderStatus } from "@shared/types";
import { allowedOrderStatuses, isFinalOrderStatus, orderStatuses } from "@/lib/orders";

describe("order status transitions", () => {
  it("has exactly three statuses", () => {
    expect(orderStatuses).toEqual(["confirmed", "delivered", "cancelled"]);
  });
  it("a confirmed order can be delivered or cancelled", () => {
    expect(allowedOrderStatuses("confirmed")).toEqual(["confirmed", "delivered", "cancelled"]);
  });
  it("locks final states", () => {
    expect(allowedOrderStatuses("delivered")).toEqual(["delivered"]);
    expect(allowedOrderStatuses("cancelled")).toEqual(["cancelled"]);
    expect(isFinalOrderStatus("delivered")).toBe(true);
    expect(isFinalOrderStatus("cancelled")).toBe(true);
    expect(isFinalOrderStatus("confirmed")).toBe(false);
  });
  it("treats old pending/processing/shipped orders as confirmed", () => {
    for (const s of ["pending", "processing", "shipped", "confirmed"])
      expect(normalizeOrderStatus(s)).toBe("confirmed");
    expect(normalizeOrderStatus("delivered")).toBe("delivered");
    expect(normalizeOrderStatus("cancelled")).toBe("cancelled");
  });
});
