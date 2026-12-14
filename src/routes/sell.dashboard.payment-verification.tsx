import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Info, Loader2 } from "lucide-react";
import {
  VERIFICATION_LABEL,
  VERIFICATION_STATUSES,
  type VerificationStatus,
} from "@shared/paymentVerification";
import { SellerShell } from "@/components/seller/SellerShell";
import { PaymentDecisionButtons } from "@/components/payments/PaymentDecision";
import { PaymentDetails, PaymentSummaryCard } from "@/components/payments/PaymentRecord";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useSellerVerification, useSellerVerifications } from "@/lib/paymentVerification";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sell/dashboard/payment-verification")({
  component: PaymentVerificationPage,
});

const EMPTY: Record<VerificationStatus, string> = {
  pending_verification: "No payments waiting. New bKash/Nagad payments from buyers appear here.",
  verified: "Payments you verify will be listed here.",
  rejected: "Payments you reject will be listed here, with your reason.",
};

function PaymentVerificationPage() {
  const [tab, setTab] = useState<VerificationStatus>("pending_verification");
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isLoading, isError, refetch } = useSellerVerifications(tab);

  return (
    <SellerShell title="Payment Verification">
      <div className="flex items-start gap-2 rounded-xl border border-border bg-primary-soft/40 p-3 text-xs">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <p>
          Buyers who pay by bKash or Nagad send the money straight to your account and give you the
          TrxID. Open each payment, find that TrxID in your own wallet app, then{" "}
          <strong>Verify</strong> it, or <strong>Reject</strong> it with a reason. CampusCart
          doesn't check wallets or move money.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Payment status"
        className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
      >
        {VERIFICATION_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={tab === s}
            onClick={() => setTab(s)}
            className={cn(
              "flex flex-col items-center gap-0.5 rounded-lg px-2 py-2 text-xs font-medium transition-colors sm:flex-row sm:justify-center sm:gap-2 sm:text-sm",
              tab === s ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="text-center leading-tight">{VERIFICATION_LABEL[s]}</span>
            <span
              className={cn(
                "min-w-6 rounded-full px-1.5 text-[11px] font-semibold tabular-nums",
                s === "pending_verification" && (data?.counts[s] ?? 0) > 0
                  ? "bg-warning text-white"
                  : "bg-background/80",
              )}
              data-testid={`count-${s}`}
            >
              {data?.counts[s] ?? "·"}
            </span>
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-4">
        {isLoading ? (
          <div className="grid place-items-center py-12">
            <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
          </div>
        ) : isError ? (
          <div className="card-surface px-4 py-10 text-center text-sm">
            <p className="text-destructive">Couldn't load your payments.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-2 text-sm font-semibold text-primary hover:underline"
            >
              Try again
            </button>
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="card-surface px-4 py-12 text-center text-sm text-muted-foreground">
            {EMPTY[tab]}
          </div>
        ) : (
          <ul className="card-surface divide-y divide-border overflow-hidden">
            {data.items.map((item) => (
              <PaymentSummaryCard
                key={item.order_id}
                item={item}
                onOpen={() => setOpenId(item.order_id)}
              />
            ))}
          </ul>
        )}
      </div>

      <PaymentDialog orderId={openId} onClose={() => setOpenId(null)} />
    </SellerShell>
  );
}

function PaymentDialog({ orderId, onClose }: { orderId: string | null; onClose: () => void }) {
  const { data, isLoading, isError } = useSellerVerification(orderId);
  return (
    <Dialog open={!!orderId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Payment {data ? data.order_ref : ""}</DialogTitle>
          <DialogDescription>
            Compare these details with the payment in your wallet app.
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="grid place-items-center py-10">
            <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
          </div>
        ) : isError || !data ? (
          <p className="py-6 text-center text-sm text-destructive">
            Couldn't load this payment. Close and try again.
          </p>
        ) : (
          <>
            <PaymentDetails d={data} />
            {data.status === "pending_verification" && (
              <div className="sticky bottom-0 -mx-6 -mb-6 border-t border-border bg-background px-6 py-3">
                <PaymentDecisionButtons
                  target={{
                    orderId: data.order_id,
                    method: data.method,
                    amount: data.amount,
                    trxId: data.trx_id,
                    payerNumber: data.payer_number,
                  }}
                  onDone={onClose}
                />
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
