import { useState } from "react";
import { useStaffRole } from "@/lib/roles";
import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HandCoins, Loader2 } from "lucide-react";
import { toast } from "sonner";
import type { AdminOrderRefunds, RefundBillingInfo, RefundEntryKind } from "@shared/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, apiPost } from "@/lib/api";
import { formatPrice } from "@/lib/format";
import { shortOrderId } from "@/lib/orders";
import { cn } from "@/lib/utils";

const NOTE_MIN = 5;
const NOTE_MAX = 500;

const monthName = (key: string) => {
  const [y, m] = key.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/**
 * Admins record a refund once the seller has paid the buyer back (CampusCart never holds
 * the money), or correct an earlier entry. Buyer and seller are notified; the notes and
 * history stay with the admins.
 */
/** Recording refunds is for Admins only (the API refuses Moderators too). */
export function RefundButton(props: { orderId: string; className?: string }) {
  return useStaffRole() === "admin" ? <AdminRefundButton {...props} /> : null;
}

function AdminRefundButton({ orderId, className }: { orderId: string; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className={cn("h-7 px-2 text-xs", className)}
        onClick={() => setOpen(true)}
      >
        <HandCoins className="size-3.5" aria-hidden="true" />
        Refunds
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {open && <RefundPanel orderId={orderId} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

function RefundPanel({ orderId }: { orderId: string }) {
  const queryClient = useQueryClient();
  const key = ["admin-order-refunds", orderId];
  const { data, isLoading, error } = useQuery({
    queryKey: key,
    queryFn: () => api<AdminOrderRefunds>(`/admin/orders/${orderId}/refunds`),
  });
  const [kind, setKind] = useState<RefundEntryKind>("refund");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const save = useMutation({
    mutationFn: (body: { kind: RefundEntryKind; amount: number; note: string }) =>
      apiPost<AdminOrderRefunds>(`/admin/orders/${orderId}/refunds`, body),
    onSuccess: (view, body) => {
      queryClient.setQueryData(key, view);
      toast.success(
        body.kind === "refund"
          ? "Refund recorded. The buyer and the seller were notified."
          : "Correction recorded. The buyer and the seller were notified.",
      );
      setAmount("");
      setNote("");
      setKind("refund");
      void queryClient.invalidateQueries({ queryKey: ["cc-admin-orders"] });
      void queryClient.invalidateQueries({ queryKey: ["admin-complaint"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not record it."),
  });

  if (isLoading)
    return (
      <>
        <DialogHeader>
          <DialogTitle>Refunds · {shortOrderId(orderId)}</DialogTitle>
          <DialogDescription>Loading the order…</DialogDescription>
        </DialogHeader>
        <Loader2 className="size-5 animate-spin text-primary" aria-label="Loading" />
      </>
    );
  if (!data)
    return (
      <DialogHeader>
        <DialogTitle>Refunds · {shortOrderId(orderId)}</DialogTitle>
        <DialogDescription>
          {error instanceof Error ? error.message : "Could not load this order."}
        </DialogDescription>
      </DialogHeader>
    );

  const delivered = data.status === "delivered";
  const max = kind === "refund" ? data.refundable : data.refunded_amount;
  const value = Number(amount);
  const valid =
    amount.trim() !== "" &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= max + 1e-9 &&
    note.trim().length >= NOTE_MIN;
  const canRefund = data.refundable > 0;
  const canCorrect = data.refunded_amount > 0;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Refunds · {shortOrderId(data.order_id)}</DialogTitle>
        <DialogDescription>
          {[data.store_name, `bought by ${data.customer_name}`].filter(Boolean).join(" · ")}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4 text-sm">
        <dl className="grid grid-cols-3 gap-2 rounded-xl bg-muted/60 p-3 text-xs">
          <Figure label="Product total" value={formatPrice(data.subtotal)} />
          <Figure label="Refunded" value={formatPrice(data.refunded_amount)} />
          <Figure label="Still refundable" value={formatPrice(data.refundable)} />
        </dl>
        <p className="text-[11px] text-muted-foreground">
          Only the product total counts; delivery charges aren't part of sales or fees.
        </p>

        {!delivered ? (
          <p className="rounded-lg bg-muted p-3 text-xs">
            Refunds can be recorded once the order is delivered. A confirmed order is cancelled by
            the seller instead, and cancelled orders never count as sales.
          </p>
        ) : (
          <>
            {data.billing && <BillingNote billing={data.billing} />}
            {canRefund || canCorrect ? (
              <form
                className="space-y-3 rounded-xl border border-border p-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (valid) save.mutate({ kind, amount: value, note: note.trim() });
                }}
              >
                {canCorrect && (
                  <fieldset className="flex flex-wrap gap-2">
                    <legend className="sr-only">What to record</legend>
                    {(
                      [
                        ["refund", "Record a refund", !canRefund],
                        ["correction", "Correct an earlier entry", false],
                      ] as const
                    ).map(([k, label, disabled]) => (
                      <label
                        key={k}
                        className={cn(
                          "flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs",
                          kind === k ? "border-foreground/40 bg-muted" : "border-border",
                          disabled && "cursor-not-allowed opacity-50",
                        )}
                      >
                        <input
                          type="radio"
                          name={`refund-kind-${orderId}`}
                          checked={kind === k}
                          disabled={disabled}
                          onChange={() => setKind(k)}
                          className="accent-[var(--color-ink)]"
                        />
                        {label}
                      </label>
                    ))}
                  </fieldset>
                )}
                {kind === "refund" && !canRefund ? (
                  <p className="text-xs text-muted-foreground">This order is fully refunded.</p>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor={`refund-amount-${orderId}`}>
                        {kind === "refund"
                          ? "Amount the seller paid back (৳)"
                          : "Amount to take off the recorded refunds (৳)"}
                      </Label>
                      <Input
                        id={`refund-amount-${orderId}`}
                        type="number"
                        inputMode="decimal"
                        min={0.01}
                        step={0.01}
                        max={max}
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        aria-describedby={`refund-amount-hint-${orderId}`}
                      />
                      <p
                        id={`refund-amount-hint-${orderId}`}
                        className="text-[11px] text-muted-foreground"
                      >
                        Up to {formatPrice(max)}.
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor={`refund-note-${orderId}`}>
                        {kind === "refund"
                          ? "What was refunded and how you confirmed it"
                          : "Why the earlier entry was wrong"}
                      </Label>
                      <Textarea
                        id={`refund-note-${orderId}`}
                        rows={3}
                        maxLength={NOTE_MAX}
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                      />
                      <p className="text-[11px] text-muted-foreground">
                        Admins only. The buyer and the seller are told the amount, not this note.
                      </p>
                    </div>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!valid || save.isPending}
                      variant={kind === "refund" ? "default" : "outline"}
                    >
                      {save.isPending && (
                        <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                      )}
                      {kind === "refund"
                        ? valid
                          ? `Record ${formatPrice(value)} refund`
                          : "Record refund"
                        : valid
                          ? `Take back ${formatPrice(value)}`
                          : "Take back an amount"}
                    </Button>
                  </>
                )}
              </form>
            ) : null}
          </>
        )}

        <section aria-labelledby={`refund-history-${orderId}`}>
          <h3 id={`refund-history-${orderId}`} className="mb-2 text-sm font-semibold">
            History
          </h3>
          {data.refunds.length === 0 ? (
            <p className="text-xs text-muted-foreground">No refunds recorded on this order.</p>
          ) : (
            <ol className="space-y-2">
              {[...data.refunds].reverse().map((e) => (
                <li key={e.id} className="rounded-lg bg-muted/60 p-2.5 text-xs">
                  <p>
                    <span className="font-semibold">
                      {e.kind === "refund"
                        ? `Refund ${formatPrice(e.amount)}`
                        : `Correction −${formatPrice(e.amount)}`}
                    </span>{" "}
                    <span className="text-muted-foreground">
                      by {e.actor_name} · {when(e.at)}
                    </span>
                  </p>
                  <p className="mt-0.5 break-words">{e.note}</p>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  );
}

/** What a refund on this order does to the store's platform fee. */
function BillingNote({ billing }: { billing: RefundBillingInfo }) {
  const month = monthName(billing.billing_month);
  if (billing.fee_free)
    return (
      <p className="rounded-lg bg-muted p-3 text-xs">
        Delivered in {month}, before platform fees start. A refund changes the seller&apos;s
        earnings only.
      </p>
    );
  if (billing.invoice)
    return (
      <p className="rounded-lg bg-warning/15 p-3 text-xs text-warning-foreground">
        Delivered in {month}. That month&apos;s bill was already issued:{" "}
        {formatPrice(billing.invoice.fee)} on {formatPrice(billing.invoice.eligible_sales)} of sales
        ({billing.invoice.status.replace("_", " ")}). A refund never changes an issued bill; if the
        seller should pay less, settle it in{" "}
        <Link to="/ccadmingo/payments" className="font-semibold underline">
          Payments
        </Link>
        .
      </p>
    );
  return (
    <p className="rounded-lg bg-muted p-3 text-xs">
      Delivered in {month}, which isn&apos;t billed yet. The seller&apos;s fee for that month will
      be based on sales after refunds.
    </p>
  );
}
