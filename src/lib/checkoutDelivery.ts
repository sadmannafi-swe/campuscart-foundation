import type { DeliveryZoneOption, FulfillmentMethod } from "@shared/delivery";
import { formatPrice } from "@/lib/format";

export interface CheckoutDeliveryState {
  method: FulfillmentMethod;
  zone: string;
  hall: string;
  address: string;
}

export const chargeText = (free: boolean, charge: number) =>
  free || charge === 0 ? "Free" : formatPrice(charge);

/**
 * One store's charge for the chosen zone (and hall), from the zones it publishes — a
 * preview only: the server recalculates the charge from the store's saved settings.
 * null = the store doesn't deliver there (or nothing is chosen yet).
 */
export function storeCharge(
  zones: DeliveryZoneOption[] | undefined,
  sel: CheckoutDeliveryState,
): number | null {
  if (sel.method === "pickup") return 0;
  const z = zones?.find((o) => o.key === sel.zone);
  if (!z) return null;
  if (z.kind === "hall") {
    const h = z.halls?.find((o) => o.key === sel.hall);
    return h ? (h.free ? 0 : h.charge) : null;
  }
  return z.free ? 0 : z.charge;
}

/** What's still missing before the order can be placed (null = ready). */
export function deliveryProblem(
  sel: CheckoutDeliveryState,
  zones: DeliveryZoneOption[],
): string | null {
  if (sel.method === "pickup") return null;
  const z = zones.find((o) => o.key === sel.zone);
  if (!z) return "Choose your delivery area.";
  if (z.kind === "hall")
    return z.halls?.some((h) => h.key === sel.hall) ? null : "Choose your hall.";
  if (sel.address.trim().length < 3)
    return z.kind === "others" ? "Type your location." : "Enter your detailed address.";
  return null;
}
