import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Order } from "@shared/types";
import { ACCOUNT_TYPE_ACTION, ACCOUNT_TYPE_LABEL, WALLET_LABEL } from "@shared/sellerPayments";
import { Button } from "@/components/ui/button";
import { apiPost } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS: Record<string, { label: string; className: string }> = {
  pending_verification: {
    label: "Awaiting seller verification",
    className: "bg-warning/15 text-warning",
  },
  verified: { label: "Paid · verified by seller", className: "bg-accent/15 text-accent" },
  rejected: {
    label: "Payment not found by seller",
    className: "bg-destructive/10 text-destructive",
  },
};

/**
 * How an order is paid. Orders without online payment (and older orders) are cash on
 * delivery. `seller` adds Verify / Reject: the only way a payment becomes "paid".
 */
export function OrderPaymentInfo({ order, seller = false }: { order: Order; seller?: boolean }) {
  const qc = useQueryClient();
  const act = useMutation({
    mutationFn: (action: "verify" | "reject") =>
      apiPost<Order>(`/seller/orders/${order.id}/payment`, { action }),
    onSuccess: (o) => {
      toast.success(
        o.payment?.status === "verified" ? "Payment verified" : "Payment marked as not received",
      );
      void qc.invalidateQueries({ queryKey: ["seller-orders"] });
      void qc.invalidateQueries({ queryKey: ["buyer-orders"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update the payment"),
  });

  const p = order.payment;
  if (!p || p.method === "cod")
    return (
      <p className="mt-3 text-xs">
        <span className="text-muted-foreground">Payment: </span>
        <span className="font-semibold">Cash on Delivery</span>
      </p>
    );
  const st = STATUS[p.status];
  return (
    <div className="mt-3 rounded-lg border border-border p-3 text-xs" data-testid="order-payment">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">
          {WALLET_LABEL[p.method]} · {formatPrice(Number(p.amount ?? 0))}
        </span>
        {st && (
          <span className={cn("rounded-full px-2 py-0.5 font-semibold", st.className)}>
            {st.label}
          </span>
        )}
      </div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {Number(p.cashout_charge ?? 0) > 0 && (
          <>
            <dt className="text-muted-foreground">Includes</dt>
            <dd className="font-semibold" data-testid="order-cashout">
              {formatPrice(Number(p.amount ?? 0) - Number(p.base_amount ?? 0))} cash-out charge
            </dd>
          </>
        )}
        <dt className="text-muted-foreground">TrxID</dt>
        <dd className="font-semibold tabular-nums">{p.trx_id}</dd>
        {p.payer_number && (
          <>
            <dt className="text-muted-foreground">Paid from</dt>
            <dd className="font-semibold tabular-nums">{p.payer_number}</dd>
          </>
        )}
        {p.account_type && (
          <>
            <dt className="text-muted-foreground">Paid to</dt>
            <dd className="font-semibold">
              {p.account_number} ({ACCOUNT_TYPE_LABEL[p.account_type]} ·{" "}
              {ACCOUNT_TYPE_ACTION[p.account_type]})
            </dd>
          </>
        )}
      </dl>
      {seller && p.status === "pending_verification" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" disabled={act.isPending} onClick={() => act.mutate("verify")}>
            Verify payment
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={act.isPending}
            onClick={() => {
              if (window.confirm("Mark this payment as not received?")) act.mutate("reject");
            }}
          >
            Not received
          </Button>
          <p className="w-full text-[11px] text-muted-foreground">
            Check your {WALLET_LABEL[p.method]} statement for this TrxID, amount and sender number
            before verifying.
          </p>
        </div>
      )}
    </div>
  );
}
