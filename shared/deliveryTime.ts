/**
 * Delivery time: the store's guaranteed delivery days, an exceptional-delay notice, and
 * same-day delivery (a cutoff time, the zones and the products it covers). Shared by
 * the seller settings, the store / product / checkout pages and the API, which decides
 * at checkout (in Dhaka time) whether an order qualifies for same-day delivery.
 *
 * Nothing here promises more than the seller set: while a delay notice is running the
 * guarantee is replaced by the notice and no order qualifies for same-day delivery.
 * After the cutoff an order never qualifies by itself; buyer and seller can still agree
 * on same-day delivery for it (see SameDayArrangement).
 */

export const MIN_DELIVERY_DAYS = 1;
export const MAX_DELIVERY_DAYS = 30;
export const DELAY_MESSAGE_MAX = 200;
/** A delay notice runs for at most this many days. */
export const MAX_DELAY_DAYS = 60;

/** Bangladesh has one time zone, UTC+6, without daylight saving. */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;

export interface SameDaySettings {
  enabled: boolean;
  /** "HH:MM", 24-hour, Dhaka time: orders placed before it can qualify. */
  cutoff: string;
  /** Zone keys it covers (shared/delivery.ts); empty = every zone the store delivers to. */
  zones: string[];
  /** "all" products, or only these product ids. */
  products: "all" | string[];
}

export interface DelayNotice {
  message: string;
  /** Last day of the delay, "YYYY-MM-DD" (Dhaka). */
  until: string;
}

/** What a store saves. Every field is optional: nothing set = no promise shown. */
export interface DeliveryTimeSettings {
  /** The most days delivery takes under normal conditions. */
  max_days?: number | null;
  delay?: DelayNotice | null;
  same_day?: SameDaySettings | null;
}

/** The delivery promise copied onto an order when it is placed. */
export interface OrderDeliveryPromise {
  max_days: number | null;
  /** max_days after the order, "YYYY-MM-DD" (Dhaka); null without a guarantee or in a delay. */
  deliver_by: string | null;
  /** The seller's delay notice running when the order was placed. */
  delay: DelayNotice | null;
  /** The order qualified for same-day delivery by itself (placed before the cutoff). */
  same_day: boolean;
  /** The cutoff that applied, when the store offers same-day delivery. */
  same_day_cutoff: string | null;
}

export const SAME_DAY_STATUSES = ["requested", "confirmed", "declined"] as const;
export type SameDayStatus = (typeof SAME_DAY_STATUSES)[number];

/**
 * Same-day delivery agreed for an order that didn't qualify by itself: one side asks,
 * the other confirms (or declines). Both see it on the order.
 */
export interface SameDayArrangement {
  status: SameDayStatus;
  requested_by: "buyer" | "seller";
  requested_at: string;
  answered_at: string | null;
  note: string | null;
}

export const CUTOFF_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The calendar date in Dhaka, "YYYY-MM-DD". */
export function dhakaDate(at: Date): string {
  return new Date(at.getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/** Minutes since midnight in Dhaka. */
export function dhakaMinutes(at: Date): number {
  const d = new Date(at.getTime() + DHAKA_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

const cutoffMinutes = (cutoff: string) => {
  const [h, m] = cutoff.split(":").map(Number);
  return h! * 60 + m!;
};

/** "YYYY-MM-DD" plus whole days. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The delay notice that applies on `at` (its last day included), or null. */
export function activeDelay(
  s: DeliveryTimeSettings | null | undefined,
  at: Date,
): DelayNotice | null {
  const d = s?.delay;
  if (!d || !d.message.trim()) return null;
  return dhakaDate(at) <= d.until ? d : null;
}

/** Same-day delivery as the store offers it now (enabled and no delay running). */
export function sameDayOffer(
  s: DeliveryTimeSettings | null | undefined,
  at: Date,
): SameDaySettings | null {
  const sd = s?.same_day;
  if (!sd?.enabled || !CUTOFF_RE.test(sd.cutoff) || activeDelay(s, at)) return null;
  return sd;
}

/** Placed before the cutoff (Dhaka time)? An order at the cutoff minute is too late. */
export const beforeCutoff = (cutoff: string, at: Date) => dhakaMinutes(at) < cutoffMinutes(cutoff);

/** Does same-day delivery cover this product and zone (ignoring the time)? */
export function sameDayCovers(
  sd: SameDaySettings,
  productIds: string[],
  zone: string | null,
): boolean {
  if (sd.zones.length > 0 && (!zone || !sd.zones.includes(zone))) return false;
  if (sd.products !== "all") {
    const allowed = sd.products;
    if (productIds.some((id) => !allowed.includes(id))) return false;
  }
  return true;
}

/**
 * The promise an order gets when it's placed: guaranteed days (unless a delay notice
 * runs), and same-day only when delivered to a covered zone, every product is covered
 * and it is placed before the cutoff. Pickup orders never get same-day delivery.
 */
export function orderPromise(
  s: DeliveryTimeSettings | null | undefined,
  input: { at: Date; method: "delivery" | "pickup"; zone: string | null; productIds: string[] },
): OrderDeliveryPromise {
  const delay = activeDelay(s, input.at);
  const maxDays = s?.max_days ?? null;
  const sd = sameDayOffer(s, input.at);
  const sameDay =
    !!sd &&
    input.method === "delivery" &&
    sameDayCovers(sd, input.productIds, input.zone) &&
    beforeCutoff(sd.cutoff, input.at);
  return {
    max_days: maxDays,
    deliver_by: maxDays && !delay ? addDays(dhakaDate(input.at), maxDays) : null,
    delay,
    same_day: sameDay,
    same_day_cutoff: sd?.cutoff ?? null,
  };
}

/** "3:00 PM" from "15:00". */
export function formatCutoff(cutoff: string): string {
  if (!CUTOFF_RE.test(cutoff)) return cutoff;
  const [h, m] = cutoff.split(":").map(Number);
  const suffix = h! >= 12 ? "PM" : "AM";
  const hour = h! % 12 || 12;
  return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

export const daysText = (n: number) => (n === 1 ? "1 day" : `${n} days`);

/** "12 Dec 2026" from "2026-12-12". */
export function formatDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
