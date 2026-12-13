import { OrderFulfillment, OrderTotals } from "@/components/commerce/OrderFulfillment";
import { OrderSameDay } from "@/components/commerce/OrderSameDay";
import { ComplaintButton } from "@/components/complaints/ComplaintButton";
import { OrderPaymentInfo } from "@/components/commerce/OrderPaymentInfo";
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { SellerShell, SellerPlaceholder } from "@/components/seller/SellerShell";
import { ItemThumb } from "@/components/commerce/ItemThumb";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiPost } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  allowedOrderStatuses,
  isFinalOrderStatus,
  orderStatuses,
  orderStatusMeta,
  shortOrderId,
  useSellerOrders,
  type OrderStatus,
} from "@/lib/orders";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useUniversities } from "@/lib/seller";

export const Route = createFileRoute("/sell/dashboard/orders")({
  validateSearch: (s: Record<string, unknown>): { order?: string } =>
    typeof s["order"] === "string" ? { order: s["order"] } : {},
  component: SellerOrders,
});

function SellerOrders() {
  const { user } = useAuth();
  const { data: orders = [], isLoading } = useSellerOrders(user?.id);
  const [filter, setFilter] = useState<OrderStatus | "all">("all");
  const queryClient = useQueryClient();
  const { order: focusId } = Route.useSearch();
  const { data: universities = [] } = useUniversities();

  useEffect(() => {
    if (!focusId || orders.length === 0) return;
    document
      .getElementById(`order-${focusId}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusId, orders.length]);

  const update = useMutation({
    mutationFn: async (v: { id: string; status: OrderStatus }) => {
      await apiPost(`/seller/orders/${v.id}/status`, { status: v.status });
    },
    onSuccess: () => {
      toast.success("Order status updated");
      void queryClient.invalidateQueries({ queryKey: ["seller-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["buyer-orders"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update order."),
  });

  const visible = filter === "all" ? orders : orders.filter((o) => o.status === filter);

  return (
    <SellerShell title="Orders">
      {isLoading ? (
        <div className="grid place-items-center py-10">
          <Loader2 className="size-5 animate-spin text-primary" />
        </div>
      ) : orders.length === 0 ? (
        <SellerPlaceholder
          title="No orders yet"
          description="Orders placed for your store's products will appear here with their status and buyer details."
        />
      ) : (
        <>
          <div className="mb-3 flex gap-2 overflow-x-auto">
            {(["all", ...orderStatuses] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFilter(s)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold",
                  filter === s
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {s === "all" ? "All" : orderStatusMeta[s].label} (
                {s === "all" ? orders.length : orders.filter((o) => o.status === s).length})
              </button>
            ))}
          </div>
          <ul className="space-y-3">
            {visible.map((order) => (
              <li
                key={order.id}
                id={`order-${order.id}`}
                className={cn("card-surface p-4", focusId === order.id && "ring-2 ring-primary")}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{shortOrderId(order.id)}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(order.created_at).toLocaleString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <Select
                    value={order.status}
                    onValueChange={(v) => {
                      const next = v as OrderStatus;
                      if (next === order.status) return;
                      if (
                        next === "cancelled" &&
                        !window.confirm("Cancel this order? This cannot be undone.")
                      )
                        return;
                      update.mutate({ id: order.id, status: next });
                    }}
                    disabled={update.isPending || isFinalOrderStatus(order.status)}
                  >
                    <SelectTrigger
                      className={cn(
                        "h-8 w-36 text-xs font-semibold",
                        orderStatusMeta[order.status].className,
                      )}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {allowedOrderStatuses(order.status).map((s) => (
                        <SelectItem key={s} value={s}>
                          {orderStatusMeta[s].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <ul className="mt-3 space-y-2">
                  {order.order_items.map((item) => (
                    <li key={item.id} className="flex items-center gap-3">
                      <ItemThumb
                        path={item.product_image}
                        alt={item.product_name}
                        className="size-12"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{item.product_name}</p>
                        {item.variant_label && (
                          <p className="truncate text-xs font-medium text-muted-foreground">
                            {item.variant_label}
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          Qty {item.quantity} × {formatPrice(Number(item.unit_price))}
                        </p>
                      </div>
                      <p className="text-sm font-semibold">
                        {formatPrice(Number(item.line_total))}
                      </p>
                    </li>
                  ))}
                </ul>

                <dl className="mt-3 grid gap-2 rounded-xl bg-muted/60 p-3 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-muted-foreground">Customer</dt>
                    <dd className="font-semibold">{order.customer_name}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Phone</dt>
                    <dd className="font-semibold">{order.customer_phone}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">University</dt>
                    <dd className="font-semibold">
                      {universities.find((u) => u.slug === order.university_slug)?.name ??
                        order.university_slug}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">Delivery</dt>
                    <dd>
                      <OrderFulfillment order={order} />
                      <OrderSameDay order={order} as="seller" />
                    </dd>
                  </div>
                  {order.note && (
                    <div className="sm:col-span-2">
                      <dt className="text-muted-foreground">Note</dt>
                      <dd className="font-semibold">{order.note}</dd>
                    </div>
                  )}
                </dl>
                <OrderPaymentInfo order={order} seller />
                <div className="mt-2 flex flex-wrap justify-end gap-3">
                  <ComplaintButton targetType="order" targetId={order.id} />
                  <ComplaintButton targetType="buyer" targetId={order.id} />
                </div>

                <div className="mt-3 space-y-1 text-xs">
                  <OrderTotals order={order} label="Order total" />
                  {order.refunded_amount > 0 && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Refunded to the buyer</span>
                        <span className="font-semibold">{formatPrice(order.refunded_amount)}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Recorded by CampusCart. Your earnings count{" "}
                        {formatPrice(Math.max(0, order.subtotal - order.refunded_amount))} for this
                        order.
                      </p>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </SellerShell>
  );
}
