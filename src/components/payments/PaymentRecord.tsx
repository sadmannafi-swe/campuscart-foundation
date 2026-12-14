import { useState } from "react";
import { CheckCircle2, Clock, ImageOff, Maximize2, ShieldCheck, XCircle } from "lucide-react";
import {
  VERIFICATION_LABEL,
  type PaymentHistoryEntry,
  type PaymentVerificationDetail,
  type PaymentVerificationItem,
  type VerificationStatus,
} from "@shared/paymentVerification";
import { ACCOUNT_TYPE_LABEL, WALLET_LABEL } from "@shared/sellerPayments";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatDateTime as when, formatPrice } from "@/lib/format";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<VerificationStatus, string> = {
  pending_verification: "bg-warning/15 text-warning",
  verified: "bg-accent/15 text-accent",
  rejected: "bg-destructive/10 text-destructive",
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
        STATUS_STYLE[status],
      )}
    >
      {VERIFICATION_LABEL[status]}
    </span>
  );
}

/** bKash pink / Nagad orange, as on checkout. */
export function WalletBadge({ method }: { method: "bkash" | "nagad" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-bold text-white",
        method === "bkash" ? "bg-[#e2136e]" : "bg-[#f6921e]",
      )}
    >
      {WALLET_LABEL[method]}
    </span>
  );
}

/** One row in a list of payments: the essentials, readable on a phone. */
export function PaymentSummaryCard({
  item,
  onOpen,
  extra,
}: {
  item: PaymentVerificationItem;
  onOpen: () => void;
  extra?: React.ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-col gap-2 p-4 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
        data-testid="payment-card"
      >
        <span className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <WalletBadge method={item.method} />
            <span className="text-sm font-semibold tabular-nums">{formatPrice(item.amount)}</span>
          </span>
          <VerificationBadge status={item.status} />
        </span>
        <span className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
          <span className="text-muted-foreground">Order</span>
          <span className="font-medium">
            {item.order_ref} · {when(item.order_date)}
          </span>
          <span className="text-muted-foreground">Buyer</span>
          <span className="font-medium">{item.buyer_name}</span>
          <span className="text-muted-foreground">TrxID</span>
          <span className="font-semibold tabular-nums">{item.trx_id}</span>
          {item.status === "rejected" && item.rejection_reason && (
            <>
              <span className="text-muted-foreground">Reason</span>
              <span className="text-destructive">{item.rejection_reason}</span>
            </>
          )}
        </span>
        {extra}
        <span className="text-xs font-semibold text-primary">
          {item.status === "pending_verification" ? "Check & verify →" : "View details →"}
        </span>
      </button>
    </li>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words font-medium">{children}</dd>
    </>
  );
}

