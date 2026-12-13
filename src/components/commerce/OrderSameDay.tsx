import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Zap } from "lucide-react";
import { toast } from "sonner";
import type { Order } from "@shared/types";
import { Button } from "@/components/ui/button";
import { OrderPromise } from "@/components/commerce/DeliveryEstimate";
import { apiPost } from "@/lib/api";

/**
 * An order's delivery promise, plus same-day delivery by agreement: for an order in
 * progress that didn't qualify by itself, either side may ask for same-day delivery and
 * the other side confirms or declines. The API checks every step (who, when, state).
 */
export function OrderSameDay({ order, as }: { order: Order; as: "buyer" | "seller" }) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const act = useMutation({
    mutationFn: (body: { action: "request" | "confirm" | "decline"; note?: string }) =>
      apiPost<Order>(`/orders/${order.id}/same-day`, body),
    onSuccess: (_d, body) => {
      toast.success(
        body.action === "request"
          ? "Same-day delivery requested."
          : body.action === "confirm"
            ? "Same-day delivery confirmed."
            : "Request declined.",
      );
      setAsking(false);
      setNote("");
      void queryClient.invalidateQueries({ queryKey: ["buyer-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["seller-orders"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update."),
  });

  const promise = order.delivery_promise ?? null;
  const sd = order.same_day ?? null;
  const canArrange =
    order.status === "confirmed" && order.fulfillment?.method !== "pickup" && !promise?.same_day;
  const other = as === "buyer" ? "seller" : "buyer";

  return (
    <div className="space-y-1.5" data-testid="order-same-day">
      <OrderPromise promise={promise} />
      {sd && (
        <p className="flex items-start gap-1.5 text-xs">
          <Zap className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span>
            {sd.status === "confirmed" ? (
              <span className="font-semibold text-primary">
                Same-day delivery agreed by buyer and seller
              </span>
            ) : sd.status === "declined" ? (
              <span className="text-muted-foreground">
                Same-day delivery was requested by the {sd.requested_by} and declined.
              </span>
            ) : sd.requested_by === as ? (
              <span className="text-muted-foreground">
                You asked for same-day delivery — waiting for the {other} to confirm.
              </span>
            ) : (
              <span className="font-semibold">
                The {sd.requested_by} asks for same-day delivery.
              </span>
            )}
            {sd.note && <span className="block text-muted-foreground">“{sd.note}”</span>}
          </span>
        </p>
      )}
      {canArrange && sd?.status === "requested" && sd.requested_by !== as && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={act.isPending}
            onClick={() => act.mutate({ action: "confirm" })}
          >
            Confirm same-day
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={act.isPending}
            onClick={() => act.mutate({ action: "decline" })}
          >
            Decline
          </Button>
        </div>
      )}
      {canArrange && (!sd || sd.status === "declined") && !asking && (
        <button
          type="button"
          className="text-xs font-semibold text-primary hover:underline"
          onClick={() => setAsking(true)}
        >
          Ask the {other} for same-day delivery
        </button>
      )}
      {asking && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            act.mutate({ action: "request", ...(note.trim() ? { note: note.trim() } : {}) });
          }}
        >
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={200}
            placeholder="Optional note, e.g. I'm in the hall after 6 PM"
            aria-label="Note for the same-day request"
            className="h-9 min-w-48 flex-1 rounded-[10px] border border-input bg-surface px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm"
          />
          <Button size="sm" type="submit" disabled={act.isPending}>
            Send request
          </Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => setAsking(false)}>
            Cancel
          </Button>
        </form>
      )}
    </div>
  );
}
