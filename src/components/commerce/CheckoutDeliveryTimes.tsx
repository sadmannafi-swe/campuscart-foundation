import { orderPromise, sameDayOffer } from "@shared/deliveryTime";
import type { StorePaymentOptions } from "@shared/sellerPayments";
import { OrderPromise } from "@/components/commerce/DeliveryEstimate";
import type { CartItem } from "@/lib/cart";

/**
 * Checkout: the delivery promise each store's order would get if placed now, worked out
 * with the same rules the API applies when it saves the order (shared/deliveryTime.ts).
 * The API decides; this is the preview. Hidden when no store in the order set a promise.
 */
export function CheckoutDeliveryTimes({
  stores,
  items,
  method,
  zone,
}: {
  stores: StorePaymentOptions[];
  items: CartItem[];
  method: "delivery" | "pickup";
  zone: string | null;
}) {
  const now = new Date();
  const rows = stores
    .filter((s) => s.delivery_time)
    .map((s) => {
      const productIds = items.filter((i) => i.storeId === s.store_id).map((i) => i.productId);
      const promise = orderPromise(s.delivery_time, { at: now, method, zone, productIds });
      const offered = sameDayOffer(s.delivery_time, now);
      return { s, promise, offered };
    })
    .filter(({ promise, offered }) => promise.max_days || promise.delay || offered);
  if (rows.length === 0) return null;
  return (
    <section className="card-surface space-y-3 p-4" aria-label="Delivery time">
      <h2 className="text-base font-semibold">Delivery time</h2>
      {rows.map(({ s, promise, offered }) => (
        <div key={s.store_id} className="space-y-1">
          {rows.length > 1 && <p className="text-xs font-semibold">{s.store_name}</p>}
          <OrderPromise promise={promise} />
          {offered && !promise.same_day && (
            <p className="text-xs text-muted-foreground">
              {method === "pickup"
                ? "Same-day delivery isn't available for pickup."
                : !zone
                  ? "Choose your area to see if same-day delivery applies."
                  : "This order doesn't qualify for same-day delivery (cutoff, area or items). You can ask the seller for it after ordering."}
            </p>
          )}
        </div>
      ))}
    </section>
  );
}