/** The payment screenshot, with a tap to see it full size; or a clear "none". */
export function PaymentProof({ url, hasProof }: { url: string | null; hasProof: boolean }) {
  const [big, setBig] = useState(false);
  if (!hasProof || !url)
    return (
      <div
        className="flex items-center gap-2 rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground"
        data-testid="no-proof"
      >
        <ImageOff className="size-4" aria-hidden="true" />
        {hasProof
          ? "The screenshot can't be shown right now. Refresh to try again."
          : "No screenshot was uploaded. Check the TrxID, amount and sender number in your wallet."}
      </div>
    );
  return (
    <>
      <button
        type="button"
        onClick={() => setBig(true)}
        className="group relative block w-full overflow-hidden rounded-lg border border-border bg-muted"
        aria-label="View the payment screenshot full size"
        data-testid="payment-proof"
      >
        <img
          src={url}
          alt="Payment screenshot uploaded by the buyer"
          className="mx-auto max-h-64 w-auto object-contain"
        />
        <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-background/90 px-2 py-1 text-[11px] font-semibold shadow">
          <Maximize2 className="size-3" aria-hidden="true" /> View larger
        </span>
      </button>
      <Dialog open={big} onOpenChange={setBig}>
        <DialogContent className="max-h-[95dvh] max-w-3xl overflow-auto p-2 sm:p-4">
          <DialogTitle className="sr-only">Payment screenshot</DialogTitle>
          <DialogDescription className="sr-only">
            The screenshot the buyer uploaded with this payment.
          </DialogDescription>
          <img
            src={url}
            alt="Payment screenshot uploaded by the buyer, full size"
            className="mx-auto h-auto max-w-full"
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

const HISTORY_ICON = {
  submitted: Clock,
  verified: CheckCircle2,
  rejected: XCircle,
  admin_review: ShieldCheck,
} as const;
const HISTORY_TEXT = {
  submitted: "Payment submitted by the buyer",
  verified: "Verified by the seller",
  rejected: "Rejected by the seller",
  admin_review: "Reviewed by a CampusCart admin",
} as const;

export function PaymentHistory({ history }: { history: PaymentHistoryEntry[] }) {
  return (
    <ol className="space-y-2" aria-label="Verification history">
      {history.map((h, i) => {
        const Icon = HISTORY_ICON[h.action];
        return (
          <li key={i} className="flex gap-2 text-xs">
            <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-medium">
                {HISTORY_TEXT[h.action]}
                {h.actor_name && h.actor !== "buyer" ? ` (${h.actor_name})` : ""}
              </p>
              <p className="text-muted-foreground">{when(h.at)}</p>
              {h.note && <p className="mt-0.5 break-words">“{h.note}”</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Everything about one payment: amounts, numbers, the screenshot and its history. */
export function PaymentDetails({ d }: { d: PaymentVerificationDetail }) {
  return (
    <div className="space-y-4">
      <section aria-label="Transaction">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Transaction
        </h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <Row label="Method">
            <WalletBadge method={d.method} />
          </Row>
          <Row label="Amount">
            <span className="font-semibold tabular-nums">{formatPrice(d.amount)}</span>
            {d.cashout_charge > 0 && (
              <span className="block text-xs text-muted-foreground">
                {formatPrice(d.base_amount)} order + {formatPrice(d.cashout_charge)} cash-out charge
              </span>
            )}
          </Row>
          <Row label="TrxID">
            <span className="font-semibold tabular-nums" data-testid="detail-trx">
              {d.trx_id}
            </span>
          </Row>
          <Row label="Sent from">{d.payer_number ?? "Not given"}</Row>
          <Row label="Sent to">
            {d.receiver_number ?? "—"}
            {d.account_type ? ` (${ACCOUNT_TYPE_LABEL[d.account_type]})` : ""}
          </Row>
          <Row label="Submitted">{when(d.submitted_at)}</Row>
          <Row label="Status">
            <VerificationBadge status={d.status} />
          </Row>
          {d.verified_at && <Row label="Verified">{when(d.verified_at)}</Row>}
          {d.rejected_at && <Row label="Rejected">{when(d.rejected_at)}</Row>}
          {d.rejection_reason && (
            <Row label="Reason">
              <span className="text-destructive">{d.rejection_reason}</span>
            </Row>
          )}
        </dl>
      </section>

      <section aria-label="Payment screenshot">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Payment screenshot
        </h3>
        <PaymentProof url={d.proof_url} hasProof={d.has_proof} />
      </section>

      <section aria-label="Order">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Order
        </h3>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <Row label="Order">
            {d.order_ref} · {when(d.order_date)}
          </Row>
          <Row label="Buyer">{d.buyer_name}</Row>
          <Row label="Phone">
            <a className="text-primary hover:underline" href={`tel:${d.buyer_phone}`}>
              {d.buyer_phone}
            </a>
          </Row>
          <Row label="Delivery">{d.delivery_address || "—"}</Row>
          <Row label="Items">
            <ul>
              {d.items.map((i, k) => (
                <li key={k}>
                  {i.quantity} × {i.name}
                </li>
              ))}
            </ul>
          </Row>
        </dl>
      </section>

      <section aria-label="History">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          History
        </h3>
        <PaymentHistory history={d.history} />
      </section>
    </div>
  );
}
