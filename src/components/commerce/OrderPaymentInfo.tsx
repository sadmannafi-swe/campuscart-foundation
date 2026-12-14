import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { Order } from "@shared/types";
import { ACCOUNT_TYPE_ACTION, ACCOUNT_TYPE_LABEL, WALLET_LABEL } from "@shared/sellerPayments";
import { PaymentDecisionButtons } from "@/components/payments/PaymentDecision";
import { formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS: Record<string, { label: string; className: string }> = {
  pending_verification: {
    label: "Awaiting seller verification",
    className: "bg-warning/15 text-warning",
  },
  verified: { label: "Paid · verified by seller", className: "bg-accent/15 text-accent" },
  rejected: {
    label: "Payment rejected by seller",
    className: "bg-destructive/10 text-destructive",
  },
};

/**
 * How an order is paid. Orders without online payment (and older orders) are cash on
 * delivery. `seller` adds Verify / Reject (with a reason): the only way a payment
 * becomes "paid". Buyers see the reason when a payment was rejected.
 */
export function OrderPaymentInfo({ order, seller = false }: { order: Order; seller?: boolean }) {
  const qc = useQueryClient();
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
        <dt className="text-muted-foreground">Screenshot</dt>
        <dd>{p.has_proof ? "Uploaded" : "Not uploaded"}</dd>
      </dl>
      {p.status === "rejected" && (
        <div
          className="mt-2 rounded-md bg-destructive/10 p-2 text-destructive"
          data-testid="payment-rejection"
        >
          <p className="font-semibold">Reason: {p.rejection_reason || "not given"}</p>
          {!seller && (
            <p className="mt-1 text-foreground">
              If you did pay, message the seller with your TrxID. You can also cancel this order or
              report a problem below.
            </p>
          )}
        </div>
      )}
      {seller && p.status === "pending_verification" && (
        <div className="mt-3 space-y-2">
          <PaymentDecisionButtons
            size="sm"
            target={{
              orderId: order.id,
              method: p.method,
              amount: Number(p.amount ?? order.total),
              trxId: p.trx_id ?? "",
              payerNumber: p.payer_number ?? null,
            }}
            onDone={() => void qc.invalidateQueries({ queryKey: ["seller-orders"] })}
          />
          <p className="text-[11px] text-muted-foreground">
            Check your {WALLET_LABEL[p.method]} statement for this TrxID, amount and sender number
            before verifying.{" "}
            <Link
              to="/sell/dashboard/payment-verification"
              className="font-semibold text-primary hover:underline"
            >
              Open Payment Verification
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
