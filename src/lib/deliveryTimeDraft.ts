import {
  CUTOFF_RE,
  MAX_DELIVERY_DAYS,
  MIN_DELIVERY_DAYS,
  type DeliveryTimeSettings,
} from "@shared/deliveryTime";

/** The seller's delivery-time form state (store settings). */
export interface DeliveryTimeDraft {
  maxDays: string;
  delayOn: boolean;
  delayMessage: string;
  delayUntil: string;
  sameDayOn: boolean;
  cutoff: string;
  /** empty = every zone the store delivers to */
  zones: string[];
  allProducts: boolean;
  products: string[];
}

export function deliveryTimeDraft(s: DeliveryTimeSettings | null | undefined): DeliveryTimeDraft {
  return {
    maxDays: s?.max_days ? String(s.max_days) : "",
    delayOn: !!s?.delay,
    delayMessage: s?.delay?.message ?? "",
    delayUntil: s?.delay?.until ?? "",
    sameDayOn: !!s?.same_day?.enabled,
    cutoff: s?.same_day?.cutoff ?? "15:00",
    zones: s?.same_day?.zones ?? [],
    allProducts: !s?.same_day || s.same_day.products === "all",
    products: s?.same_day && s.same_day.products !== "all" ? s.same_day.products : [],
  };
}

/** The PATCH /seller/store body, or a message for the seller. The API checks it all again. */
export function deliveryTimePayload(d: DeliveryTimeDraft): DeliveryTimeSettings | string {
  let maxDays: number | null = null;
  if (d.maxDays.trim()) {
    const n = Number(d.maxDays);
    if (!Number.isInteger(n) || n < MIN_DELIVERY_DAYS || n > MAX_DELIVERY_DAYS)
      return `Delivery days must be a whole number from ${MIN_DELIVERY_DAYS} to ${MAX_DELIVERY_DAYS}.`;
    maxDays = n;
  }
  if (d.delayOn) {
    if (d.delayMessage.trim().length < 5) return "Say briefly why delivery is delayed.";
    if (!d.delayUntil) return "Pick the last day of the delay.";
  }
  if (d.sameDayOn) {
    if (!CUTOFF_RE.test(d.cutoff)) return "Set a same-day cutoff time.";
    if (!d.allProducts && d.products.length === 0)
      return "Pick the products that can be delivered the same day, or choose all products.";
  }
  return {
    max_days: maxDays,
    delay: d.delayOn ? { message: d.delayMessage.trim(), until: d.delayUntil } : null,
    same_day: d.sameDayOn
      ? {
          enabled: true,
          cutoff: d.cutoff,
          zones: d.zones,
          products: d.allProducts ? "all" : d.products,
        }
      : null,
  };
}
