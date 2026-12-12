import { MapPin, Store, Truck } from "lucide-react";
import type { Order } from "@shared/types";
import { PICKUP_ADDRESS } from "@shared/delivery";
import { formatPrice } from "@/lib/format";

/** How the order reaches the buyer: pickup point, or delivery zone / hall / address. */
export function OrderFulfillment({ order }: { order: Order }) {
  const f = order.fulfillment;
  if (f?.method === "pickup")
    return (
      <p className="flex items-start gap-1.5 text-xs" data-testid="order-fulfillment">
        <Store className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>
          <span className="font-semibold">Pickup</span>
          <span className="text-muted-foreground"> · {PICKUP_ADDRESS}</span>
        </span>
      </p>
    );
  return (
    <p className="flex items-start gap-1.5 text-xs" data-testid="order-fulfillment">
      {f ? (
        <Truck className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
      ) : (
        <MapPin className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
      )}
      <span>
        <span className="font-semibold">
          Delivery{f?.zone_name ? ` · ${f.zone_name}` : ""}
          {f?.hall ? ` · ${f.hall}` : ""}
        </span>
        <span className="block text-muted-foreground">{order.delivery_address}</span>
      </span>
    </p>
  );
}

/** Product subtotal, delivery charge and order total. */
export function OrderTotals({ order, label = "Total" }: { order: Order; label?: string }) {
  const shipping = Number(order.shipping_fee ?? 0);
  const total = Number(order.total ?? Number(order.subtotal) + shipping);
  return (
    <>
      <div className="flex justify-between">
        <span className="text-muted-foreground">Product total</span>
        <span className="font-semibold">{formatPrice(Number(order.subtotal))}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-muted-foreground">
          {order.fulfillment?.method === "pickup" ? "Pickup" : "Delivery charge"}
        </span>
        <span className="font-semibold">{shipping > 0 ? formatPrice(shipping) : "Free"}</span>
      </div>
      <div className="flex justify-between text-sm font-semibold">
        <span>{label}</span>
        <span>{formatPrice(total)}</span>
      </div>
    </>
  );
}
